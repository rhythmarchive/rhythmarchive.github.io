import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import test from "node:test";
import { D1StatsStore, handleRequest, processPendingUpdateReminderNotifications, UPDATE_REMINDER_DAILY_EMAIL_LIMIT, type D1Database, type D1PreparedStatement, type D1Result, type StatsEvent } from "../src/core.js";
import { RANKING_CACHE_TTL_MS, type RankingCache } from "../src/ranking-cache.js";
import { PUBLIC_RESOURCE_IDS } from "../src/public-resource-registry.js";
import { acceptResourceReport, processResourceReports, validateResourceReport } from '../src/resource-reports.js';
import { ARCAEA_APK_STATS_ID } from '../../../packages/domain/src/apk-download.js';

test('APK source switches share download dedupe, site totals, origin checks and exclude image rankings', async () => {
  const db = new SqliteD1();
  const env = { DB: db };
  const request = (origin = 'https://rhythmarchive.github.io') => new Request('https://api.test/v1/events', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'apk_download', visitorId: '11111111-1111-4111-8111-111111111111' }),
  });
  assert.equal((await handleRequest(request('https://evil.example'), env)).status, 403);
  for (const [now, expected] of [[1000, true], [1001, false], [11001, true]] as const) {
    const response = await handleRequest(request(), env, { now: () => now });
    assert.equal(response.status, 200);
    assert.equal((await response.json() as { counted: { download: boolean } }).counted.download, expected);
  }
  const store = new D1StatsStore(db);
  assert.deepEqual(await store.getResourceTotals(), { totalViews: 0, totalDownloads: 2 });
  assert.equal(db.sqlite.prepare('SELECT total_downloads FROM resource_stats WHERE resource_id = ?').get(ARCAEA_APK_STATS_ID)?.total_downloads, 2);
  assert.deepEqual(await store.getResourceRanking('all', '1970-01-01', 12), []);
  assert.deepEqual(await store.getResourceRanking('7d', '1970-01-01', 12), []);
});

test("achievement positions are stable across retries and scoped to each stamp", async () => {
  const db = new SqliteD1();
  const send = (who: number, ids: number[], pending = ids) => handleRequest(new Request("https://api.test/v1/achievements", {
    method: "POST", headers: { Origin: "https://rhythmarchive.github.io", "Content-Type": "application/json" },
    body: JSON.stringify({ visitorId: `11111111-1111-4111-8111-11111111111${who}`, ids, pending }),
  }), { DB: db });
  assert.equal((await send(1, [46])).status, 400);
  assert.equal((await send(1, [19])).status, 400);
  assert.deepEqual(await (await send(1, [45])).json(), { ok:true, achievements:[{id:45,position:1,total:1}] });
  assert.equal((await send(1, [0], [2])).status, 400);
  assert.equal((await send(1, [0, 35])).status, 200);
  await send(1, [0, 35]);
  assert.deepEqual(await (await send(2, [0])).json(), { ok: true, achievements: [{id:0, position:2, total:2}] });
  assert.deepEqual(await (await send(1, [0,35], [])).json(), { ok: true, achievements: [
    {id:0, position:1, total:2}, {id:35, position:1, total:1}
  ] });
  assert.deepEqual(await (await send(3, [0], [])).json(), { ok:true, achievements:[] });
});

class SqliteD1 implements D1Database {
  // Existing D1 migrations use SQLite's legacy double-quoted string literals.
  readonly sqlite = new DatabaseSync(":memory:", { enableDoubleQuotedStringLiterals: true });
  readonly queries: string[] = [];
  missingRateRow = false;
  failRateRead = false;
  failRanking = false;
  failDownloads = false;
  constructor(through = "9999") {
    const directory = new URL("../migrations/", import.meta.url);
    for (const file of readdirSync(directory).filter((name) => name.endsWith(".sql") && name.slice(0, 4) <= through).sort()) {
      this.sqlite.exec(readFileSync(new URL(file, directory), "utf8"));
    }
  }
  prepare(sql: string): D1PreparedStatement {
    const db = this;
    function statement(values: SQLInputValue[] = []): D1PreparedStatement {
      function execute() {
        db.queries.push(sql);
        if (db.failRateRead && sql.includes("request_rate_limits")) throw new Error("rate read failed");
        if (db.failRanking && sql.includes("SUM(daily_views) AS total_views")) throw new Error("ranking failed");
        if (db.failDownloads && sql.includes("SUM(total_downloads)")) throw new Error("download total failed");
        return db.sqlite.prepare(sql);
      }
      return {
        bind: (...args) => statement(args as SQLInputValue[]),
        async run<T>(): Promise<D1Result<T>> {
          return { meta: { changes: Number(execute().run(...values).changes) } };
        },
        async first<T>(): Promise<T | null> {
          const prepared = execute();
          if (db.missingRateRow && sql.includes("request_rate_limits")) return null;
          return (prepared.get(...values) as T | undefined) ?? null;
        },
        async all<T>(): Promise<D1Result<T>> { return { results: execute().all(...values) as T[] }; },
      };
    }
    return statement();
  }
  async batch(statements: D1PreparedStatement[]): Promise<D1Result[]> {
    this.sqlite.exec("BEGIN");
    try {
      const results: D1Result[] = [];
      for (const statement of statements) results.push(await statement.run());
      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) { this.sqlite.exec("ROLLBACK"); throw error; }
  }
  plan(sql: string, ...args: SQLInputValue[]): string {
    return this.sqlite.prepare("EXPLAIN QUERY PLAN " + sql).all(...args).map((row) => row.detail).join(" | ");
  }
}

class TestCache implements RankingCache {
  readonly values = new Map<string, Response>();
  failMatch = false;
  failPut = false;
  async match(request: Request): Promise<Response | undefined> {
    if (this.failMatch) throw new Error("cache match failed");
    return this.values.get(request.url)?.clone();
  }
  async put(request: Request, response: Response): Promise<void> {
    if (this.failPut) throw new Error("cache put failed");
    assert.equal(response.headers.get("Cache-Control"), "public, max-age=60");
    assert.equal(response.headers.has("Access-Control-Allow-Origin"), false);
    this.values.set(request.url, response.clone());
  }
}

const visitorId = "11111111-1111-4111-8111-111111111111";
const resourceId = [...PUBLIC_RESOURCE_IDS][0]!;
const now = Date.UTC(2026, 9, 3, 12);
const date = "2026-10-03";
const rankingPath = "/v1/resources/ranking?period=7d&limit=6";

test("reminder note migration preserves history and retries keep each notification's own text", async () => {
  const db = new SqliteD1('0007');
  // Production applied the independent operations migration before this draft.
  db.sqlite.exec(readFileSync(new URL('../migrations/0009_daily_operations.sql', import.meta.url), 'utf8'));
  db.sqlite.exec("INSERT INTO version_source_state(source_id,observation_json,checked_at) VALUES ('existing-source','{}',1)");
  db.sqlite.exec(`INSERT INTO update_reminder_cycles(game,cycle_number,first_reminded_at,last_reminded_at) VALUES ('phigros',1,1,1);
    INSERT INTO update_reminder_notifications(id,cycle_id,reminder_count,reminded_at,notification_status) VALUES ('old-sent',last_insert_rowid(),1,1,'sent')`);
  db.sqlite.exec(readFileSync(new URL('../migrations/0008_update_reminder_notes.sql', import.meta.url), 'utf8'));
  assert.deepEqual({ ...db.sqlite.prepare("SELECT note,notification_status FROM update_reminder_notifications WHERE id='old-sent'").get()! }, { note: '', notification_status: 'sent' });
  assert.equal(db.sqlite.prepare("SELECT checked_at FROM version_source_state WHERE source_id='existing-source'").get()?.checked_at, 1);
  const store = new D1StatsStore(db);
  await store.recordUpdateReminder(visitorId, 'arcaea', now, 'first note');
  const duplicate = await store.recordUpdateReminder(visitorId, 'arcaea', now + 1, 'changed note');
  assert.equal(duplicate.status, 'duplicate');
  await store.recordUpdateReminder('22222222-2222-4222-8222-222222222222', 'arcaea', now + 2, 'second note');
  const claims = await store.claimDueUpdateReminderNotifications(now + 3);
  assert.deepEqual(claims.map(claim => claim.note), ['first note', 'second note']);
  const first = claims[0]!;
  await store.markUpdateReminderNotificationFailed(first, now + 4, now + 1000, 'temporary');
  const retry = await store.claimDueUpdateReminderNotifications(now + 1001);
  assert.equal(retry.length, 1);
  assert.equal(retry[0]?.notificationId, first.notificationId);
  assert.equal(retry[0]?.note, 'first note');
});

test("resource totals are opt-in, historical, coalesced and cached without extra writes", async () => {
  // C1 must work on the existing schema without the C2 note migration.
  const db = new SqliteD1('0007');
  db.sqlite.exec(`INSERT INTO resource_stats(resource_id,total_views,total_downloads,updated_at) VALUES ('retired-resource',12,7,1), ('${resourceId}',8,2,1)`);
  const cache = new TestCache();
  await api(db, req('/v1/site/stats'), now, cache);
  await api(db, req('/v1/events', { type: 'site_visit', visitorId }), now, cache);
  assert.equal(db.queries.filter(sql => sql.includes('SUM(total_downloads)')).length, 0);
  const responses = await Promise.all(Array.from({ length: 8 }, () => api(db, req('/v1/site/stats?downloads=1'), now, cache)));
  for (const response of responses) {
    const value = await response.json() as { totalViews: number; totalDownloads: number };
    assert.equal(value.totalViews, 20);
    assert.equal(value.totalDownloads, 9);
  }
  assert.equal(db.queries.filter(sql => sql.includes('SUM(total_views)')).length, 1);
  assert.equal(db.queries.filter(sql => sql.includes('SUM(total_downloads)')).length, 1);
  db.sqlite.exec(`UPDATE resource_stats SET total_views=14,total_downloads=8 WHERE resource_id='retired-resource'`);
  const warm = await api(db, req('/v1/events', { type: 'site_visit', visitorId, includeDownloads: true }), now + 1, cache);
  const { site } = await warm.json() as { site: { totalViews: number; totalDownloads: number } };
  assert.equal(site.totalViews, 20);
  assert.equal(site.totalDownloads, 9);
  assert.equal(db.queries.filter(sql => sql.includes('SUM(total_downloads)')).length, 1);
  const fresh = await api(db, req('/v1/site/stats?downloads=1'), now + RANKING_CACHE_TTL_MS + 1, cache);
  const refreshed = await fresh.json() as { totalViews: number; totalDownloads: number };
  assert.equal(refreshed.totalViews, 22);
  assert.equal(refreshed.totalDownloads, 10);
  assert.equal(db.queries.filter(sql => sql.includes('SUM(total_views)')).length, 2);
  assert.equal(db.queries.filter(sql => sql.includes('SUM(total_downloads)')).length, 2);
});

test("resource aggregate failure keeps visits and does not cache unknown as zero", async () => {
  const db = new SqliteD1('0007');
  const cache = new TestCache();
  db.failDownloads = true;
  const response = await api(db, req('/v1/events', { type: 'site_visit', visitorId, includeDownloads: true }), now, cache);
  const value = await response.json() as { site: { totalVisits: number; totalDownloads?: number; totalViews?: number } };
  assert.equal(value.site.totalVisits, 1);
  assert.equal(value.site.totalDownloads, undefined);
  assert.equal(value.site.totalViews, undefined);
  assert.equal(cache.values.size, 0);
  db.failDownloads = false;
  const retry = await api(db, req('/v1/site/stats?downloads=1'), now + 1, cache);
  const empty = await retry.json() as { totalViews: number; totalDownloads: number };
  assert.equal(empty.totalViews, 0);
  assert.equal(empty.totalDownloads, 0);
  cache.failMatch = cache.failPut = true;
  assert.equal((await api(db, req('/v1/site/stats?downloads=1'), now + 2, cache)).status, 200);
});

function req(path: string, body?: StatsEvent, origin = "https://rhythmarchive.github.io") {
  return new Request("https://stats.example.test" + path, {
    method: body ? "POST" : "GET", headers: { Origin: origin, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
function api(db: SqliteD1, request: Request, at = now, cache?: TestCache) {
  return handleRequest(request, { DB: db, SITE_TIME_ZONE: "UTC", ALLOWED_ORIGINS: "https://rhythmarchive.github.io,http://localhost:4321" }, {
    now: () => at, ...(cache ? { rankingCache: cache } : {}),
  });
}
async function seed(db: SqliteD1) {
  await new D1StatsStore(db).recordEvent({ type: "resource_detail", visitorId, resourceId }, now, date);
  db.queries.length = 0;
}

test("real SQLite dedupe expires exactly without Cron and preserves view/download windows", async () => {
  const db = new SqliteD1();
  const store = new D1StatsStore(db);
  const site: StatsEvent = { type: "site_visit", visitorId };
  assert.equal((await store.recordEvent(site, now, date)).siteVisitCounted, true);
  assert.equal((await store.recordEvent(site, now + 1_799_999, date)).siteVisitCounted, false);
  assert.equal((await store.recordEvent(site, now + 1_800_000, date)).siteVisitCounted, true);
  const detail: StatsEvent = { type: "resource_detail", visitorId, resourceId };
  const download: StatsEvent = { type: "resource_download", visitorId, resourceId };
  assert.equal((await store.recordEvent(detail, now, date)).viewCounted, true);
  assert.deepEqual((await store.recordEvent(download, now, date)).resource, { views: 1, downloads: 1 });
  assert.equal((await store.recordEvent(download, now + 9_999, date)).downloadCounted, false);
  assert.equal((await store.recordEvent(download, now + 10_000, date)).downloadCounted, true);
  const concurrent = await Promise.all([store.recordEvent(detail, now + 1_800_000, date), store.recordEvent(detail, now + 1_800_000, date)]);
  assert.equal(concurrent.filter((event) => event.viewCounted).length, 1);
  assert.deepEqual((await store.getResourceStats([resourceId])).get(resourceId), { views: 2, downloads: 2 });
  assert.equal(db.queries.some((sql) => /DELETE FROM event_dedupe/u.test(sql)), false);
  // Other expired keys remain for Cron rather than being removed by this request.
  assert.equal(db.sqlite.prepare("SELECT count(*) AS n FROM event_dedupe WHERE dedupe_kind='download'").get()!.n, 1);
  await store.cleanup(now + 1_800_001, date);
  assert.equal(db.sqlite.prepare("SELECT count(*) AS n FROM event_dedupe WHERE dedupe_kind='download'").get()!.n, 0);
});

test("one statement preserves scope, thresholds and exact window reset for real D1 rate limits", async () => {
  for (const [scope, window, max] of [["events", 60_000, 60], ["resource-stats", 60_000, 60], ["stats-read", 60_000, 120], ["update-reminders", 600_000, 20]] as const) {
    const db = new SqliteD1();
    const store = new D1StatsStore(db);
    for (let i = 0; i < max; i++) assert.equal((await store.consumeRequestRateLimit("ip", scope, now, window, max)).allowed, true);
    assert.deepEqual(await store.consumeRequestRateLimit("ip", scope, now + window - 1, window, max), { allowed: false, retryAfterSeconds: 1 });
    assert.equal((await store.consumeRequestRateLimit("ip", "other", now, window, max)).allowed, true);
    assert.equal((await store.consumeRequestRateLimit("ip", scope, now + window, window, max)).allowed, true);
    assert.equal(db.queries.some((sql) => /DELETE FROM request_rate_limits/u.test(sql)), false);
    // The counter UPSERT returns the new state, so each call is one statement.
    assert.equal(db.queries.length, max + 3);
  }
});

test("missing or failing durable rate state fails closed even with a cached ranking", async () => {
  const db = new SqliteD1();
  const cache = new TestCache();
  await seed(db);
  assert.equal((await api(db, req(rankingPath), now, cache)).status, 200);
  for (const mode of ["missing", "failure"]) {
    db.missingRateRow = mode === "missing";
    db.failRateRead = mode === "failure";
    assert.equal((await api(db, req(rankingPath), now, cache)).status, 503);
  }
});

test("real endpoint SQL counts drop by one statement per limited request without changing event counters", async () => {
  const db = new SqliteD1();
  async function event(type: StatsEvent["type"], expected: number, at = now) {
    db.queries.length = 0;
    const body: StatsEvent = type === "site_visit" ? { type, visitorId } : { type, visitorId, resourceId };
    assert.equal((await api(db, req("/v1/events", body), at)).status, 200);
    assert.equal(db.queries.length, expected, type);
    assert.equal(db.queries.some((sql) => sql.includes("DELETE")), false);
  }
  await event("site_visit", 6);
  await event("site_visit", 4);
  await event("resource_detail", 5);
  await event("resource_detail", 3);
  await event("resource_download", 6);
  await event("resource_download", 4);
  await event("resource_download", 8, now + 1_800_000);
});

test("ranking cache reuses data for 60s, separates date/period/limit and keeps per-request CORS", async () => {
  const db = new SqliteD1();
  const cache = new TestCache();
  await seed(db);
  const first = await api(db, req(rankingPath), now, cache);
  const payload = await first.json();
  assert.equal(db.queries.length, 2);
  db.queries.length = 0;
  const hit = await api(db, req("/v1/resources/ranking?limit=6&period=7d&ignored=value", undefined, "http://localhost:4321"), now + 1, cache);
  assert.deepEqual(await hit.json(), payload);
  assert.equal(hit.headers.get("Access-Control-Allow-Origin"), "http://localhost:4321");
  assert.equal(hit.headers.get("Cache-Control"), "no-store");
  assert.equal(db.queries.length, 1);
  db.sqlite.exec("UPDATE resource_daily_stats SET daily_views=20");
  assert.deepEqual(await (await api(db, req(rankingPath), now + RANKING_CACHE_TTL_MS - 1, cache)).json(), payload);
  const refreshed = await (await api(db, req(rankingPath), now + RANKING_CACHE_TTL_MS, cache)).json() as { entries: { views: number }[] };
  assert.equal(refreshed.entries[0]!.views, 20);
  for (const [path, at] of [["/v1/resources/ranking?period=all&limit=6", now], ["/v1/resources/ranking?period=7d&limit=30", now], [rankingPath, now + 86_400_000]] as const) {
    db.queries.length = 0;
    assert.equal((await api(db, req(path), at, cache)).status, 200);
    assert.equal(db.queries.length, 2);
  }
  assert.equal(cache.values.size, 4);
});

test("concurrent ranking misses share one aggregation; failures are never cached", async () => {
  const db = new SqliteD1();
  const cache = new TestCache();
  await seed(db);
  const responses = await Promise.all([api(db, req(rankingPath), now, cache), api(db, req(rankingPath), now, cache)]);
  assert.ok(responses.every((response) => response.status === 200));
  assert.equal(db.queries.filter((sql) => sql.includes("SUM(daily_views) AS total_views")).length, 1);
  assert.equal(db.queries.length, 3);
  cache.values.clear();
  db.failRanking = true;
  assert.equal((await api(db, req(rankingPath), now, cache)).status, 503);
  assert.equal(cache.values.size, 0);
  db.failRanking = false;
  assert.equal((await api(db, req(rankingPath), now, cache)).status, 200);
  for (const mode of ["match", "put", "invalid-data"]) {
    cache.values.clear();
    cache.failMatch = mode === "match";
    cache.failPut = mode === "put";
    if (mode === "invalid-data") {
      // Reuse a known key but corrupt its body.
      cache.failMatch = false; cache.failPut = false;
      await api(db, req(rankingPath), now, cache);
      const key = [...cache.values.keys()][0]!;
      cache.values.set(key, new Response("not JSON"));
    }
    db.queries.length = 0;
    assert.equal((await api(db, req(rankingPath), now, cache)).status, 200);
    assert.equal(db.queries.length, 2);
  }
});

test("cached rankings still enforce durable/native limits and origin validation", async () => {
  const db = new SqliteD1();
  const cache = new TestCache();
  await seed(db);
  for (let i = 0; i < 120; i++) assert.equal((await api(db, req(rankingPath), now, cache)).status, 200);
  db.queries.length = 0;
  assert.equal((await api(db, req(rankingPath), now, cache)).status, 429);
  assert.equal(db.queries.length, 1);
  for (const mode of ["reject", "throw"]) {
    db.queries.length = 0;
    const response = await handleRequest(req(rankingPath), { DB: db, RATE_LIMITER: { limit: async () => {
      if (mode === "throw") throw new Error("native unavailable");
      return { success: false };
    } } }, { rankingCache: cache, now: () => now });
    assert.equal(response.status, mode === "throw" ? 503 : 429);
    assert.equal(db.queries.length, 0);
  }
  db.queries.length = 0;
  assert.equal((await api(db, req(rankingPath, undefined, "https://evil.example"), now, cache)).status, 403);
  assert.equal(db.queries.length, 0);
});

test("scheduled rate cleanup is an indexed range and ranking date index is retained", async () => {
  const db = new SqliteD1();
  assert.match(db.plan("DELETE FROM request_rate_limits WHERE window_started_at + ? <= ?", 86_400_000, now), /SCAN request_rate_limits/u);
  await new D1StatsStore(db).cleanup(now, date);
  const cleanup = db.queries.find((sql) => sql.includes("DELETE FROM request_rate_limits"))!;
  assert.match(db.plan(cleanup, now - 86_400_000), /SEARCH request_rate_limits USING INDEX request_rate_limits_window_idx/u);
  assert.match(db.plan("SELECT window_started_at,request_count FROM request_rate_limits WHERE rate_key=? AND scope=?", "ip", "events"), /SEARCH request_rate_limits USING INDEX/u);
  db.queries.length = 0;
  await new D1StatsStore(db).getResourceRanking("7d", date, 6);
  assert.match(db.plan(db.queries[0]!, "2026-09-27", date, 6), /USING COVERING INDEX resource_daily_stats_date_rank_idx/u);
  db.sqlite.prepare("INSERT INTO request_rate_limits VALUES ('expired','events',?,1),('active','events',?,1)").run(now - 86_400_000, now);
  await new D1StatsStore(db).cleanup(now, date);
  assert.deepEqual(db.sqlite.prepare("SELECT rate_key FROM request_rate_limits").all().map((row) => row.rate_key), ["active"]);
});


const emailConfig = { RESEND_API_KEY: "test-key", UPDATE_REMINDER_EMAIL_TO: "owner", TURNSTILE_REQUIRED: "false" };
function reminderRequest(visitor: string) {
  return new Request("https://stats.example.test/v1/update-reminders", {
    method: "POST", headers: { Origin: "https://rhythmarchive.github.io", "Content-Type": "application/json" },
    body: JSON.stringify({ visitorId: visitor, game: "arcaea" }),
  });
}

test("real D1 sends each counted reminder and atomically deduplicates concurrent visitors", async () => {
  const db = new SqliteD1();
  const store = new D1StatsStore(db);
  let calls = 0;
  const fetchImpl = async () => { calls++; return new Response(null, { status: 204 }); };
  const env = { DB: db, ...emailConfig };
  assert.equal((await handleRequest(reminderRequest(visitorId), env, { now: () => now, fetchImpl })).status, 202);
  assert.equal((await handleRequest(reminderRequest(crypto.randomUUID()), env, { now: () => now + 1, fetchImpl })).status, 202);
  assert.equal((await handleRequest(reminderRequest(visitorId), env, { now: () => now + 2, fetchImpl })).status, 409);
  assert.equal(calls, 2);
  const concurrentVisitor = crypto.randomUUID();
  const results = await Promise.all([store.recordUpdateReminder(concurrentVisitor, "arcaea", now + 3), store.recordUpdateReminder(concurrentVisitor, "arcaea", now + 3)]);
  assert.deepEqual(results.map(r => r.status).sort(), ["accepted", "duplicate"]);
  assert.equal((await store.listPendingUpdateReminders())[0]!.cycleEffectiveReminderCount, 3);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM update_reminder_notifications").get()!.n, 3);
  const limited = await handleRequest(reminderRequest(crypto.randomUUID()), { ...env, RATE_LIMITER: { limit: async () => ({ success: false }) } }, { now: () => now + 4, fetchImpl });
  assert.equal(limited.status, 429);
  assert.equal(calls, 2);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM update_reminder_notifications").get()!.n, 3);
});

test("same visitor sends again exactly after 10 minutes without Cron or duplicate window extension", async () => {
  const db = new SqliteD1();
  const env = { DB: db, ...emailConfig };
  let calls = 0;
  const fetchImpl = async () => { calls++; return new Response(null, { status: 204 }); };
  const submit = (at: number) => handleRequest(reminderRequest(visitorId), env, { now: () => at, fetchImpl });
  assert.equal((await submit(now)).status, 202);
  const duplicate = await submit(now + 599_999);
  assert.equal(duplicate.status, 409);
  const duplicateBody = await duplicate.json() as { status: string; nextAllowedAt: number };
  assert.equal(duplicateBody.status, "duplicate");
  assert.equal(duplicateBody.nextAllowedAt, now + 600_000);
  assert.equal(calls, 1);
  assert.equal((await submit(now + 600_000)).status, 202);
  assert.equal(calls, 2);
  assert.equal((await submit(now + 600_001)).status, 409);
  assert.equal(calls, 2);
  const summary = (await new D1StatsStore(db).listPendingUpdateReminders())[0]!;
  assert.equal(summary.cycleNumber, 1);
  assert.equal(summary.cycleEffectiveReminderCount, 2);
  assert.equal(summary.notificationStatus, "sent");
});

test("D1 daily budget is shared, atomic, conservative, and resets at UTC midnight", async () => {
  const db = new SqliteD1();
  const stores = [new D1StatsStore(db), new D1StatsStore(db)];
  const results = await Promise.all(Array.from({ length: 120 }, (_, i) => stores[i % 2]!.consumeUpdateReminderEmailBudget(now)));
  assert.equal(results.filter(Boolean).length, UPDATE_REMINDER_DAILY_EMAIL_LIMIT);
  assert.equal(await stores[0]!.consumeUpdateReminderEmailBudget(Date.UTC(2026, 9, 3, 23, 59, 59)), false);
  assert.equal(await stores[1]!.consumeUpdateReminderEmailBudget(Date.UTC(2026, 9, 4)), true);
});

test("81st reminder stays counted but is never sent or replayed tomorrow", async () => {
  const db = new SqliteD1();
  const store = new D1StatsStore(db);
  const env = { DB: db, ...emailConfig };
  let calls = 0;
  const fetchImpl = async () => { calls++; return new Response(null, { status: 204 }); };
  for (let i = 0; i < 80; i++) {
    await store.recordUpdateReminder(crypto.randomUUID(), "arcaea", now + i);
    await processPendingUpdateReminderNotifications(env, { store, now: now + i, fetchImpl });
  }
  const capped = await handleRequest(reminderRequest(crypto.randomUUID()), env, { store, now: () => now + 80, fetchImpl });
  assert.equal(capped.status, 202);
  assert.equal(calls, 80);
  const summary = (await store.listPendingUpdateReminders())[0]!;
  assert.equal(summary.cycleEffectiveReminderCount, 81);
  assert.equal(summary.lastNotificationError, "daily_limit_reached");
  assert.equal(summary.nextNotificationAt, null);
  await store.retryUpdateReminderNotification("arcaea", now + 86_400_000);
  await processPendingUpdateReminderNotifications(env, { store, now: now + 86_400_000, fetchImpl });
  assert.equal(calls, 80);
  await store.recordUpdateReminder(crypto.randomUUID(), "arcaea", now + 86_400_001);
  await processPendingUpdateReminderNotifications(env, { store, now: now + 86_400_001, fetchImpl });
  assert.equal(calls, 81);
  assert.equal((await store.listPendingUpdateReminders())[0]!.cycleEffectiveReminderCount, 82);
});

test("each failed email retries independently with stable Resend payload and key", async () => {
  const db = new SqliteD1();
  const store = new D1StatsStore(db);
  const env = { DB: db, ...emailConfig };
  const calls: { body: string; key: string | null }[] = [];
  const fetchImpl = async (_input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ body: String(init?.body), key: new Headers(init?.headers).get("Idempotency-Key") });
    return new Response(null, { status: calls.length === 1 ? 503 : 204 });
  };
  await store.recordUpdateReminder(visitorId, "arcaea", now);
  await processPendingUpdateReminderNotifications(env, { store, now, fetchImpl });
  await store.recordUpdateReminder(crypto.randomUUID(), "arcaea", now + 1000);
  await processPendingUpdateReminderNotifications(env, { store, now: now + 1000, fetchImpl });
  await processPendingUpdateReminderNotifications(env, { store, now: now + 300_000, fetchImpl });
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0], calls[2]);
  assert.notEqual(calls[0]!.key, calls[1]!.key);
  assert.equal(db.sqlite.prepare("SELECT attempts FROM update_reminder_email_daily WHERE send_date = ?").get(date)!.attempts, 3);
  const summary = (await store.listPendingUpdateReminders())[0]!;
  assert.equal(summary.notificationStatus, "sent");
  assert.equal(summary.notificationAttempts, 1);
  assert.equal(summary.lastNotificationError, null);
});

test("budget storage failure keeps the reminder accepted and sends no email", async () => {
  const db = new SqliteD1();
  const store = new D1StatsStore(db);
  store.consumeUpdateReminderEmailBudget = async () => { throw new Error("budget unavailable"); };
  let calls = 0;
  const result = await handleRequest(reminderRequest(visitorId), { DB: db, ...emailConfig }, {
    store, now: () => now, fetchImpl: async () => { calls++; return new Response(null, { status: 204 }); },
  });
  assert.equal(result.status, 202);
  assert.equal(calls, 0);
  assert.equal((await store.listPendingUpdateReminders())[0]!.effectiveReminderCount, 1);
});

test("publication resolve preserves history and reruns cannot close the next cycle or another game", async () => {
  const db = new SqliteD1();
  const store = new D1StatsStore(db);
  await store.recordUpdateReminder(visitorId, "arcaea", now);
  await store.recordUpdateReminder(visitorId, "phigros", now);
  const env = { DB: db, UPDATE_REMINDER_ADMIN_TOKEN: "test-token" };
  const resolve = (cutoff: unknown, at: number) => handleRequest(new Request("https://stats.example.test/v1/admin/update-reminders/arcaea/resolve", {
    method: "POST", headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
    body: JSON.stringify({ createdBefore: cutoff }),
  }), env, { now: () => at });
  const cutoff = new Date(now + 1).toISOString();
  assert.equal((await resolve("invalid", now + 2)).status, 400);
  assert.equal((await resolve(new Date(now + 100).toISOString(), now + 2)).status, 400);
  assert.equal((await resolve(cutoff, now + 2)).status, 200);
  assert.equal(db.sqlite.prepare("SELECT pending FROM update_reminder_games WHERE game='arcaea'").get()!.pending, 0);
  assert.equal(db.sqlite.prepare("SELECT last_reminded_at AS last FROM update_reminder_cycles WHERE game='arcaea'").get()!.last, now);
  const next = await store.recordUpdateReminder(visitorId, "arcaea", now + 3);
  assert.equal(next.status, "accepted");
  if (next.status !== "accepted") throw new Error("expected next cycle");
  assert.equal(next.summary.cycleNumber, 2);
  assert.equal(next.summary.cycleEffectiveReminderCount, 1);
  assert.equal(next.summary.effectiveReminderCount, 2);
  assert.equal((await resolve(cutoff, now + 4)).status, 404);
  const pending = await store.listPendingUpdateReminders();
  assert.equal(pending.find(r => r.game === "arcaea")!.cycleNumber, 2);
  assert.equal(pending.find(r => r.game === "phigros")!.cycleNumber, 1);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM update_reminder_cycles WHERE game='arcaea'").get()!.n, 2);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM update_reminder_notifications").get()!.n, 3);
});

test("publication resolve closes earlier reminders and keeps the ones received after the publication", async () => {
  const db = new SqliteD1();
  const store = new D1StatsStore(db);
  const other = crypto.randomUUID();
  const env = { DB: db, UPDATE_REMINDER_ADMIN_TOKEN: "test-token" };
  const cutoff = now + 60_000;
  const resolve = (at: number) => handleRequest(new Request("https://stats.example.test/v1/admin/update-reminders/berrymelody/resolve", {
    method: "POST", headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
    body: JSON.stringify({ createdBefore: new Date(cutoff).toISOString() }),
  }), env, { now: () => at });
  await store.recordUpdateReminder(visitorId, "berrymelody", now, "before");
  await store.recordUpdateReminder(crypto.randomUUID(), "berrymelody", cutoff, "at the cutoff");
  await store.recordUpdateReminder(visitorId, "berrymelody", cutoff + 600_000, "after");
  await store.recordUpdateReminder(other, "berrymelody", cutoff + 600_001, "after too");

  const stale = await store["getPendingUpdateReminderCycleV2"]("berrymelody");
  assert.equal((await resolve(cutoff + 86_400_000)).status, 200);
  const pending = (await store.listPendingUpdateReminders())[0]!;
  assert.deepEqual([pending.game, pending.cycleNumber, pending.cycleEffectiveReminderCount, pending.effectiveReminderCount], ["berrymelody", 2, 2, 4]);
  assert.deepEqual([pending.firstReminderAt, pending.lastReminderAt], [cutoff + 600_000, cutoff + 600_001]);
  const cycles = db.sqlite.prepare("SELECT cycle_number, pending, effective_reminder_count AS count, first_reminded_at AS first, last_reminded_at AS last FROM update_reminder_cycles ORDER BY cycle_number").all().map(row => ({ ...row }));
  assert.deepEqual(cycles, [
    { cycle_number: 1, pending: 0, count: 2, first: now, last: cutoff },
    { cycle_number: 2, pending: 1, count: 2, first: cutoff + 600_000, last: cutoff + 600_001 },
  ]);
  const notes = db.sqlite.prepare("SELECT c.cycle_number AS cycle, n.reminder_count AS count, n.note FROM update_reminder_notifications n JOIN update_reminder_cycles c ON c.id = n.cycle_id ORDER BY n.reminded_at").all().map(row => ({ ...row }));
  assert.deepEqual(notes, [
    { cycle: 1, count: 1, note: "before" }, { cycle: 1, count: 2, note: "at the cutoff" },
    { cycle: 2, count: 1, note: "after" }, { cycle: 2, count: 2, note: "after too" },
  ]);

  // Rerunning the same publication changes nothing and never closes the later reminders.
  const readCycles = () => db.sqlite.prepare("SELECT * FROM update_reminder_cycles ORDER BY id").all().map(row => ({ ...row }));
  const settled = readCycles();
  assert.equal((await resolve(cutoff + 86_400_001)).status, 404);
  // An overlapping request that still saw the old cycle must not move or count anything twice.
  const overlapping = new D1StatsStore(db);
  overlapping["getPendingUpdateReminderCycleV2"] = async () => stale;
  assert.equal(await overlapping.resolveUpdateReminder("berrymelody", cutoff + 86_400_002, cutoff), undefined);
  assert.deepEqual(readCycles(), settled);
  assert.deepEqual((await store.listPendingUpdateReminders())[0], pending);
  // The per-visitor window and the numbering continue inside the new cycle.
  assert.equal((await store.recordUpdateReminder(other, "berrymelody", cutoff + 600_002)).status, "duplicate");
  const next = await store.recordUpdateReminder(crypto.randomUUID(), "berrymelody", cutoff + 700_000);
  assert.deepEqual([next.status, next.summary.cycleNumber, next.summary.cycleEffectiveReminderCount], ["accepted", 2, 3]);
  // Only reminders that are still open can be mailed.
  const mailed: string[] = [];
  await processPendingUpdateReminderNotifications({ DB: db, ...emailConfig }, { store, now: cutoff + 700_001,
    fetchImpl: async (_input, init) => { mailed.push(String(init!.body)); return new Response(null, { status: 204 }); } });
  assert.equal(mailed.length, 3);
  assert.ok(mailed.every(body => !body.includes("before") && !body.includes("at the cutoff")));
  assert.equal((await store.listPendingUpdateReminders())[0]!.notificationStatus, "sent");
});

test("overlapping resolves with different cutoffs keep the first result, even in the same millisecond", async () => {
  const tables = ["cycles", "notifications", "cycle_visitors", "games"];
  for (const [first, second] of [[10, 2], [2, 10], [3, 2], [2, 3]] as const) for (const delay of [0, 1]) {
    const db = new SqliteD1();
    const store = new D1StatsStore(db);
    for (const offset of [1, 3, 4]) await store.recordUpdateReminder(crypto.randomUUID(), "arcaea", now + offset);
    db.sqlite.exec("UPDATE update_reminder_cycles SET last_notification_error = 'http_500'");
    const stale = await store["getPendingUpdateReminderCycleV2"]("arcaea");
    assert.ok(await store.resolveUpdateReminder("arcaea", now + 20, now + first));
    const read = () => tables.map(table => db.sqlite.prepare(`SELECT * FROM update_reminder_${table}`).all().map(row => ({ ...row })));
    const closed = read();
    assert.equal(closed[0]![0]!.last_notification_error, "http_500", "the claim never outlives the transaction");
    store["getPendingUpdateReminderCycleV2"] = async () => stale;
    assert.equal(await store.resolveUpdateReminder("arcaea", now + 20 + delay, now + second), undefined);
    assert.deepEqual(read(), closed, `cutoffs ${first} then ${second}`);
  }
});

test("publication resolve handles a legacy cycle whose earlier reminders have no notification rows", async () => {
  const db = new SqliteD1();
  const store = new D1StatsStore(db);
  await store.recordUpdateReminder(visitorId, "milthm", now);
  db.sqlite.exec("DELETE FROM update_reminder_notifications; UPDATE update_reminder_cycles SET effective_reminder_count = 5");
  await store.recordUpdateReminder(crypto.randomUUID(), "milthm", now + 10);
  assert.ok(await store.resolveUpdateReminder("milthm", now + 20, now + 5));
  assert.deepEqual(db.sqlite.prepare("SELECT cycle_number AS cycle, effective_reminder_count AS count, last_reminded_at AS last FROM update_reminder_cycles ORDER BY id").all().map(row => ({ ...row })),
    [{ cycle: 1, count: 5, last: now + 5 }, { cycle: 2, count: 1, last: now + 10 }]);
  assert.equal(db.sqlite.prepare("SELECT reminder_count AS n FROM update_reminder_notifications").get()!.n, 1);
});

test('resource reports validate only public resources, bounded manual text and detectable failures', () => {
  const db = new SqliteD1();
  assert.match(db.plan("SELECT * FROM resource_reports WHERE delivery = 'pending' AND due_at <= ? AND (kind GLOB 'manual:*' OR count >= 3) ORDER BY due_at LIMIT 10", 1), /resource_reports_due/u);
  const resourceId = [...PUBLIC_RESOURCE_IDS][0]!;
  assert.equal(validateResourceReport({ resourceId, kind: 'http_403' }, false), true);
  for (const kind of ['http_200', 'http_600', 'abort', 'save', 'network-url']) assert.equal(validateResourceReport({ resourceId, kind }, false), false);
  assert.equal(validateResourceReport({ resourceId: 'unknown', kind: 'network' }, false), false);
  assert.equal(validateResourceReport({ resourceId, kind: 'other', name: '曲绘', description: '资源显示有问题', turnstileToken: 'token' }, true), true);
  assert.equal(validateResourceReport({ resourceId, kind: 'other', name: '曲绘', description: 'x'.repeat(2001), turnstileToken: 'token' }, true), false);
});

test('automatic reports dedupe networks, wait for the hour and threshold, send once and expire', async () => {
  const db = new SqliteD1(), resourceId = [...PUBLIC_RESOURCE_IDS][0]!;
  const env = { DB: db, RESOURCE_REPORTS_ENABLED: 'true', RESEND_API_KEY: 'test', RESOURCE_REPORT_EMAIL_TO: 'test@example.com' };
  const now = 3_600_000 * 100;
  const report = { resourceId, kind: 'http_403' };
  assert.equal((await acceptResourceReport(report, false, env, 'a', now)).status, 202);
  assert.equal((await acceptResourceReport(report, false, env, 'a', now + 1)).body.status, 'duplicate');
  const sent: Record<string, unknown>[] = [];
  const send = async (_input: RequestInfo | URL, init?: RequestInit) => { sent.push(JSON.parse(init!.body as string)); return Response.json({ id: 'mail' }); };
  await processResourceReports(env, now + 3_600_000, send);
  assert.equal(sent.length, 0);
  await acceptResourceReport(report, false, env, 'b', now + 2);
  await acceptResourceReport(report, false, env, 'c', now + 3);
  await processResourceReports(env, now + 10, send);
  assert.equal(sent.length, 0);
  await processResourceReports(env, now + 3_600_000, send);
  await processResourceReports(env, now + 3_600_001, send);
  assert.equal(sent.length, 1);
  assert.match(sent[0]!.text as string, /报告数量：3/u);
  assert.match(sent[0]!.text as string, new RegExp(`/r/${resourceId}/`));
  assert.equal(db.sqlite.prepare("SELECT attempts FROM update_reminder_email_daily WHERE send_date = '1970-01-05'").get()!.attempts, 1);
  await processResourceReports(env, now + 8 * 24 * 3_600_000, send);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM resource_reports').get()!.n, 0);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM resource_report_dedupe').get()!.n, 0);
});

test('manual report requires independent Turnstile action and hostname even when reminders disable it', async () => {
  const db = new SqliteD1(), resourceId = [...PUBLIC_RESOURCE_IDS][0]!;
  const env = { DB: db, RESOURCE_REPORTS_ENABLED: 'true', RESEND_API_KEY: 'test', RESOURCE_REPORT_EMAIL_TO: 'test@example.com',
    TURNSTILE_REQUIRED: 'false', TURNSTILE_SECRET_KEY: 'test', TURNSTILE_EXPECTED_HOSTNAME: 'rhythmarchive.github.io' };
  const report = { resourceId, kind: 'other', name: '资源名称', description: '请检查这张图片', turnstileToken: 'token' };
  const verify = (action: string, hostname = 'rhythmarchive.github.io') => async () => Response.json({ success: true, action, hostname });
  assert.equal((await acceptResourceReport(report, true, env, 'a', 1, verify('update-reminder'))).status, 403);
  assert.equal((await acceptResourceReport(report, true, env, 'a', 1, verify('resource-feedback', 'evil.test'))).status, 403);
  assert.equal((await acceptResourceReport(report, true, env, 'a', 1, verify('resource-feedback'))).status, 202);
  assert.equal((await acceptResourceReport(report, true, env, 'a', 2, verify('resource-feedback'))).body.status, 'duplicate');
  await processResourceReports(env, 3, async () => Response.json({ id: 'mail' }));
  assert.equal(db.sqlite.prepare('SELECT delivery FROM resource_reports').get()!.delivery, 'sent');
});

test('failed report insert rolls back its dedupe claim', async () => {
  const db = new SqliteD1(), resourceId = [...PUBLIC_RESOURCE_IDS][0]!;
  db.sqlite.exec("CREATE TRIGGER fail_report BEFORE INSERT ON resource_reports BEGIN SELECT RAISE(ABORT, 'test failure'); END");
  const env = { DB: db, RESOURCE_REPORTS_ENABLED: 'true', RESEND_API_KEY: 'test', RESOURCE_REPORT_EMAIL_TO: 'test@example.com' };
  await assert.rejects(acceptResourceReport({ resourceId, kind: 'network' }, false, env, 'a', 1));
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM resource_report_dedupe').get()!.n, 0);
});

test('report emails obey the shared daily cap and never replay uncertain delivery', async () => {
  const db = new SqliteD1();
  const env = { DB: db, RESOURCE_REPORTS_ENABLED: 'true', RESEND_API_KEY: 'test', RESOURCE_REPORT_EMAIL_TO: 'test@example.com' };
  db.sqlite.exec("INSERT INTO resource_reports (id, resource_id, kind, count, created_at, due_at, expires_at) VALUES ('a', 'id', 'network', 3, 1, 1, 999999), ('b', 'id', 'http_403', 3, 2, 2, 999999)");
  db.sqlite.prepare('INSERT INTO update_reminder_email_daily VALUES (?, ?)').run('1970-01-01', 79);
  let calls = 0;
  const fail = async () => { calls++; throw new TypeError('network'); };
  await processResourceReports(env, 3, fail);
  await processResourceReports(env, 4, fail);
  assert.equal(calls, 1);
  assert.equal(db.sqlite.prepare("SELECT attempts FROM update_reminder_email_daily WHERE send_date = '1970-01-01'").get()!.attempts, 80);
  assert.deepEqual(db.sqlite.prepare('SELECT delivery FROM resource_reports ORDER BY id').all().map(r => r.delivery), ['uncertain', 'daily_limit_reached']);
});

test('report routes require allowed Origin and retain native plus D1 IP limits', async () => {
  const db = new SqliteD1(), resourceId = [...PUBLIC_RESOURCE_IDS][0]!;
  const env = { DB: db, RESOURCE_REPORTS_ENABLED: 'true', RESEND_API_KEY: 'test', RESOURCE_REPORT_EMAIL_TO: 'test@example.com', RATE_LIMITER: { limit: async () => ({ success: true }) } };
  const request = (origin?: string) => new Request('https://api.test/v1/download-failures', { method: 'POST', headers: {
    'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify({ resourceId, kind: 'network' }) });
  assert.equal((await handleRequest(request('https://evil.test'), env)).status, 403);
  assert.equal((await handleRequest(request(), env)).status, 403);
  for (let i = 0; i < 19; i++) assert.ok((await handleRequest(request('https://rhythmarchive.github.io'), env)).ok);
  assert.equal((await handleRequest(request('https://rhythmarchive.github.io'), env)).status, 429);
});

test("migration preserves legacy history without replaying sent cycles", () => {
  const db = new SqliteD1("0005");
  db.sqlite.exec(`INSERT INTO update_reminder_cycles
    (game, cycle_number, first_reminded_at, last_reminded_at, effective_reminder_count, notification_status, notification_attempts)
    VALUES ('arcaea', 1, 1, 2, 22, 'sent', 1), ('phigros', 1, 1, 2, 3, 'failed', 2)`);
  db.sqlite.exec(readFileSync(new URL("../migrations/0006_update_reminder_emails.sql", import.meta.url), "utf8"));
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM update_reminder_cycles").get()!.n, 2);
  assert.deepEqual({ ...db.sqlite.prepare("SELECT id, reminder_count, notification_status, notification_attempts FROM update_reminder_notifications").get()! },
    { id: "legacy-2", reminder_count: 3, notification_status: "failed", notification_attempts: 2 });
});

test('reported sources use the existing dedupe claim and distinguish manual starts',async()=>{
  const db=new SqliteD1(), store=new D1StatsStore(db);
  const event={type:'resource_download',visitorId,resourceId,source:'ros',bytes:512,manual:true} as const;
  await store.recordEvent(event,now,date);await store.recordEvent({...event,source:'r2',manual:false},now+1000,date);
  const row=db.sqlite.prepare('SELECT * FROM download_source_daily').get();assert.equal(row?.events,1);assert.equal(row?.manual,1);assert.equal(row?.logical_bytes,512);assert.equal(row?.source,'ros');
});

test('an edge network gets a shared resource window without collapsing distinct visits into one', async () => {
  const db = new SqliteD1();
  const post = (at: number) => {
    const request = req('/v1/events', { type: 'resource_detail', visitorId: crypto.randomUUID(), resourceId });
    request.headers.set('CF-Connecting-IP', '192.0.2.1');
    return api(db, request, at);
  };
  for (let i = 0; i < 60; i++) assert.equal((await post(now + i * 1001)).status, 200);
  assert.equal((await post(now + 70_000)).status, 429);
  assert.equal((await post(now + 1_800_000)).status, 200);
});
