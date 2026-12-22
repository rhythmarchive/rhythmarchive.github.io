import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const registryPath = 'workers/stats/src/public-resource-registry.ts';
export function classifyChanges(files) {
  // Site build scripts own generation only; their own tests plus typecheck/site:check cover them.
  const full = files.filter(f => /^(packages\/domain\/|\.github\/(?:workflows|actions)\/|scripts\/|apps\/site\/src\/lib\/(?:catalog-projection|types)\.ts$|tools\/arcaea-apk-updat|package(?:-lock)?\.json$|.*(?:tsconfig[^/]*\.json|astro\.config\.[^/]+)$)/u.test(f));
  const worker = files.some(f => f.startsWith('workers/stats/') && f !== registryPath && !f.endsWith('.md'));
  const content = files.some(f => f.startsWith('catalog/') || f === registryPath || f === 'apps/site/src/lib/site-data.ts'
    || f === 'workers/stats/src/version-sources.ts');
  const site = files.some(f => f.startsWith('apps/site/') && !f.endsWith('.md'));
  const gateway = files.some(f => f.startsWith('workers/download/') && !f.endsWith('.md') || f === 'catalog/r2-downloads.json');
  const docsOnly = files.length > 0 && files.every(f => /^(?:[^/]+|docs\/.+|workers\/stats\/[^/]+|\.agents\/skills\/.+)\.md$/u.test(f));
  return { mode: full.length ? 'FULL' : 'FAST', reasons: full, worker, content, site, gateway, docsOnly, registry: content || files.includes('apps/site/src/lib/game-config.ts'),
    deployWorker: files.some(f => f.startsWith('workers/stats/') && !f.endsWith('.md') && !f.startsWith('workers/stats/tests/')) || files.some(f => ['packages/domain/src/identifiers.ts', 'packages/domain/src/update-reminder.ts'].includes(f)) };
}
function git(args) {
  const r = spawnSync('git', args, { encoding: 'utf8', windowsHide: true });
  if (r.error || r.status !== 0) {
    const detail = (r.stderr || r.stdout || r.error?.message || '').trim().slice(-6000);
    throw new Error(`git ${args[0]} failed${detail ? `\n${detail}` : ''}`);
  }
  return r.stdout;
}
export function changedFiles(base) {
  git(['rev-parse', '--show-toplevel']);
  const tracked = git(['diff', '--name-only', '-z', '--no-renames', base ?? 'HEAD', '--']);
  const untracked = git(['ls-files', '-z', '--others', '--exclude-standard']);
  return [...new Set([...tracked.split('\0'), ...untracked.split('\0')].filter(Boolean))];
}
export function runQuiet(command) {
  const executable = process.platform === 'win32' ? (process.env.ComSpec || 'cmd.exe') : 'sh';
  const args = process.platform === 'win32' ? ['/d', '/s', '/c', command] : ['-c', command];
  const r = spawnSync(executable, args, { env: { ...process.env, npm_config_logs_max: process.env.RHYTHM_TASK_RUNTIME ? '10' : '0' }, encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error(`${command}\n${r.error?.message || ''}\n${((r.stdout || '') + (r.stderr || '')).slice(-6000)}`);
  for (const line of (r.stdout || '').split('\n').filter(line => /^(FAST CONTENT PASS|ROS DELTA|Public stats resource registry)/u.test(line))) console.log(line);
  for (const line of (r.stderr || '').split('\n').filter(line => /^Catalog file /u.test(line))) console.warn(line);
  console.log(`PASS: ${command}`);
}
export function commandsFor(plan, target = 'local', updateRegistry = false) {
  const commands = [];
  if (plan.gateway && target !== 'pages') commands.push('node --test workers/download/gateway.test.mjs');
  if (updateRegistry || (plan.mode !== 'FULL' && plan.content)) {
    commands.push('node --import tsx apps/site/scripts/check-content-fast.ts' + (updateRegistry ? ' --update-registry' : ''));
  }
  if (plan.mode === 'FULL') return [...commands, 'npm run ci:check'];
  if (plan.registry && !plan.content) commands.push('npm run stats:registry:check');
  if (plan.worker) commands.push('npm run worker:check');
  if (plan.site) {
    commands.push(target === 'local' ? 'npm run typecheck' : 'npm run test:all', 'npm run site:check');
  }
  if (target === 'pages' || (target === 'pr' && !plan.docsOnly)) {
    // site:check already generates the public data; do not regenerate it for this build.
    commands.push(plan.site ? 'npm exec --offline -- astro build --root apps/site' : 'npm run site:build', 'npm run traffic:check', 'npm run site:smoke');
  }
  return commands;
}
function main(args) {
  const baseIndex = args.indexOf('--base');
  if (baseIndex >= 0 && !args[baseIndex + 1]) throw new Error('--base requires a Git revision');
  if (args.includes('--ci') && args.includes('--pr')) throw new Error('Choose either --ci for a Pages build or --pr for PR quality checks.');
  const target = args.includes('--ci') ? 'pages' : args.includes('--pr') ? 'pr' : 'local';
  const files = changedFiles(baseIndex >= 0 ? args[baseIndex + 1] : undefined);
  if (baseIndex >= 0) process.env.RHYTHM_COMPARE_BASE = args[baseIndex + 1];
  const plan = classifyChanges(files);
  if (args.includes('--full')) plan.mode = 'FULL';
  console.log(`${plan.mode}: ${files.length} changed paths; content=${plan.content}; worker=${plan.worker}; deployWorker=${plan.deployWorker}`);
  if (args.includes('--plan')) {
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `mode=${plan.mode}\nworker=${plan.worker}\ndeploy_worker=${plan.deployWorker}\ndocs_only=${plan.docsOnly}\n`);
    return;
  }
  if (files.length === 0 && !args.includes('--update') && !args.includes('--full')) {
    throw new Error('No changed paths to check; a clean tree proves nothing. Change files first, or pass --base <revision> to check committed work.');
  }
  if (plan.mode === 'FULL' && !args.includes('--allow-full') && !args.includes('--full')) throw new Error(`FULL MAINTENANCE required by explicit paths: ${plan.reasons.join(', ')}. Use npm run ci:check once.`);
  const updateRegistry = args.includes('--update');
  if (updateRegistry) plan.content = true;
  const commands = commandsFor(plan, target, updateRegistry);
  for (const command of commands) runQuiet(command);
  git(['diff', '--check', ...(baseIndex >= 0 ? [args[baseIndex + 1], '--'] : [])]);
  if (commands.length === 0) {
    console.log('No affected checks: content / registry / Pages NOT_RUN; diff check passed.');
    return;
  }
  console.log(`${plan.mode} CHECK PASS: content=${plan.content} / Stats registry ${plan.content ? 'valid' : 'unchanged'} / ${target !== 'local' ? 'Pages build valid' : 'target checks valid'}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
