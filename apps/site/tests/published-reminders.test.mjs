import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { publishedUpdateGames, resolvePublishedReminders, firstSuccessfulPublication, settlePublication } from '../../../scripts/resolve-published-reminders.mjs';
import { PUBLIC_GAME_SLUGS } from '../../../workers/stats/src/public-resource-registry.ts';
import { Game } from '../../../packages/domain/src/schema.ts';

const history = records => ({ schemaVersion: 1, baselines: [], records });
const record = (id, game = 'phigros', publishedAt = '2026-10-05T00:00:00Z') => ({ id, game, kind: 'update', publishedAt, items: [{ resourceId: 'resource', change: 'added' }] });
const old = record('old', 'phigros', '2026-10-04T00:00:00Z');

test('ordinary commits and existing record edits never select a game', () => {
  assert.deepEqual(publishedUpdateGames(history([old]), history([old])), []);
  assert.deepEqual(publishedUpdateGames(history([old]), history([{ ...old, contentVersion: 'corrected', items: [...old.items, { resourceId: 'other' }] }])), []);
});

test('only games with new nonempty formal updates are selected, once per game', () => {
  assert.deepEqual(publishedUpdateGames(history([old]), history([old, record('new'), record('new2'), record('arcaea', 'arcaea')])), ['arcaea', 'phigros']);
  assert.deepEqual(publishedUpdateGames(history([old]), history([old, record('new')])), ['phigros']);
});

test('baselines, empty records, older history, and timestamp-only edits do not resolve', () => {
  const before = history([old]);
  const after = history([{ ...old, publishedAt: '2026-10-06T00:00:00Z' },
    { ...record('baseline'), kind: 'baseline' }, { ...record('empty'), items: [] }, record('backfill', 'phigros', '2026-10-01T00:00:00Z')]);
  after.baselines.push({ id: 'initial', game: 'arcaea', publishedAt: '2026-10-05T00:00:00Z' });
  assert.deepEqual(publishedUpdateGames(before, after), []);
});

test('every public game can settle, and the real timeline replays one publication at a time', () => {
  assert.deepEqual([...PUBLIC_GAME_SLUGS].sort(), [...Game.options].sort());
  for (const game of Game.options) assert.deepEqual(publishedUpdateGames(history([old]), history([old, record('next', game)])), [game]);
  const timeline = JSON.parse(readFileSync(new URL('../../../catalog/updates/index.json', import.meta.url), 'utf8'));
  // Includes berrymelody-3.4.2-20261222, the publication that first failed to settle.
  assert.ok(timeline.records.some(item => item.id === 'berrymelody-3.4.2-20261222'));
  for (const published of timeline.records) {
    const earlier = item => Date.parse(item.publishedAt) < Date.parse(published.publishedAt);
    const before = { ...timeline, baselines: timeline.baselines.filter(earlier), records: timeline.records.filter(earlier) };
    assert.deepEqual(publishedUpdateGames(before, { ...before, records: [...before.records, published] }), [published.game], published.id);
  }
});

test('unknown games, missing IDs and invalid times stop before any cycle is touched', async () => {
  for (const [invalid, detail] of [
    [record('new', 'unknown-game'), /Invalid new update.*unknown-game/u],
    [{ ...record('new'), id: '' }, /Invalid new update/u],
    [{ ...record('new'), publishedAt: 'yesterday' }, /Invalid new update.*yesterday/u],
  ]) assert.throws(() => publishedUpdateGames(history([old]), history([old, record('valid', 'arcaea'), invalid])), detail);
  await assert.rejects(resolvePublishedReminders({ gameSlugs: ['arcaea', 'unknown-game'], apiUrl: 'https://api.example.test', token: 'test-token',
    createdBefore: '2026-10-05T00:00:00Z', fetchImpl: () => { throw new Error('must not fetch'); } }), /Invalid game/u);
});

test('ordinary publication needs no token and does not call the admin API', async () => {
  assert.deepEqual(await resolvePublishedReminders({ gameSlugs: [], fetchImpl: () => { throw new Error('must not fetch'); } }), []);
});

test('publication cutoff is the first successful deployment across all reruns', () => {
  const first = '2026-10-05T00:00:00Z';
  const later = '2026-10-05T01:00:00Z';
  assert.equal(firstSuccessfulPublication([
    { name: 'deploy', conclusion: 'failure', completed_at: '2026-10-04T23:00:00Z' },
    { name: 'build', conclusion: 'success', completed_at: '2026-10-04T23:30:00Z' },
    { name: 'deploy', conclusion: 'success', completed_at: later },
    { name: 'deploy', conclusion: 'success', completed_at: first },
  ]), '2026-10-05T00:00:00.000Z');
  assert.throws(() => firstSuccessfulPublication([{ name: 'deploy', conclusion: 'failure', completed_at: first }]), /No successful/u);
});

test('missing configuration fails visibly before any cycle mutation', async () => {
  await assert.rejects(resolvePublishedReminders({ gameSlugs: ['phigros'] }), /Set UPDATE_REMINDER_ADMIN_TOKEN/u);
});

test('post-publication resolve carries the fixed cutoff and treats no eligible cycle as a no-op', async () => {
  const calls = [];
  const createdBefore = '2026-10-05T00:00:00Z';
  const outcomes = await resolvePublishedReminders({ gameSlugs: ['phigros', 'arcaea'], apiUrl: 'https://api.example.test', token: 'test-token', createdBefore,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(init.body), headers: init.headers });
      return calls.length === 1
        ? Response.json({ ok: true, status: 'resolved' })
        : Response.json({ error: 'pending_not_found' }, { status: 404 });
    } });
  assert.deepEqual(outcomes, [{ game: 'phigros', status: 'resolved' }, { game: 'arcaea', status: 'no_eligible_cycle' }]);
  assert.equal(calls[0].url, 'https://api.example.test/v1/admin/update-reminders/phigros/resolve');
  assert.deepEqual(calls[0].body, { createdBefore });
  assert.equal(calls[0].headers.Authorization, 'Bearer test-token');
  assert.equal(calls[0].headers.Origin, 'https://rhythmarchive.github.io');
});

test('authorization and service errors do not get reported as successful resolution', async () => {
  for (const status of [401, 403, 503]) {
    await assert.rejects(resolvePublishedReminders({ gameSlugs: ['phigros'], apiUrl: 'https://api.example.test', token: 'test-token', createdBefore: '2026-10-05T00:00:00Z',
      fetchImpl: async () => Response.json({ error: 'unavailable' }, { status }) }), new RegExp(`HTTP ${status}`, 'u'));
  }
});

// A stand-in for GitHub and the Stats Worker. It keeps cycles the way the API reports them.
function publication({ run = {}, jobs, cycles = {} } = {}) {
  const base = 'a'.repeat(40);
  const head = 'b'.repeat(40);
  const writes = [];
  const env = { GITHUB_REPOSITORY: 'owner/site', GITHUB_TOKEN: 'github-token', GITHUB_RUN_ID: '7', GITHUB_SHA: head, REMINDER_BASE: base,
    PUBLIC_STATS_API_URL: 'https://api.example.test', UPDATE_REMINDER_ADMIN_TOKEN: 'test-token' };
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    if (url.hostname === 'api.github.com') {
      assert.equal(init.headers.Authorization, 'Bearer github-token');
      if (url.pathname.endsWith('/activity')) return Response.json([{ before: 'c'.repeat(40), after: 'd'.repeat(40) }, { before: base, after: head }]);
      if (url.pathname.endsWith('/jobs')) return Response.json({ jobs: jobs ?? [
        { name: 'deploy', conclusion: 'success', completed_at: '2026-10-05T00:10:00Z' },
        { name: 'resolve-reminders', conclusion: 'failure', completed_at: '2026-10-05T00:11:00Z' }] });
      return Response.json({ event: 'push', head_branch: 'main', head_sha: head, path: '.github/workflows/pages.yml', ...run });
    }
    if (init.method === 'GET') return Response.json({ pending: Object.entries(cycles).map(([game, cycle]) => ({ game, ...cycle })) });
    const game = url.pathname.split('/')[4];
    const { createdBefore } = JSON.parse(init.body);
    writes.push([game, createdBefore]);
    const cycle = cycles[game];
    if (!cycle || cycle.firstReminderAt > Date.parse(createdBefore)) return Response.json({ error: 'pending_not_found' }, { status: 404 });
    delete cycles[game];
    return Response.json({ ok: true, status: 'resolved' });
  };
  const timelines = { [base]: history([old]), [head]: history([old, record('new', 'berrymelody')]), HEAD: history([old, record('new', 'berrymelody')]) };
  const logs = [];
  const settle = extra => settlePublication({ env: { ...env, ...extra }, readTimeline: ref => timelines[ref], fetchImpl, log: line => logs.push(line) });
  return { settle, writes, logs, cycles, timelines };
}
const at = value => Date.parse(value);
const cutoff = '2026-10-05T00:10:00.000Z';

test('a push settles its own update at the deployment time and a rerun changes nothing', async () => {
  const site = publication({ cycles: { berrymelody: { firstReminderAt: at('2026-10-01T00:00:00Z'), lastReminderAt: at('2026-10-02T00:00:00Z') } } });
  assert.deepEqual(await site.settle(), [{ game: 'berrymelody', status: 'resolved' }]);
  assert.deepEqual(await site.settle(), [{ game: 'berrymelody', status: 'no_eligible_cycle' }]);
  assert.deepEqual(site.writes, [['berrymelody', cutoff], ['berrymelody', cutoff]]);
  assert.ok(site.logs.every(line => !line.includes('token')));
});

test('settling an earlier run reports first, then applies that run cutoff instead of the current time', async () => {
  const cycles = { berrymelody: { firstReminderAt: at('2026-10-01T00:00:00Z'), lastReminderAt: at('2026-10-20T00:00:00Z') },
    phigros: { firstReminderAt: at('2026-10-01T00:00:00Z'), lastReminderAt: at('2026-10-01T00:00:00Z') } };
  const site = publication({ cycles });
  // The dispatched run has its own ID, commit and no push baseline.
  const settle = apply => site.settle({ SETTLE_RUN_ID: '7', SETTLE_APPLY: apply, GITHUB_RUN_ID: '99', GITHUB_SHA: 'e'.repeat(40), REMINDER_BASE: '' });
  assert.deepEqual(await settle('false'), [{ game: 'berrymelody', status: 'would_resolve_and_keep_later_reminders' }]);
  assert.deepEqual(site.writes, []);
  assert.deepEqual(await settle('true'), [{ game: 'berrymelody', status: 'resolved' }]);
  assert.deepEqual(site.writes, [['berrymelody', cutoff]]);
  assert.ok(cycles.phigros, 'other games stay open');
  // A cycle opened after that publication is never eligible for it.
  cycles.berrymelody = { firstReminderAt: at('2026-10-21T00:00:00Z'), lastReminderAt: at('2026-10-21T00:00:00Z') };
  for (const apply of ['false', 'true']) assert.deepEqual(await settle(apply), [{ game: 'berrymelody', status: 'no_eligible_cycle' }]);
  assert.ok(cycles.berrymelody);
});

test('failed deployments, foreign runs and pushes without an update never write', async () => {
  const cycles = () => ({ berrymelody: { firstReminderAt: 1, lastReminderAt: 1 } });
  const failed = publication({ cycles: cycles(), jobs: [{ name: 'deploy', conclusion: 'failure', completed_at: cutoff }] });
  await assert.rejects(failed.settle(), /No successful Pages deployment/u);
  await assert.rejects(failed.settle({ SETTLE_RUN_ID: '7', SETTLE_APPLY: 'true' }), /No successful Pages deployment/u);
  for (const run of [{ event: 'workflow_dispatch' }, { head_branch: 'other' }, { path: '.github/workflows/quality.yml' }]) {
    const site = publication({ run, cycles: cycles() });
    await assert.rejects(site.settle({ SETTLE_RUN_ID: '7', SETTLE_APPLY: 'true' }), /Not a Pages push run/u);
    assert.deepEqual(site.writes, []);
  }
  const unknown = publication({ run: { head_sha: 'f'.repeat(40) }, cycles: cycles() });
  await assert.rejects(unknown.settle({ SETTLE_RUN_ID: '7' }), /Cannot find the push/u);
  await assert.rejects(unknown.settle(), /does not match this push/u);
  for (const id of ['', ' ', '7; rm']) await assert.rejects(unknown.settle({ SETTLE_RUN_ID: id }), /Invalid publication run/u);
  const unchanged = publication({ cycles: cycles() });
  unchanged.timelines.HEAD = history([old]);
  assert.deepEqual(await unchanged.settle(), []);
  assert.deepEqual(await unchanged.settle({ REMINDER_BASE: '0'.repeat(40) }), []);
  for (const site of [failed, unknown, unchanged]) assert.deepEqual(site.writes, []);
});

test('cycle resolution job depends on both successful build and Pages deployment', () => {
  const workflow = readFileSync(new URL('../../../.github/workflows/pages.yml', import.meta.url), 'utf8');
  const job = workflow.slice(workflow.indexOf('  resolve-reminders:'));
  assert.match(job, /needs: \[build, deploy\]/u);
  assert.match(job, /github\.event_name == 'push'.*github\.ref == 'refs\/heads\/main'/u);
  assert.doesNotMatch(job, /always\(\)|continue-on-error/u);
  assert.match(job, /name: stats-production/u);
});
