import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_GAME_SLUGS } from '../workers/stats/src/public-resource-registry.ts';

// The generated list the Stats Worker itself accepts; onboarding a game needs no edit here.
const games = new Set(PUBLIC_GAME_SLUGS);

// New formal timeline batches are the existing publication intent marker.
// Editing old records, baselines, or backfilling older history is not a release.
export function publishedUpdateGames(before, after) {
  if (before?.schemaVersion !== 1 || after?.schemaVersion !== 1
    || !Array.isArray(before.records) || !Array.isArray(after.records)) throw new Error('Invalid update timeline');
  const previousIds = new Set(before.records.map(record => record.id));
  const latest = new Map();
  for (const record of [...(before.baselines ?? []), ...before.records]) {
    const at = Date.parse(record.publishedAt);
    if (!Number.isFinite(at)) throw new Error('Invalid previous update timestamp');
    latest.set(record.game, Math.max(latest.get(record.game) ?? 0, at));
  }
  const result = new Set();
  for (const record of after.records) {
    if (previousIds.has(record.id) || record.kind !== 'update' || !record.items?.length) continue;
    if (!games.has(record.game) || !record.id || !Number.isFinite(Date.parse(record.publishedAt))) {
      throw new Error(`Invalid new update: ${JSON.stringify({ id: record.id, game: record.game, publishedAt: record.publishedAt })}`);
    }
    if (Date.parse(record.publishedAt) <= (latest.get(record.game) ?? 0)) continue;
    result.add(record.game);
  }
  return [...result].sort();
}

export async function resolvePublishedReminders({ gameSlugs, apiUrl, token, createdBefore, apply = true, fetchImpl = fetch }) {
  if (!gameSlugs.length) return [];
  if (!token?.trim()) throw new Error('Set UPDATE_REMINDER_ADMIN_TOKEN in the stats-production Environment and the Stats Worker');
  const api = new URL(apiUrl);
  if (api.protocol !== 'https:' || api.username || api.password) throw new Error('Invalid Stats API URL');
  const cutoff = Date.parse(createdBefore);
  if (!Number.isFinite(cutoff)) throw new Error('Invalid publication cutoff');
  if (gameSlugs.some(game => !games.has(game))) throw new Error('Invalid game');
  const request = (route, init) => fetchImpl(new URL(`/v1/admin/update-reminders${route}`, api), {
    ...init,
    headers: { Authorization: `Bearer ${token.trim()}`, Origin: 'https://rhythmarchive.github.io', 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!apply) {
    const response = await request('', { method: 'GET' });
    const body = await response.json().catch(() => undefined);
    if (!response.ok || !Array.isArray(body?.pending)) throw new Error(`Cannot read pending reminders: HTTP ${response.status}`);
    return gameSlugs.map(game => {
      const cycle = body.pending.find(item => item.game === game);
      if (!cycle || cycle.firstReminderAt > cutoff) return { game, status: 'no_eligible_cycle' };
      return { game, status: cycle.lastReminderAt > cutoff ? 'would_resolve_and_keep_later_reminders' : 'would_resolve' };
    });
  }
  const outcomes = [];
  for (const game of gameSlugs) {
    const response = await request(`/${game}/resolve`, { method: 'POST', body: JSON.stringify({ createdBefore }) });
    const body = await response.json().catch(() => undefined);
    if (response.status === 404 && body?.error === 'pending_not_found') outcomes.push({ game, status: 'no_eligible_cycle' });
    else if (response.ok && body?.ok === true && body?.status === 'resolved') outcomes.push({ game, status: 'resolved' });
    else throw new Error(`Reminder resolve failed for ${game}: HTTP ${response.status}`);
  }
  return outcomes;
}

export function firstSuccessfulPublication(jobs) {
  const completed = jobs.filter(job => job.name === 'deploy' && job.conclusion === 'success')
    .map(job => Date.parse(job.completed_at));
  if (!completed.length || completed.some(at => !Number.isFinite(at))) throw new Error('No successful Pages deployment found');
  return new Date(Math.min(...completed)).toISOString();
}

// Settles the push that started this run or, with SETTLE_RUN_ID, an earlier
// Pages push run whose own settlement failed. Its games, comparison base and
// cutoff all come from that run, never from the operator or the current time.
export async function settlePublication({ env, readTimeline, fetchImpl = fetch, log = console.log }) {
  const github = async route => {
    const response = await fetchImpl(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/${route}`, {
      headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Cannot read ${route.split('?')[0]}: HTTP ${response.status}`);
    return response.json();
  };
  const settling = env.SETTLE_RUN_ID;
  if (settling !== undefined && !/^\d+$/u.test(settling)) throw new Error('Invalid publication run');
  const runId = settling || env.GITHUB_RUN_ID;
  let run = settling && await github(`actions/runs/${runId}`);
  let before = env.REMINDER_BASE;
  if (settling) {
    if (run.event !== 'push' || run.head_branch !== 'main' || run.path !== '.github/workflows/pages.yml') throw new Error('Not a Pages push run on main');
    const pushes = await github('activity?ref=refs/heads/main&per_page=100');
    before = pushes.find(push => push.after === run.head_sha)?.before;
    if (!before) throw new Error('Cannot find the push behind this publication');
  }
  if (!before || /^0+$/u.test(before)) {
    log('Reminder cycles unchanged: no push baseline.');
    return [];
  }
  if (!/^[a-f0-9]{40}$/u.test(before)) throw new Error('Invalid push baseline');
  const gameSlugs = publishedUpdateGames(readTimeline(before), readTimeline(settling ? run.head_sha : 'HEAD'));
  if (!gameSlugs.length) {
    log('Reminder cycles unchanged: no new formal game update.');
    return [];
  }
  // Read all attempts: the first successful Pages publish is the stable boundary.
  run ||= await github(`actions/runs/${runId}`);
  if (!settling && (run.head_sha !== env.GITHUB_SHA || run.event !== 'push')) throw new Error('Publication run does not match this push');
  const jobs = [];
  for (let page = 1; ; page++) {
    const result = await github(`actions/runs/${runId}/jobs?filter=all&per_page=100&page=${page}`);
    if (!Array.isArray(result.jobs)) throw new Error('Invalid publication jobs');
    jobs.push(...result.jobs);
    if (result.jobs.length < 100) break;
  }
  const createdBefore = firstSuccessfulPublication(jobs);
  const outcomes = await resolvePublishedReminders({ gameSlugs, apiUrl: env.PUBLIC_STATS_API_URL,
    token: env.UPDATE_REMINDER_ADMIN_TOKEN, createdBefore, apply: !settling || env.SETTLE_APPLY === 'true', fetchImpl });
  for (const { game, status } of outcomes) log(`Reminder cycle ${game} up to ${createdBefore}: ${status}`);
  return outcomes;
}

function readTimeline(ref) {
  const git = args => execFileSync('git', args, { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  // Actions checks out one commit. Fetch only what is missing: a depth-limited fetch would make a full clone shallow.
  try { git(['cat-file', '-e', `${ref}^{commit}`]); } catch { git(['fetch', '--no-tags', '--depth=1', 'origin', ref]); }
  return JSON.parse(git(['show', `${ref}:catalog/updates/index.json`, '--']));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  settlePublication({ env: process.env, readTimeline }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
