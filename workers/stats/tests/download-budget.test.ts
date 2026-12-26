import assert from 'node:assert/strict';
import test from 'node:test';
import { beijingDate, type OperationsEnv, type RosReport } from '../src/daily-operations.js';
import { refreshDownloadBudget, reserveDownloadBytes } from '../src/download-budget.js';
import { Database } from './operations-db.js';
import worker from '../src/index.js';

const MiB = 2 ** 20, GiB = 2 ** 30;
const hour = 3_600_000, step = hour / 2, day = 24 * hour;
const now = Date.parse('2028-05-10T00:00Z'), start = now - 8 * day, reset = now + 16 * day;
const seconds = (time: number) => String(time / 1000);
const snapshot = (at = now, used = 8 * GiB, period = start, end = reset, plan = 80) => ({
  state: 'ok' as const, observedAt: new Date(at).toISOString(),
  data: { definition: 'sample', truncatedInstances: false, instances: [{
    status: 'running', planName: null, storagePlanSize: null, planBandwidth: plan,
    storageUsedBytes: null, transferUsedBytes: Math.round(used), requestCount: null, monitorAvailable: true,
    periodStart: seconds(period), nextResetAt: new Date(end).toISOString(),
    expiresAt: seconds(end + day), definition: '数据更新时间原值：' + seconds(at) + '。',
  }] },
});

function rig() {
  const db = new Database();
  let current: RosReport = snapshot();
  const env: OperationsEnv = { DB: db, INFRASTRUCTURE_DB: db, AUTO_ROS_ROUTING: 'true',
    OPERATOR_ROS: { snapshot: async () => current } };
  return { db, env, row: () => db.row('SELECT * FROM download_route_budget WHERE id=1'),
    refresh: (at: number, value: RosReport = snapshot(at)) => {
      current = value;
      return refreshDownloadBudget(env, at);
    },
    take: (bytes: number, time = now) => reserveDownloadBytes(db, bytes, time) };
}

test('the scheduled Worker feeds the public endpoint without a provider call on click', async t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const r = rig(), pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); } };
  let calls = 0;
  r.env.DB = new Database(); // The stats and infrastructure bindings are separate.
  r.env.OPERATOR_ROS = { snapshot: async () => { calls++; return snapshot(); } };
  const tick = async (scheduledTime: number) => {
    worker.scheduled({ scheduledTime }, r.env, ctx);
    await Promise.all(pending.splice(0));
  };
  const select = async () => {
    const request = new Request('https://api.test/v1/download-route', {
      method: 'POST', body: JSON.stringify({ bytes: 17 * MiB }),
      headers: { Origin: 'https://rhythmarchive.github.io', 'CF-Connecting-IP': '192.0.2.20' },
    });
    Object.defineProperty(request, 'cf', { value: { country: 'CN' } });
    return (await worker.fetch(request, r.env, ctx)).json();
  };
  await tick(now - 5 * 60_000);
  assert.deepEqual(await select(), { line: 'r2' });
  assert.equal(calls, 0);
  await tick(now);
  await tick(now);
  assert.deepEqual(await select(), { line: 'ros' });
  assert.deepEqual(await select(), { line: 'r2' });
  assert.equal(calls, 1);
  assert.equal(r.row().balance, 15 * MiB);
  r.env.AUTO_ROS_ROUTING = 'false';
  await tick(now + step);
  assert.equal(calls, 1);
});

test('only a fraction of spare bytes accrues per interval and parallel claims cannot spend it twice', async () => {
  const r = rig();
  await Promise.all([r.refresh(now), r.refresh(now)]);
  // A synthetic plan allows 4 GiB/day after reserve, 1 GiB/day is already in use.
  const initial = 32 * MiB;
  assert.equal(r.row().balance, initial);
  for (const size of [0, -1, NaN, Infinity, 1.1, 301 * MiB, initial + 1]) assert.equal(await r.take(size), false);
  assert.equal(await r.take(1, now - 1), false);
  const results = await Promise.all(Array.from({ length: 256 }, () => r.take(MiB)));
  assert.equal(results.filter(Boolean).length, initial / MiB);
  await r.refresh(now + step - 1);
  assert.equal(r.row().balance, 0);
  await r.refresh(now + step);
  assert.ok(Number(r.row().balance) > 0);
});

test('expire at the exact deadline, never catch up missed credits and cap accumulated bursts', async () => {
  const r = rig(), fresh = rig();
  await r.refresh(now);
  assert.ok(await r.take(1, now + hour - 1));
  assert.equal(await r.take(1, now + hour), false);
  await r.refresh(now + hour);
  await fresh.refresh(now + hour);
  assert.equal(r.row().balance, fresh.row().balance);
  for (let i = 3; i <= 20; i++) await r.refresh(now + i * step);
  // After ten hours of inactivity even the zero short-term rate cannot fund a whole day.
  assert.ok(Number(r.row().balance) > 300 * MiB && Number(r.row().balance) < 420 * MiB);
});

test('actual recent usage supersedes a quiet cycle and a sustained spike survives anchor rotation', async () => {
  const r = rig();
  for (let d = 1; d <= 2; d++) {
    const at = now - d * day;
    const report = { ros: snapshot(at, (8 - d * 4) * GiB) };
    r.db.sqlite.prepare("INSERT INTO daily_operations_reports(report_date,created_at,snapshot_json,email_json,status) VALUES(?,?,?,'{}','sent')")
      .run(beijingDate(at), at, JSON.stringify(report));
  }
  await r.refresh(now);
  assert.equal(r.row().balance, 0);
  for (const repeated of [false, true]) {
    const hot = rig();
    for (let i = 0; i <= 10; i++) {
      const t = now + (repeated && i === 9 ? 8 : i) * step;
      await hot.refresh(now + i * step, snapshot(t, (8 + 9 * (t - now) / day) * GiB));
      if (i >= 2) assert.equal(hot.row().balance, 0);
    }
  }
});

test('a long sampling gap cannot average away a spike before a new short window exists', async () => {
  const r = rig();
  await r.refresh(now);
  await r.refresh(now + hour, snapshot(now + hour, 8.5 * GiB));
  assert.equal(r.row().short_rate, 12 * GiB);
  assert.equal(r.row().status, 'limited');
  for (const elapsed of [day, day + step]) {
    await r.refresh(now + elapsed, snapshot(now + elapsed, 11.5 * GiB));
    assert.equal(r.row().balance, 0);
    assert.equal(r.row().short_rate, 12 * GiB);
    assert.equal(r.row().anchor_at, now + day);
    assert.equal(await r.take(1, now + elapsed), false);
  }
  await r.refresh(now + day + hour, snapshot(now + day + hour, 11.5 * GiB));
  assert.equal(r.row().short_rate, 0);
  assert.ok(await r.take(1, now + day + hour));

  const boundary = rig();
  await boundary.refresh(now);
  await boundary.refresh(now + 4 * hour, snapshot(now + 4 * hour, 8.5 * GiB));
  assert.equal(boundary.row().short_rate, 3 * GiB);
});

test('a changed plan needs two fresh observations and starts with one credit on the existing D1 schema', async () => {
  for (const plan of [100, 64]) {
    const r = rig(), fresh = rig();
    r.db.sqlite.exec(`CREATE TABLE download_route_budget (
      id INTEGER PRIMARY KEY CHECK(id=1), refreshed INTEGER NOT NULL, valid_until INTEGER NOT NULL, status TEXT NOT NULL,
      period INTEGER, reset INTEGER, sampled INTEGER, used INTEGER, total INTEGER,
      anchor_at INTEGER, anchor_used INTEGER, short_rate REAL, balance INTEGER NOT NULL CHECK(balance>=0)
    )`);
    await r.refresh(now);
    assert.ok(await r.take(1));
    await r.refresh(now + step, snapshot(now + step, 8 * GiB + MiB, start, reset, plan));
    assert.equal(r.row().balance, 0);
    assert.equal(await r.take(1, now + step), false);
    const confirmed = snapshot(now + hour, 8 * GiB + 2 * MiB, start, reset, plan);
    await r.refresh(now + hour, confirmed);
    await fresh.refresh(now + hour, confirmed);
    assert.equal(r.row().total, plan * GiB);
    assert.equal(r.row().balance, fresh.row().balance);
    assert.equal(r.row().anchor_at, now + hour);
    assert.ok(await r.take(1, now + hour));
    await r.refresh(now + hour + step, snapshot(now + hour + step, 8 * GiB + 3 * MiB, start, reset, plan));
    assert.equal(r.row().status, 'ready');
  }
});

test('a plan change never confirms from repeated, interrupted, regressing or overlapping reports', async () => {
  const candidate = (slot: number, plan = 100, size = slot) =>
    snapshot(now + slot * step, 8 * GiB + size * MiB, start, reset, plan);
  for (const interruption of [candidate(1), candidate(2, 100, 0), candidate(2, 96),
    snapshot(now + hour, 8 * GiB + 2 * MiB, start, reset + day, 100),
    { ...candidate(2), state: 'degraded' as const }, undefined]) {
    const r = rig();
    await r.refresh(now);
    await r.refresh(now + step, candidate(1));
    assert.equal(r.row().status, 'plan_pending');
    if (interruption) await r.refresh(now + hour, interruption);
    assert.equal(await r.take(1, now + hour), false);
    await r.refresh(now + 3 * step, candidate(3));
    assert.equal(r.row().status, 'plan_pending');
    assert.equal(await r.take(1, now + 3 * step), false);
    await r.refresh(now + 4 * step, candidate(4));
    assert.ok(await r.take(1, now + 4 * step));
  }
  const r = rig();
  await r.refresh(now);
  await r.refresh(now + step, candidate(1, 100, -1));
  assert.equal(r.row().status, 'out_of_order');
  await r.refresh(now + hour, candidate(2));
  assert.equal(r.row().status, 'plan_pending');
  await r.refresh(now + 3 * step, candidate(3, 100, 1));
  assert.equal(r.row().status, 'out_of_order');
  assert.equal(await r.take(1, now + 3 * step), false);
});

test('a confirmed plan still respects a spike spanning the change', async () => {
  const r = rig();
  await r.refresh(now);
  await r.refresh(now + step, snapshot(now + step, 8.5 * GiB, start, reset, 100));
  await r.refresh(now + hour, snapshot(now + hour, 8.5 * GiB, start, reset, 100));
  assert.equal(r.row().total, 100 * GiB);
  assert.equal(r.row().status, 'limited');
  assert.equal(await r.take(1, now + hour), false);
  await r.refresh(now + 2 * hour, snapshot(now + 2 * hour, 8.5 * GiB, start, reset, 100));
  assert.ok(await r.take(1, now + 2 * hour));
});

test('a failed budget read or initialization pauses still-valid credit and cannot erase a newer refresh', async () => {
  for (const fault of ['SELECT * FROM download_route_budget', 'CREATE TABLE IF NOT EXISTS download_route_budget']) {
    const r = rig();
    await r.refresh(now);
    r.db.failOn = fault;
    await r.refresh(now + step);
    r.db.failOn = '';
    assert.equal(r.row().status, 'refresh_failed');
    assert.equal(await r.take(1, now + step), false);
    await r.refresh(now + hour);
    assert.ok(await r.take(1, now + hour));
    const latest = r.row();
    r.db.failOn = fault;
    await r.refresh(now + step);
    assert.deepEqual(r.row(), latest);
  }
});

test('cron reports an unwritable pause, while other scheduled work can complete', async t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const r = rig(), pending: Promise<unknown>[] = [];
  const stats = new Database();
  r.env.DB = stats;
  r.db.failOn = 'download_route_budget';
  worker.scheduled({ scheduledTime: now }, r.env, { waitUntil: p => { pending.push(p); } });
  const results = await Promise.allSettled(pending);
  const failures = results.filter(result => result.status === 'rejected');
  assert.equal(failures.length, 1);
  assert.match(String(failures[0]!.reason), /download_budget_pause_failed/);
  assert.ok(stats.queries.some(sql => sql.includes('DELETE FROM request_rate_limits')));
});

test('bad observations invalidate existing credits even with a fresh RPC timestamp', async () => {
  const t = now + step;
  const stale = snapshot(t - 2 * hour);
  stale.observedAt = new Date(t).toISOString();
  const noMonitor = snapshot(t), expired = snapshot(t), malformed = snapshot(t), truncated = snapshot(t);
  noMonitor.data.instances[0]!.monitorAvailable = false;
  expired.data.instances[0]!.expiresAt = seconds(t);
  malformed.data.instances[0]!.expiresAt = 'invalid';
  truncated.data.truncatedInstances = true;
  for (const bad of [stale, noMonitor, expired, malformed, truncated, snapshot(t + 1000), snapshot(now - 1000),
    snapshot(t, 7 * GiB), snapshot(t, 73 * GiB), snapshot(t, 8 * GiB, start, reset + day),
    { ...snapshot(t), state: 'degraded' as const }]) {
    const r = rig();
    await r.refresh(now);
    assert.ok(await r.take(1));
    await r.refresh(t, bad);
    assert.equal(await r.take(1, t), false);
    if (bad === noMonitor) assert.equal(r.row().status, 'monitor_missing');
    if (bad === malformed) assert.equal(r.row().status, 'expiry_invalid');
  }
  const r = rig();
  await r.refresh(now);
  r.env.OPERATOR_ROS = { snapshot: async () => { throw new Error('offline'); } };
  await r.refresh(t);
  assert.equal(await r.take(1, t), false);
});

test('check provider timestamps at RPC completion without extending or replaying the scheduled slot', async () => {
  const r = rig();
  const env = { ...r.env, OPERATOR_ROS: { snapshot: async () => snapshot(now + 2000) } };
  await refreshDownloadBudget(env, now, () => now + 3000);
  assert.equal(r.row().status, 'ready');
  assert.ok(await r.take(1, now + 3001));
  assert.equal(await r.take(1, now + hour), false);
  await refreshDownloadBudget(env, now + step, () => now + hour);
  assert.equal(r.row().refreshed, now);
  await r.refresh(now + 3 * hour, snapshot(now));
  assert.equal(r.row().status, 'stale_sample');
});

test('reset discards all previous grants and follows the next live plan', async () => {
  const r = rig(), fresh = rig();
  await r.refresh(reset - step);
  assert.ok(await r.take(1, reset - 1));
  assert.equal(await r.take(1, reset), false);
  await r.refresh(reset, snapshot(reset, 0, reset, reset + 30 * day, 48));
  assert.equal(await r.take(1, reset), false);
  const next = snapshot(reset + step, 3 * MiB, reset, reset + 30 * day, 48);
  await r.refresh(reset + step, next);
  await fresh.refresh(reset + step, next);
  assert.equal(r.row().balance, fresh.row().balance);
  assert.ok(await r.take(1, reset + step));
});

test('an intervening cron update fences stale refreshes, while concurrent valid charges are preserved', async () => {
  const r = rig();
  await r.refresh(now);
  const delayed = { ...r.env, OPERATOR_ROS: { snapshot: async () => {
    await r.refresh(now + step, snapshot(now + step, 74 * GiB));
    return snapshot(now + step / 2);
  } } };
  await refreshDownloadBudget(delayed, now + hour);
  assert.equal(r.row().used, 74 * GiB);
  assert.equal(r.row().balance, 0);

  const a = rig(), b = rig();
  await a.refresh(now);
  await b.refresh(now);
  await refreshDownloadBudget({ ...a.env, OPERATOR_ROS: { snapshot: async () => {
    assert.ok(await a.take(MiB, now + step));
    return snapshot(now + step);
  } } }, now + step);
  await b.refresh(now + step);
  assert.equal(a.row().balance, Number(b.row().balance) - MiB);
});
