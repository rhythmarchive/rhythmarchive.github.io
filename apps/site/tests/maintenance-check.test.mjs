import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyChanges, commandsFor, registryPath } from '../../../scripts/maintenance-check.mjs';
test('content and display changes stay FAST and do not deploy Worker', () => {
  for (const file of ['catalog/index.json', 'catalog/updates/index.json', 'catalog/browse/arcaea.json', 'apps/site/src/styles/global.css', 'apps/site/src/lib/update-history.ts', 'apps/site/src/lib/game-config.ts', 'apps/site/src/lib/site-data.ts']) {
    const p = classifyChanges([file]); assert.equal(p.mode, 'FAST'); assert.equal(p.deployWorker, false);
    assert.ok(!commandsFor(p).includes('npm run worker:check'));
  }
});
test('version source changes also run the onboarding check in content validation', () => {
  const p = classifyChanges(['workers/stats/src/version-sources.ts']); assert.equal(p.mode, 'FAST'); assert.equal(p.deployWorker, true);
  assert.ok(commandsFor(p).includes('npm run worker:check') && commandsFor(p).some(command => command.includes('check-content-fast.ts')));
});
test('registry only deployment does not test Worker logic', () => {
  const p = classifyChanges([registryPath]); assert.equal(p.deployWorker, true); assert.equal(p.worker, false); assert.equal(p.mode, 'FAST');
});
test('Worker logic gets its own gate; shared contracts and infrastructure get FULL', () => {
  const p = classifyChanges(['workers/stats/src/core.ts']); assert.equal(p.worker, true); assert.equal(p.deployWorker, true); assert.deepEqual(commandsFor(p), ['npm run worker:check']);
  for (const file of ['packages/domain/src/schema.ts', 'apps/site/src/lib/catalog-projection.ts', '.github/workflows/pages.yml', 'package-lock.json', 'tools/arcaea-apk-update.ts']) assert.equal(classifyChanges([file]).mode, 'FULL');
});
test('site build scripts stay FAST and use the site gate', () => {
  const p = classifyChanges(['apps/site/scripts/generate-public-data.ts']);
  assert.equal(p.mode, 'FAST'); assert.equal(p.site, true);
  assert.deepEqual(commandsFor(p), ['npm run typecheck', 'npm run site:check']);
});
test('Worker tests alone run checks without redeployment', () => {
  const p = classifyChanges(['workers/stats/tests/index.test.ts']);
  assert.equal(p.worker, true); assert.equal(p.deployWorker, false);
});

test('shared reminder normalization changes deploy both runtime consumers', () => {
  const p = classifyChanges(['packages/domain/src/update-reminder.ts']);
  assert.equal(p.mode, 'FULL');
  assert.equal(p.deployWorker, true);
});

test('PR documentation checks skip the build while Pages still produces an artifact', () => {
  const docs = classifyChanges(['README.md', 'docs/开发说明.md', 'workers/stats/RESOURCE_REPORTS.md', '.agents/skills/update-timeline/SKILL.md']);
  assert.equal(docs.docsOnly, true);
  assert.deepEqual(commandsFor(docs, 'pr'), []);
  assert.deepEqual(commandsFor(docs, 'pages'), ['npm run site:build', 'npm run traffic:check', 'npm run site:smoke']);
  assert.equal(classifyChanges(['docs/development.md', 'apps/site/src/index.md']).docsOnly, false);
  assert.equal(classifyChanges(['docs/development.md', 'apps/site/src/pages/index.astro']).docsOnly, false);
});

test('PR validation covers gateway code and mirror data without a deploy command', () => {
  const gatewayTest = 'node --test workers/download/gateway.test.mjs';
  for (const file of ['workers/download/gateway.mjs', 'catalog/r2-downloads.json']) {
    const plan = classifyChanges([file]);
    assert.equal(plan.gateway, true);
    assert.ok(commandsFor(plan).includes(gatewayTest));
    assert.ok(commandsFor(plan, 'pr').includes(gatewayTest));
    assert.ok(!commandsFor(plan, 'pages').includes(gatewayTest));
  }
  const full = classifyChanges(['workers/download/gateway.mjs', 'packages/domain/src/schema.ts']);
  assert.deepEqual(commandsFor(full, 'pr'), [gatewayTest, 'npm run ci:check']);
  assert.ok(commandsFor(classifyChanges(['workers/stats/src/core.ts']), 'pr').includes('npm run worker:check'));
});

test('content updates generate the registry inside content validation', () => {
  const plan = classifyChanges(['catalog/index.json']);
  assert.deepEqual(commandsFor(plan, 'local', true), [
    'node --import tsx apps/site/scripts/check-content-fast.ts --update-registry',
  ]);
});

test('FAST PRs and Pages run site typechecking and tests before building, including test-only changes', () => {
  for (const file of ['apps/site/src/scripts/download.ts', 'apps/site/src/styles/global.css', 'apps/site/tests/site.test.ts']) {
    for (const target of ['pr', 'pages']) {
      assert.deepEqual(commandsFor(classifyChanges([file]), target), [
        'npm run test:all', 'npm run site:check', 'npm exec --offline -- astro build --root apps/site', 'npm run traffic:check', 'npm run site:smoke',
      ]);
      assert.deepEqual(commandsFor(classifyChanges([file, 'package-lock.json']), target), ['npm run ci:check']);
    }
  }
});
