import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  STATS_BATCH_SIZE,
  STATS_VISITOR_STORAGE_KEY,
  chunkResourceIds,
  createStatsClient,
  formatStatsCount,
  isValidResourceId,
  isValidVisitorId,
  normalizeStatsApiUrl,
  renderSiteStats,
} from "../src/lib/stats-client.js";

const visitorId = "11111111-1111-4111-8111-111111111111";
const resourceId = "aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaaa";
const secondResourceId = "bbbbbbbb-bbbb-7bbb-8bbb-bbbbbbbbbbbb";
const siteRoot = path.resolve(process.cwd(), "apps", "site");

test("APK clicks post a single keepalive event without a resource ID or extra reads", async () => {
  const requests: { url: string; init?: RequestInit }[] = [];
  const client = createStatsClient({ apiUrl: "https://api.example.com", storage: new MemoryStorage(), visitorIdFactory: () => visitorId,
    fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
      requests.push({url:String(url), ...(init ? { init } : {})});
      return Response.json({ok:true});
    }) as typeof fetch,
  });
  await client.trackApkDownload();
  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(requests[0]!.init!.body as string), {type:"apk_download",visitorId});
  assert.equal(requests[0]!.init!.keepalive, true);
});

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

test("stats API config and batch helpers stay bounded", () => {
  assert.equal(normalizeStatsApiUrl(undefined), undefined);
  assert.equal(normalizeStatsApiUrl(""), undefined);
  assert.equal(normalizeStatsApiUrl("https://stats.example.test///"), "https://stats.example.test");
  assert.equal(normalizeStatsApiUrl("javascript:alert(1)"), undefined);
  assert.equal(formatStatsCount(3626), "3,626");
  assert.equal(isValidResourceId(resourceId), true);
  assert.equal(isValidResourceId("not-a-resource"), false);
  const ids = Array.from({ length: STATS_BATCH_SIZE }, (_, index) => String(index).padStart(8, "0") + "-1111-7111-8111-111111111111");
  assert.deepEqual(chunkResourceIds([resourceId, resourceId, ...ids]), [[resourceId, ...ids.slice(0, STATS_BATCH_SIZE - 1)], [ids.at(-1)]]);
});

test("browser default crypto.randomUUID creates a UUIDv4 visitor and tracks a site visit", async () => {
  const storage = new MemoryStorage();
  const eventCalls: Record<string, string>[] = [];
  const client = createStatsClient({
    apiUrl: "https://stats.example.test",
    storage,
    fetchImpl: async (_input, init) => {
      eventCalls.push(JSON.parse(String(init?.body)) as Record<string, string>);
      return new Response(JSON.stringify({ ok: true, site: { totalVisits: 1, todayVisits: 1 } }), { status: 200 });
    },
  });

  assert.equal(typeof globalThis.crypto?.randomUUID, "function");
  assert.deepEqual(await client.trackSiteVisit(), { totalVisits: 1, todayVisits: 1 });
  const generated = storage.getItem(STATS_VISITOR_STORAGE_KEY)?.split("|")[1];
  assert.ok(generated);
  assert.equal(isValidVisitorId(generated), true);
  assert.equal(generated[14], "4");
  assert.ok("89ab".includes(generated[19]!));
  assert.deepEqual(eventCalls, [{ type: "site_visit", visitorId: generated }]);
});

test("existing achievement and reminder identity is preserved across upgrades", () => {
  const storage = new MemoryStorage();
  storage.setItem("rhythm-archive-anonymous-visitor-id", visitorId);
  let factoryCalls = 0;
  const client = createStatsClient({
    storage,
    visitorIdFactory: () => {
      factoryCalls += 1;
      return "not-a-uuid";
    },
  });

  assert.equal(client.getVisitorId(), visitorId);
  assert.equal(factoryCalls, 0);
});

test("homepage resource totals share the visit response or one cached follow-up read", async (t) => {
  let now = 1000;
  t.mock.method(Date, 'now', () => now);
  const calls: Array<{ url: string; body?: Record<string, unknown> }> = [];
  const client = createStatsClient({ apiUrl: "https://stats.example.test", storage: new MemoryStorage(), visitorIdFactory: () => visitorId,
    fetchImpl: async (input, init) => {
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
      calls.push({ url: String(input), ...(body ? { body } : {}) });
      const value = { totalVisits: 3, todayVisits: 1, ...(body?.includeDownloads || String(input).includes('downloads=1') ? { totalDownloads: 27, totalViews: 61 } : {}) };
      return Response.json(body ? { site: value } : value);
    },
  });
  await client.trackSiteVisit();
  assert.equal(calls[0]?.body?.includeDownloads, undefined);
  const [one, two] = await Promise.all([client.getSiteStats(true), client.getSiteStats(true)]);
  assert.equal(one?.totalDownloads, 27);
  assert.equal(one?.totalViews, 61);
  assert.deepEqual(one, two);
  await client.getSiteStats(true);
  assert.equal(calls.length, 2);
  await client.trackSiteVisit(true);
  assert.equal(calls.at(-1)?.body?.includeDownloads, true);
  const before = calls.length;
  assert.equal((await client.getSiteStats(true))?.totalDownloads, 27);
  assert.equal(calls.length, before);
  now += 60_001;
  await client.getSiteStats(true);
  assert.equal(calls.length, before + 1);
  assert.ok(calls.at(-1)?.url.endsWith('/v1/site/stats?downloads=1'));
});

test("resource total rendering distinguishes a known zero from a missing or failed aggregate", () => {
  const node = () => ({ textContent: '', hidden: false, dataset: {} as Record<string, string>, removeAttribute() {}, setAttribute() {} });
  const container = node(), total = node(), today = node(), downloads = node(), views = node();
  const nodes = new Map([['[data-site-stats]', container], ['[data-site-total-visits]', total], ['[data-site-today-visits]', today], ['[data-site-total-downloads]', downloads], ['[data-site-total-views]', views]]);
  const scope = { querySelector: (selector: string) => nodes.get(selector) } as unknown as ParentNode;
  renderSiteStats({ totalVisits: 5, todayVisits: 1, totalDownloads: 0, totalViews: 0 }, scope);
  assert.equal(downloads.textContent, '0');
  assert.equal(views.textContent, '0');
  renderSiteStats({ totalVisits: 5, todayVisits: 1 }, scope);
  assert.equal(downloads.textContent, '—');
  assert.equal(views.textContent, '—');
  assert.equal(total.textContent, '5');
  renderSiteStats(undefined, scope);
  assert.equal(downloads.textContent, '—');
  assert.equal(views.textContent, '—');
  assert.equal(total.textContent, '—');
});
test("configured client persists one daily visitor ID and reads resource stats in shared batches", async () => {
  const storage = new MemoryStorage();
  const batchCalls: string[][] = [];
  const eventCalls: Record<string, string>[] = [];
  const client = createStatsClient({
    apiUrl: "https://stats.example.test///",
    storage,
    visitorIdFactory: () => visitorId,
    fetchImpl: async (input, init) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      if (url.endsWith("/v1/resources/stats")) {
        const ids = body.resourceIds as string[];
        batchCalls.push(ids);
        return new Response(JSON.stringify({ stats: Object.fromEntries(ids.map((id) => [id, { views: id === resourceId ? 12 : 0, downloads: 3 }])) }), { status: 200 });
      }
      eventCalls.push(body as Record<string, string>);
      return new Response(JSON.stringify({ ok: true, site: { totalVisits: 18524, todayVisits: 23 }, resource: { views: 12, downloads: 4 } }), { status: 200 });
    },
  });

  assert.equal(client.enabled, true);
  assert.deepEqual(await client.trackSiteVisit(), { totalVisits: 18524, todayVisits: 23 });
  assert.equal(storage.getItem(STATS_VISITOR_STORAGE_KEY)?.split("|")[1], visitorId);
  assert.deepEqual(await client.getResourceStats([resourceId, secondResourceId, resourceId]), new Map([
    [resourceId, { views: 12, downloads: 3 }],
    [secondResourceId, { views: 0, downloads: 3 }],
  ]));
  assert.deepEqual(await client.getResourceStats([resourceId, secondResourceId]), new Map([
    [resourceId, { views: 12, downloads: 3 }],
    [secondResourceId, { views: 0, downloads: 3 }],
  ]));
  assert.equal(batchCalls.length, 1);
  assert.deepEqual(await client.trackResourceDetail(resourceId), { state: "ready", stats: { views: 12, downloads: 4 } });
  assert.deepEqual(await client.trackResourceDownload(secondResourceId), { views: 12, downloads: 4 });
  assert.deepEqual(eventCalls, [
    { type: "site_visit", visitorId },
    { type: "resource_detail", resourceId, visitorId },
    { type: "resource_download", resourceId: secondResourceId, visitorId },
  ]);
});

test("visitor IDs accept UUIDv4 while resource IDs still require UUIDv7", async () => {
  assert.equal(isValidVisitorId(visitorId), true);
  assert.equal(isValidVisitorId("not-a-uuid"), false);
  assert.equal(isValidResourceId("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"), false);

  const storage = new MemoryStorage();
  storage.setItem(STATS_VISITOR_STORAGE_KEY, "not-a-uuid");
  let fetchCalls = 0;
  const client = createStatsClient({
    apiUrl: "https://stats.example.test",
    storage,
    visitorIdFactory: () => "still-not-a-uuid",
    fetchImpl: async () => {
      fetchCalls += 1;
      return new Response("", { status: 500 });
    },
  });

  assert.equal(await client.trackSiteVisit(), undefined);
  assert.deepEqual(await client.trackResourceDetail(resourceId), { state: "missing" });
  assert.equal(fetchCalls, 0);
});
test("configured client reads and caches bounded resource rankings", async () => {
  const calls: string[] = [];
  const client = createStatsClient({
    apiUrl: "https://stats.example.test",
    storage: new MemoryStorage(),
    visitorIdFactory: () => visitorId,
    fetchImpl: async (input, init) => {
      calls.push(String(input) + " " + String(init?.method));
      return new Response(JSON.stringify({
        period: "7d",
        date: "2026-09-06",
        startDate: "2026-08-31",
        entries: [
          { resourceId, views: 12, downloads: 3 },
          { resourceId: secondResourceId, views: 4, downloads: 1 },
        ],
      }), { status: 200 });
    },
  });

  assert.deepEqual(await client.getResourceRanking("7d", 6), {
    period: "7d",
    date: "2026-09-06",
    startDate: "2026-08-31",
    entries: [
      { resourceId, views: 12, downloads: 3 },
      { resourceId: secondResourceId, views: 4, downloads: 1 },
    ],
  });
  assert.deepEqual(await client.getResourceRanking("7d", 6), {
    period: "7d",
    date: "2026-09-06",
    startDate: "2026-08-31",
    entries: [
      { resourceId, views: 12, downloads: 3 },
      { resourceId: secondResourceId, views: 4, downloads: 1 },
    ],
  });
  assert.deepEqual(calls, ["https://stats.example.test/v1/resources/ranking?period=7d&limit=6 GET"]);
});
test("missing or unavailable stats API never blocks site behavior", async () => {
  let fetchCalls = 0;
  const disabled = createStatsClient({ storage: new MemoryStorage(), fetchImpl: async () => { fetchCalls += 1; return new Response("", { status: 500 }); } });
  assert.equal(disabled.enabled, false);
  assert.equal(await disabled.trackSiteVisit(), undefined);
  assert.deepEqual(await disabled.trackResourceDetail(resourceId), { state: "missing" });
  assert.equal((await disabled.getResourceStats([resourceId])).size, 0);

  const unavailable = createStatsClient({
    apiUrl: "https://stats.example.test",
    storage: new MemoryStorage(),
    visitorIdFactory: () => visitorId,
    fetchImpl: async () => { throw new Error("network down"); },
  });
  assert.equal(await unavailable.trackSiteVisit(), undefined);
  assert.equal((await unavailable.getResourceStats([resourceId])).size, 0);
  assert.equal(fetchCalls, 0);
});

test("site wiring exposes runtime totals and only marks real resource actions", () => {
  const page = fs.readFileSync(path.join(siteRoot, "src", "pages", "index.astro"), "utf8");
  const detail = fs.readFileSync(path.join(siteRoot, "src", "pages", "r", "[id]", "index.astro"), "utf8");
  const detailScript = fs.readFileSync(path.join(siteRoot, "src", "scripts", "detail.ts"), "utf8");
  const gallery = fs.readFileSync(path.join(siteRoot, "src", "scripts", "gallery.ts"), "utf8");
  const browse = fs.readFileSync(path.join(siteRoot, "src", "scripts", "browse-gallery.ts"), "utf8");
  const download = fs.readFileSync(path.join(siteRoot, "src", "scripts", "download.ts"), "utf8");
  const stats = fs.readFileSync(path.join(siteRoot, "src", "scripts", "stats.ts"), "utf8");
  assert.match(page, /data-site-stats/u);
  assert.match(page, /data-site-total-visits/u);
  assert.match(page, /data-site-today-visits/u);
  assert.match(page, /data-site-total-downloads/u);
  assert.match(detail, /data-resource-id=\{resource\.resourceId\}/u);
  assert.match(detailScript, /trackResourceDetail/u);
  assert.match(gallery, /updateResourceStatsInDom\(grid!/u);
  assert.match(browse, /updateResourceStatsInDom\(grid!/u);
  assert.match(download, /trackResourceDownload/u);
  assert.doesNotMatch(stats, /trackResourceDownload/u);
  assert.doesNotMatch(gallery, /IntersectionObserver/u);
  assert.doesNotMatch(browse, /IntersectionObserver/u);
});


test('routine telemetry rotates at Beijing midnight without changing achievement identity', async t => {
  const storage = new MemoryStorage();
  const stable = 'rhythm-archive-anonymous-visitor-id';
  let now = Date.parse('2026-12-31T15:59:59Z');
  t.mock.method(Date, 'now', () => now);
  const events: string[] = [];
  const client = createStatsClient({ storage, apiUrl: 'https://api.example.test',
    fetchImpl: async (_input, init) => {
      events.push(JSON.parse(String(init?.body)).visitorId);
      return Response.json({ ok: true });
    },
  });
  await client.trackSiteVisit();
  assert.equal(storage.getItem(stable), null);
  storage.setItem(stable, visitorId);
  await client.trackResourceDetail(resourceId);
  assert.equal(events[0], events[1]);
  now += 1000;
  await client.trackApkDownload();
  await client.trackResourceDownload(resourceId);
  assert.notEqual(events[1], events[2]);
  assert.equal(events[2], events[3]);
  assert.equal(client.getVisitorId(), visitorId);
  assert.ok(events.every(id => id !== visitorId && isValidVisitorId(id)));
});
