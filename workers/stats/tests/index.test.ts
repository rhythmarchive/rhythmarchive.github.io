import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.js";
import { PUBLIC_RESOURCE_REGISTRY_SHA256 } from "../src/public-resource-registry.js";
import {
  DOWNLOAD_DEDUPE_WINDOW_MS,
  MAX_RESOURCE_IDS,
  MAX_EVENT_BODY_BYTES,
  MAX_RANKING_LIMIT,
  SITE_SESSION_WINDOW_MS,
  UPDATE_REMINDER_DEDUPE_WINDOW_MS,
  UPDATE_REMINDER_NOTIFICATION_MAX_ATTEMPTS,
  UPDATE_REMINDER_NOTIFICATION_LEASE_MS,
  type Env,
  type PublicGameSlug,
  type ResourceRankingEntry,
  type ResourceRankingPeriod,
  type ResourceStats,
  type SiteStats,
  type StatsEvent,
  type StatsStore,
  type UpdateReminderNotificationClaim,
  type UpdateReminderResult,
  type UpdateReminderSummary,
  handleRequest,
  processPendingUpdateReminderNotifications,
  resourceRankingDateRange,
  validateResourceRankingQuery,
  isValidResourceId,
  isValidVisitorId,
} from "../src/core.js";

import { PUBLIC_RESOURCE_IDS } from "../src/public-resource-registry.js";

const visitorId = "11111111-1111-4111-8111-111111111111";
const otherVisitorId = "22222222-2222-4222-8222-222222222222";
const publicResourceIds = [...PUBLIC_RESOURCE_IDS];
const resourceId = publicResourceIds[0]!;
const secondResourceId = publicResourceIds[1]!;
const baseTime = Date.UTC(2026, 8, 6, 12, 0, 0);
const testEmailConfig = { RESEND_API_KEY: "configured", UPDATE_REMINDER_EMAIL_TO: "recipient" };

class MemoryStatsStore implements StatsStore {
  private totalVisits = 0;
  private readonly dailyVisits = new Map<string, number>();
  private readonly resources = new Map<string, ResourceStats>();
  private readonly dailyResources = new Map<string, Map<string, ResourceStats>>();
  private readonly dedupe = new Map<string, number>();
  private readonly updateReminders = new Map<string, { firstReminderAt: number; lastReminderAt: number }>();
  private readonly updateReminderGames = new Map<PublicGameSlug, UpdateReminderSummary>();
  private readonly requestRates = new Map<string, { windowStartedAt: number; requestCount: number }>();
  private nextCycleId = 1;
  private readonly notifications = new Map<string, { claim: UpdateReminderNotificationClaim; status: string; next: number | null; error: string | null }>();
  private readonly emailDaily = new Map<string, number>();

  async consumeRequestRateLimit(rateKey: string, scope: string, nowMs: number, windowMs: number, maxRequests: number): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
    const key = scope + ":" + rateKey;
    const current = this.requestRates.get(key);
    const rate = !current || current.windowStartedAt + windowMs <= nowMs ? { windowStartedAt: nowMs, requestCount: 0 } : current;
    rate.requestCount += 1;
    this.requestRates.set(key, rate);
    if (rate.requestCount <= maxRequests) return { allowed: true, retryAfterSeconds: 0 };
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((rate.windowStartedAt + windowMs - nowMs) / 1000)) };
  }

  async recordEvent(event: StatsEvent, nowMs: number, date: string) {
    this.purge(nowMs);
    if (event.type === "site_visit") {
      const counted = this.claim(event.visitorId, "site", "", nowMs + SITE_SESSION_WINDOW_MS);
      if (counted) {
        this.totalVisits += 1;
        this.dailyVisits.set(date, (this.dailyVisits.get(date) ?? 0) + 1);
      }
      return {
        siteVisitCounted: counted,
        viewCounted: false,
        downloadCounted: false,
        site: await this.getSiteStats(date),
      };
    }

    const viewCounted = this.claim(event.visitorId, "view", event.resourceId, nowMs + SITE_SESSION_WINDOW_MS);
    if (viewCounted) this.increment(event.resourceId, "views", date);
    let downloadCounted = false;
    if (event.type === "resource_download") {
      downloadCounted = this.claim(event.visitorId, "download", event.resourceId, nowMs + DOWNLOAD_DEDUPE_WINDOW_MS);
      if (downloadCounted) this.increment(event.resourceId, "downloads", date);
    }
    const resource = (await this.getResourceStats([event.resourceId])).get(event.resourceId) ?? { views: 0, downloads: 0 };
    return {
      siteVisitCounted: false,
      viewCounted,
      downloadCounted,
      resource,
    };
  }

  async getSiteStats(date: string): Promise<SiteStats> {
    return { totalVisits: this.totalVisits, todayVisits: this.dailyVisits.get(date) ?? 0, date };
  }

  async getResourceTotals() {
    return [...this.resources.values()].reduce((totals, stats) => ({
      totalViews: totals.totalViews + stats.views,
      totalDownloads: totals.totalDownloads + stats.downloads,
    }), { totalViews: 0, totalDownloads: 0 });
  }

  async getResourceStats(ids: readonly string[]): Promise<Map<string, ResourceStats>> {
    return new Map(ids.map((id) => [id, this.resources.get(id) ?? { views: 0, downloads: 0 }]));
  }

  async getResourceRanking(period: ResourceRankingPeriod, date: string, limit: number): Promise<ResourceRankingEntry[]> {
    const totals = new Map<string, ResourceStats>();
    if (period === "all") {
      for (const [id, stats] of this.resources) totals.set(id, { ...stats });
    } else {
      const range = resourceRankingDateRange(date);
      for (const [day, dayResources] of this.dailyResources) {
        if (day < range.startDate || day > range.endDate) continue;
        for (const [id, stats] of dayResources) {
          const current = totals.get(id) ?? { views: 0, downloads: 0 };
          current.views += stats.views;
          current.downloads += stats.downloads;
          totals.set(id, current);
        }
      }
    }
    return [...totals.entries()]
      .filter(([, stats]) => stats.views > 0 || stats.downloads > 0)
      .map(([resourceId, stats]) => ({ resourceId, ...stats }))
      .sort((left, right) => right.views - left.views || right.downloads - left.downloads || left.resourceId.localeCompare(right.resourceId, "en"))
      .slice(0, limit);
  }

  async recordUpdateReminder(visitorId: string, game: PublicGameSlug, nowMs: number, note = ""): Promise<UpdateReminderResult> {
    const summary = this.updateReminderGames.get(game) ?? {
      game,
      pending: false,
      cycleId: null,
      cycleNumber: 0,
      firstReminderAt: null,
      lastReminderAt: null,
      effectiveReminderCount: 0,
      cycleEffectiveReminderCount: 0,
      lastNotifiedAt: null,
      notificationStatus: "none",
      notificationAttempts: 0,
      nextNotificationAt: null,
      lastNotificationError: null,
      resolvedAt: null,
    };
    if (!summary.pending) {
      summary.pending = true;
      summary.cycleId = this.nextCycleId++;
      summary.cycleNumber += 1;
      summary.cycleEffectiveReminderCount = 0;
      summary.firstReminderAt = null;
      summary.lastReminderAt = null;
      summary.notificationStatus = "pending";
      summary.notificationAttempts = 0;
      summary.nextNotificationAt = null;
      summary.lastNotificationError = null;
      summary.resolvedAt = null;
    }
    this.updateReminderGames.set(game, summary);

    const key = String(summary.cycleId) + ":" + visitorId + ":" + game;
    const existing = this.updateReminders.get(key);
    if (existing && existing.lastReminderAt + UPDATE_REMINDER_DEDUPE_WINDOW_MS > nowMs) {
      return {
        status: "duplicate",
        nextAllowedAt: existing.lastReminderAt + UPDATE_REMINDER_DEDUPE_WINDOW_MS,
        summary: { ...summary },
      };
    }

    const firstReminderAt = existing?.firstReminderAt ?? nowMs;
    this.updateReminders.set(key, { firstReminderAt, lastReminderAt: nowMs });
    summary.pending = true;
    summary.firstReminderAt ??= nowMs;
    summary.lastReminderAt = nowMs;
    summary.effectiveReminderCount += 1;
    summary.cycleEffectiveReminderCount += 1;
    summary.notificationStatus = "pending";
    summary.notificationAttempts = 0;
    summary.nextNotificationAt = null;
    summary.lastNotificationError = null;
    const notificationId = crypto.randomUUID();
    this.notifications.set(notificationId, { claim: { notificationId, reminderCount: summary.cycleEffectiveReminderCount,
      ...(note ? { note } : {}),
      remindedAt: nowMs, cycleId: summary.cycleId!, game, cycleNumber: summary.cycleNumber, attempt: 0, summary: { ...summary } },
      status: "pending", next: null, error: null });
    return {
      status: "accepted",
      firstReminder: summary.cycleEffectiveReminderCount === 1,
      summary: { ...summary },
    };
  }

  async listPendingUpdateReminders(): Promise<UpdateReminderSummary[]> {
    return [...this.updateReminderGames.values()].filter((summary) => summary.pending).map((summary) => ({ ...summary }));
  }

  async resolveUpdateReminder(game: PublicGameSlug, nowMs: number, createdBeforeMs = nowMs): Promise<UpdateReminderSummary | undefined> {
    const summary = this.updateReminderGames.get(game);
    if (!summary || !summary.pending || (summary.firstReminderAt ?? nowMs) > createdBeforeMs) return undefined;
    summary.pending = false;
    summary.resolvedAt = nowMs;
    return { ...summary };
  }

  async retryUpdateReminderNotification(game: PublicGameSlug, nowMs: number): Promise<UpdateReminderSummary | undefined> {
    const summary = this.updateReminderGames.get(game);
    if (!summary || !summary.pending) return undefined;
    if (summary.notificationStatus === "sent") return { ...summary };
    summary.notificationStatus = "pending";
    summary.notificationAttempts = 0;
    summary.nextNotificationAt = nowMs;
    summary.lastNotificationError = null;
    return { ...summary };
  }

  async claimDueUpdateReminderNotifications(nowMs: number): Promise<UpdateReminderNotificationClaim[]> {
    const claims: UpdateReminderNotificationClaim[] = [];
    for (const row of this.notifications.values()) {
      const summary = this.updateReminderGames.get(row.claim.game)!;
      if (!summary.pending || summary.cycleId !== row.claim.cycleId || row.status === "sent" || row.claim.attempt >= UPDATE_REMINDER_NOTIFICATION_MAX_ATTEMPTS) continue;
      if (!(row.next === null ? row.status === "pending" : row.next <= nowMs)) continue;
      row.status = "pending";
      row.claim.attempt += 1;
      row.next = nowMs + UPDATE_REMINDER_NOTIFICATION_LEASE_MS;
      if (summary.cycleEffectiveReminderCount === row.claim.reminderCount) {
        summary.notificationStatus = "pending";
        summary.notificationAttempts = row.claim.attempt;
        summary.nextNotificationAt = row.next;
      }
      claims.push({ ...row.claim });
    }
    return claims;
  }
  async consumeUpdateReminderEmailBudget(nowMs: number): Promise<boolean> {
    const day = new Date(nowMs).toISOString().slice(0, 10);
    const count = this.emailDaily.get(day) ?? 0;
    if (count >= 80) return false;
    this.emailDaily.set(day, count + 1);
    return true;
  }
  async markUpdateReminderNotificationSent(claim: UpdateReminderNotificationClaim, nowMs: number): Promise<void> {
    const row = this.notifications.get(claim.notificationId)!;
    row.status = "sent"; row.next = null; row.error = null;
    const summary = this.updateReminderGames.get(claim.game)!;
    summary.lastNotifiedAt = nowMs;
    if (summary.cycleId === claim.cycleId && summary.cycleEffectiveReminderCount === claim.reminderCount) {
      summary.notificationStatus = "sent";
      summary.nextNotificationAt = null;
      summary.lastNotificationError = null;
    }
  }
  async markUpdateReminderNotificationFailed(claim: UpdateReminderNotificationClaim, _nowMs: number, nextNotificationAt: number | null, errorCode: string): Promise<void> {
    const row = this.notifications.get(claim.notificationId)!;
    row.status = "failed"; row.next = nextNotificationAt; row.error = errorCode;
    const summary = this.updateReminderGames.get(claim.game)!;
    if (summary.cycleId === claim.cycleId && summary.cycleEffectiveReminderCount === claim.reminderCount) {
      summary.notificationStatus = "failed";
      summary.nextNotificationAt = nextNotificationAt;
      summary.lastNotificationError = errorCode;
    }
  }
  private claim(visitor: string, kind: string, id: string, expiresAt: number): boolean {
    const key = `${visitor}:${kind}:${id}`;
    if (this.dedupe.has(key)) return false;
    this.dedupe.set(key, expiresAt);
    return true;
  }

  private increment(id: string, field: keyof ResourceStats, date: string): void {
    const current = this.resources.get(id) ?? { views: 0, downloads: 0 };
    current[field] += 1;
    this.resources.set(id, current);
    const dayResources = this.dailyResources.get(date) ?? new Map<string, ResourceStats>();
    const dayStats = dayResources.get(id) ?? { views: 0, downloads: 0 };
    dayStats[field] += 1;
    dayResources.set(id, dayStats);
    this.dailyResources.set(date, dayResources);
  }

  private purge(nowMs: number): void {
    for (const [key, expiresAt] of this.dedupe) if (expiresAt <= nowMs) this.dedupe.delete(key);
  }
}

function makeEnv(store: StatsStore): Env & { store: StatsStore } {
  return {
    ALLOWED_ORIGINS: "https://rhythmarchive.github.io,http://localhost:4321", SITE_TIME_ZONE: "UTC", store,
    // Explicit opt-out for local store tests; production requires Turnstile.
    TURNSTILE_REQUIRED: "false",
    TURNSTILE_EXPECTED_HOSTNAME: "rhythmarchive.github.io",
    TURNSTILE_EXPECTED_ACTION: "update-reminder",
  };
}

function request(path: string, method: "GET" | "POST" | "OPTIONS", body?: unknown, origin = "https://rhythmarchive.github.io"): Request {
  return new Request(`https://stats.example.test${path}`, {
    method,
    headers: { Origin: origin, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function responseJson(response: Response): Promise<Record<string, any>> {
  return await response.json() as Record<string, any>;
}

async function postEvent(store: StatsStore, event: StatsEvent, nowMs: number): Promise<Record<string, any>> {
  return responseJson(await handleRequest(request("/v1/events", "POST", event), makeEnv(store), { store, now: () => nowMs }));
}

async function postReminder(store: StatsStore, body: unknown, nowMs: number, origin = "https://rhythmarchive.github.io"): Promise<{ response: Response; payload: Record<string, any> }> {
  const response = await handleRequest(request("/v1/update-reminders", "POST", body, origin), makeEnv(store), { store, now: () => nowMs });
  return { response, payload: await responseJson(response) };
}
test("site visits are deduplicated for 30 minutes and counted again after the window", async () => {
  const store = new MemoryStatsStore();
  const first = await postEvent(store, { type: "site_visit", visitorId }, baseTime);
  const repeated = await postEvent(store, { type: "site_visit", visitorId }, baseTime + SITE_SESSION_WINDOW_MS - 1);
  const nextSession = await postEvent(store, { type: "site_visit", visitorId }, baseTime + SITE_SESSION_WINDOW_MS);

  assert.equal(first.counted.siteVisit, true);
  assert.equal(first.site.totalVisits, 1);
  assert.equal(repeated.counted.siteVisit, false);
  assert.equal(repeated.site.totalVisits, 1);
  assert.equal(nextSession.counted.siteVisit, true);
  assert.equal(nextSession.site.totalVisits, 2);
});

test("detail and subsequent download share one resource view window", async () => {
  const store = new MemoryStatsStore();
  const detail = await postEvent(store, { type: "resource_detail", visitorId, resourceId }, baseTime);
  const download = await postEvent(store, { type: "resource_download", visitorId, resourceId }, baseTime + 1_000);
  const repeatedDownload = await postEvent(store, { type: "resource_download", visitorId, resourceId }, baseTime + 2_000);

  assert.deepEqual(detail.counted, { siteVisit: false, view: true, download: false });
  assert.deepEqual(download.counted, { siteVisit: false, view: false, download: true });
  assert.deepEqual(repeatedDownload.counted, { siteVisit: false, view: false, download: false });
  assert.deepEqual(download.resource, { resourceId, views: 1, downloads: 1 });
});

test("direct download counts one view and one download", async () => {
  const store = new MemoryStatsStore();
  const first = await postEvent(store, { type: "resource_download", visitorId, resourceId }, baseTime);
  const repeated = await postEvent(store, { type: "resource_download", visitorId, resourceId }, baseTime + DOWNLOAD_DEDUPE_WINDOW_MS - 1);
  const laterDownload = await postEvent(store, { type: "resource_download", visitorId, resourceId }, baseTime + DOWNLOAD_DEDUPE_WINDOW_MS);
  const newViewWindow = await postEvent(store, { type: "resource_detail", visitorId, resourceId }, baseTime + SITE_SESSION_WINDOW_MS);

  assert.deepEqual(first.counted, { siteVisit: false, view: true, download: true });
  assert.deepEqual(repeated.counted, { siteVisit: false, view: false, download: false });
  assert.deepEqual(laterDownload.counted, { siteVisit: false, view: false, download: true });
  assert.equal(newViewWindow.counted.view, true);
  assert.deepEqual(newViewWindow.resource, { resourceId, views: 2, downloads: 2 });
});

test("batch stats reads do not create views and return all requested IDs", async () => {
  const store = new MemoryStatsStore();
  await postEvent(store, { type: "resource_detail", visitorId, resourceId }, baseTime);
  const response = await handleRequest(request("/v1/resources/stats", "POST", { resourceIds: [resourceId, secondResourceId, resourceId] }), makeEnv(store), { store, now: () => baseTime + 1_000 });
  const payload = await responseJson(response);

  assert.equal(response.status, 200);
  assert.deepEqual(payload.stats, {
    [resourceId]: { views: 1, downloads: 0 },
    [secondResourceId]: { views: 0, downloads: 0 },
  });
  const afterRead = await postEvent(store, { type: "resource_detail", visitorId, resourceId }, baseTime + 2_000);
  assert.equal(afterRead.counted.view, false);
});

test("resource rankings use seven natural dates and cumulative resource totals", async () => {
  const store = new MemoryStatsStore();
  const oldDate = Date.UTC(2026, 7, 30, 12, 0, 0);
  await postEvent(store, { type: "resource_detail", visitorId, resourceId }, oldDate);
  await postEvent(store, { type: "resource_download", visitorId: otherVisitorId, resourceId: secondResourceId }, baseTime);

  const recent = await handleRequest(request("/v1/resources/ranking?period=7d&limit=10", "GET"), makeEnv(store), { store, now: () => baseTime });
  const recentPayload = await responseJson(recent);
  assert.equal(recent.status, 200);
  assert.deepEqual(recentPayload.entries, [{ resourceId: secondResourceId, views: 1, downloads: 1 }]);
  assert.equal(recentPayload.date, "2026-09-06");
  assert.equal(recentPayload.startDate, "2026-08-31");

  const cumulative = await handleRequest(request("/v1/resources/ranking?period=all&limit=10", "GET"), makeEnv(store), { store, now: () => baseTime });
  const cumulativePayload = await responseJson(cumulative);
  assert.deepEqual(cumulativePayload.entries, [
    { resourceId: secondResourceId, views: 1, downloads: 1 },
    { resourceId, views: 1, downloads: 0 },
  ]);
});

test("resource ranking breaks equal view counts with downloads and rejects unbounded queries", async () => {
  const store = new MemoryStatsStore();
  await postEvent(store, { type: "resource_detail", visitorId, resourceId }, baseTime);
  await postEvent(store, { type: "resource_detail", visitorId, resourceId: secondResourceId }, baseTime);
  await postEvent(store, { type: "resource_download", visitorId, resourceId: secondResourceId }, baseTime + 1_000);

  const ranked = await handleRequest(request("/v1/resources/ranking?period=7d&limit=2", "GET"), makeEnv(store), { store, now: () => baseTime + 1_000 });
  assert.deepEqual((await responseJson(ranked)).entries, [
    { resourceId: secondResourceId, views: 1, downloads: 1 },
    { resourceId, views: 1, downloads: 0 },
  ]);
  assert.deepEqual(resourceRankingDateRange("2026-03-01"), { startDate: "2026-02-23", endDate: "2026-03-01" });
  assert.deepEqual(validateResourceRankingQuery(new URLSearchParams()), { period: "7d", limit: 12 });
  assert.equal(validateResourceRankingQuery(new URLSearchParams("period=month")).error, "invalid_ranking_period");
  assert.equal(validateResourceRankingQuery(new URLSearchParams("limit=" + (MAX_RANKING_LIMIT + 1))).error, "invalid_ranking_limit");
});

test("invalid resource IDs and oversized batches are rejected", async () => {
  const store = new MemoryStatsStore();
  const invalidEvent = await handleRequest(request("/v1/events", "POST", { type: "resource_detail", visitorId, resourceId: "not-a-resource" }), makeEnv(store), { store, now: () => baseTime });
  const randomResourceEvent = await handleRequest(request("/v1/events", "POST", { type: "resource_detail", visitorId, resourceId: "ffffffff-ffff-7fff-8fff-ffffffffffff" }), makeEnv(store), { store, now: () => baseTime });
  const invalidBatch = await handleRequest(request("/v1/resources/stats", "POST", { resourceIds: ["not-a-resource"] }), makeEnv(store), { store, now: () => baseTime });
  const tooLarge = await handleRequest(request("/v1/resources/stats", "POST", { resourceIds: Array.from({ length: MAX_RESOURCE_IDS + 1 }, (_, index) => `${String(index).padStart(8, "0")}-1111-7111-8111-111111111111`) }), makeEnv(store), { store, now: () => baseTime });

  assert.equal(invalidEvent.status, 400);
  assert.equal((await responseJson(invalidEvent)).error, "invalid_resource_id");
  assert.equal(randomResourceEvent.status, 400);
  assert.equal((await responseJson(randomResourceEvent)).error, "resource_not_public");
  assert.equal(invalidBatch.status, 400);
  assert.equal((await responseJson(invalidBatch)).error, "invalid_resource_id");
  assert.equal(tooLarge.status, 400);
  assert.equal((await responseJson(tooLarge)).error, "resource_id_batch_too_large");
  assert.equal(isValidResourceId(resourceId), true);
  assert.equal(isValidResourceId("/r/not-a-resource/"), false);
});

test("visitor IDs accept UUIDv4 while resource IDs reject non-UUIDv7 values", async () => {
  assert.equal(isValidVisitorId(visitorId), true);
  assert.equal(isValidVisitorId("not-a-uuid"), false);
  assert.equal(isValidResourceId("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"), false);

  const store = new MemoryStatsStore();
  const accepted = await handleRequest(request("/v1/events", "POST", { type: "site_visit", visitorId }), makeEnv(store), { store, now: () => baseTime });
  const invalidVisitor = await handleRequest(request("/v1/events", "POST", { type: "site_visit", visitorId: "not-a-uuid" }), makeEnv(store), { store, now: () => baseTime });

  assert.equal(accepted.status, 200);
  assert.equal(invalidVisitor.status, 400);
  assert.equal((await responseJson(invalidVisitor)).error, "invalid_visitor_id");
});
test("configured Turnstile is verified server-side before accepting a reminder", async () => {
  const acceptedStore = new MemoryStatsStore();
  let verificationBody = "";
  const acceptedEnv = { ...makeEnv(acceptedStore), TURNSTILE_REQUIRED: "true", TURNSTILE_SECRET_KEY: "turnstile-secret" };
  const accepted = await handleRequest(request("/v1/update-reminders", "POST", { visitorId, game: "arcaea", turnstileToken: "client-token" }), acceptedEnv, {
    store: acceptedStore,
    now: () => baseTime,
    fetchImpl: async (input, init) => {
      assert.equal(String(input), "https://challenges.cloudflare.com/turnstile/v0/siteverify");
      verificationBody = String(init?.body);
      return new Response(JSON.stringify({ success: true, hostname: "rhythmarchive.github.io", action: "update-reminder" }), { status: 200 });
    },
  });
  assert.equal(accepted.status, 202);
  assert.match(verificationBody, /secret=turnstile-secret/u);
  assert.match(verificationBody, /response=client-token/u);
  const rejectedStore = new MemoryStatsStore();
  const rejected = await handleRequest(request("/v1/update-reminders", "POST", { visitorId, game: "arcaea", turnstileToken: "client-token" }), { ...makeEnv(rejectedStore), TURNSTILE_SECRET_KEY: "turnstile-secret" }, {
    store: rejectedStore,
    now: () => baseTime,
    fetchImpl: async () => new Response(JSON.stringify({ success: false }), { status: 200 }),
  });
  assert.equal(rejected.status, 403);
  assert.deepEqual(await rejectedStore.listPendingUpdateReminders(), []);
});

test("Turnstile rejects missing or mismatched claims and failed verification before reminder writes", async () => {
  const responses = [
    { success: true },
    { success: true, hostname: "evil.example.test", action: "update-reminder" },
    { success: true, hostname: "rhythmarchive.github.io", action: "other-form" },
    { success: false, hostname: "rhythmarchive.github.io", action: "update-reminder" },
  ];
  for (const claims of responses) {
    const store = new MemoryStatsStore();
    const response = await handleRequest(request("/v1/update-reminders", "POST", { visitorId, game: "arcaea", turnstileToken: "client-token" }), {
      ...makeEnv(store), TURNSTILE_REQUIRED: "true", TURNSTILE_SECRET_KEY: "turnstile-secret",
    }, { store, now: () => baseTime, fetchImpl: async () => new Response(JSON.stringify(claims)) });
    assert.equal(response.status, 403);
    assert.equal((await responseJson(response)).error, "turnstile_failed");
    assert.deepEqual(await store.listPendingUpdateReminders(), []);
  }
});

test("required Turnstile fails closed on missing configuration, token and verification errors", async () => {
  const configured: Env = {
    TURNSTILE_REQUIRED: "true", TURNSTILE_SECRET_KEY: "turnstile-secret",
    TURNSTILE_EXPECTED_HOSTNAME: "rhythmarchive.github.io", TURNSTILE_EXPECTED_ACTION: "update-reminder",
  };
  for (const missing of ["TURNSTILE_SECRET_KEY", "TURNSTILE_EXPECTED_HOSTNAME", "TURNSTILE_EXPECTED_ACTION"] as const) {
    for (const required of ["true", undefined]) {
      const store = new MemoryStatsStore();
      let fetched = false;
      const env: Env = { ...makeEnv(store), ...configured, [missing]: " " };
      if (required === undefined) delete env.TURNSTILE_REQUIRED;
      else env.TURNSTILE_REQUIRED = required;
      const response = await handleRequest(request("/v1/update-reminders", "POST", { visitorId, game: "arcaea", turnstileToken: "client-token" }), env,
        { store, now: () => baseTime, fetchImpl: async () => { fetched = true; throw new Error("must not fetch"); } });
      assert.equal(response.status, 503);
      assert.equal((await responseJson(response)).error, "turnstile_unavailable");
      assert.equal(fetched, false);
      assert.deepEqual(await store.listPendingUpdateReminders(), []);
    }
  }
  for (const failure of ["missing-token", "network", "invalid-json", "http-error"]) {
    const store = new MemoryStatsStore();
    let fetched = false;
    const response = await handleRequest(request("/v1/update-reminders", "POST", {
      visitorId, game: "arcaea", ...(failure === "missing-token" ? {} : { turnstileToken: "client-token" }),
    }), { ...makeEnv(store), ...configured }, {
      store, now: () => baseTime, fetchImpl: async (_input, init) => {
        fetched = true;
        assert.ok(init?.signal);
        if (failure === "network") throw new Error("verification unavailable");
        if (failure === "http-error") return new Response("unavailable", { status: 503 });
        return new Response("not JSON");
      },
    });
    assert.equal(response.status, 403);
    assert.equal((await responseJson(response)).error, "turnstile_failed");
    assert.equal(fetched, failure !== "missing-token");
    assert.deepEqual(await store.listPendingUpdateReminders(), []);
  }
});

test("native burst guard retains independent durable limits and reset windows", async () => {
  const store = new MemoryStatsStore();
  const keys: string[] = [];
  const env = { ...makeEnv(store), RATE_LIMITER: { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: true }; } } };
  const cases = [
    { path: "/v1/events", limit: 60, window: 60_000, body: () => ({ type: "site_visit", visitorId: crypto.randomUUID() }) },
    { path: "/v1/resources/stats", limit: 60, window: 60_000, body: () => ({ resourceIds: [resourceId] }) },
    { path: "/v1/site/stats", limit: 120, window: 60_000, body: () => undefined },
    { path: "/v1/update-reminders", limit: 20, window: 600_000, body: () => ({ visitorId: crypto.randomUUID(), game: "arcaea" }) },
  ];
  for (const scenario of cases) {
    const invoke = (nowMs: number, path = scenario.path) => {
      const body = scenario.body();
      return handleRequest(request(path, body === undefined ? "GET" : "POST", body), env, { store, now: () => nowMs });
    };
    for (let count = 0; count < scenario.limit; count += 1) {
      const path = scenario.path === "/v1/site/stats" && count % 2 === 1 ? "/v1/resources/ranking" : scenario.path;
      assert.ok((await invoke(baseTime, path)).ok, scenario.path);
    }
    const limited = await invoke(baseTime);
    assert.equal(limited.status, 429, scenario.path);
    assert.equal(limited.headers.get("Retry-After"), String(scenario.window / 1000));
    assert.equal(limited.headers.get("Access-Control-Allow-Origin"), "https://rhythmarchive.github.io");
    assert.equal((await invoke(baseTime + scenario.window - 1)).status, 429);
    assert.ok((await invoke(baseTime + scenario.window)).ok);
  }
  // Ranking and site totals shared the read budget above; writes have separate keys.
  assert.deepEqual(new Set(keys.map((key) => key.split(":")[0])), new Set(["events", "resource-stats", "stats-read", "update-reminders"]));
});

test("native rejection skips durable work and limiter failures return stable service errors", async () => {
  for (const outcome of ["reject", "native-error", "durable-error"]) {
    const store = new MemoryStatsStore();
    let durableCalls = 0;
    store.consumeRequestRateLimit = async () => { durableCalls += 1; throw new Error("durable limit unavailable"); };
    const env = { ...makeEnv(store), RATE_LIMITER: { limit: async () => {
      if (outcome === "native-error") throw new Error("native limit unavailable");
      return { success: outcome !== "reject" };
    } } };
    const response = await handleRequest(request("/v1/events", "POST", { type: "site_visit", visitorId }), env, { store, now: () => baseTime });
    assert.equal(response.status, outcome === "reject" ? 429 : 503);
    assert.equal((await responseJson(response)).error, outcome === "reject" ? "rate_limited" : "stats_unavailable");
    assert.equal(durableCalls, outcome === "durable-error" ? 1 : 0);
    if (outcome === "reject") assert.equal(response.headers.get("Retry-After"), "60");
    assert.equal((await store.getSiteStats("2026-09-06")).totalVisits, 0);
  }
});

test("first valid update reminder is accepted, persisted as pending, and marked as first", async () => {
  const store = new MemoryStatsStore();
  const { response, payload } = await postReminder(store, { visitorId, game: "arcaea" }, baseTime);

  assert.equal(response.status, 202);
  assert.equal(payload.ok, true);
  assert.equal(payload.status, "accepted");
  assert.equal(payload.firstReminder, true);
  assert.deepEqual(payload.reminder, {
    game: "arcaea",
    pending: true,
    cycleId: 1,
    cycleNumber: 1,
    firstReminderAt: baseTime,
    lastReminderAt: baseTime,
    effectiveReminderCount: 1,
    cycleEffectiveReminderCount: 1,
    lastNotifiedAt: null,
    notificationStatus: "pending",
    notificationAttempts: 0,
    nextNotificationAt: null,
    lastNotificationError: null,
    resolvedAt: null,
  });
});

test("same visitor and game are deduplicated for 10 minutes", async () => {
  const store = new MemoryStatsStore();
  await postReminder(store, { visitorId, game: "arcaea" }, baseTime);
  const repeated = await postReminder(store, { visitorId, game: "arcaea" }, baseTime + UPDATE_REMINDER_DEDUPE_WINDOW_MS - 1);

  assert.equal(repeated.response.status, 409);
  assert.equal(repeated.payload.status, "duplicate");
  assert.equal(repeated.payload.error, "already_reminded");
  assert.equal(repeated.payload.nextAllowedAt, baseTime + UPDATE_REMINDER_DEDUPE_WINDOW_MS);
});

test("different visitors create separate effective reminders for one game", async () => {
  const store = new MemoryStatsStore();
  await postReminder(store, { visitorId, game: "arcaea" }, baseTime);
  const second = await postReminder(store, { visitorId: otherVisitorId, game: "arcaea" }, baseTime + 1_000);

  assert.equal(second.response.status, 202);
  assert.equal(second.payload.firstReminder, false);
  assert.equal(second.payload.reminder.effectiveReminderCount, 2);
  assert.equal(second.payload.reminder.lastReminderAt, baseTime + 1_000);
});

test("update reminders reject invalid visitor IDs, unknown games, and missing fields", async () => {
  const store = new MemoryStatsStore();
  const invalidVisitor = await postReminder(store, { visitorId: "not-a-uuid", game: "arcaea" }, baseTime);
  const invalidGame = await postReminder(store, { visitorId, game: "unknown-game" }, baseTime);
  const missingField = await postReminder(store, { visitorId }, baseTime);

  assert.equal(invalidVisitor.response.status, 400);
  assert.equal(invalidVisitor.payload.error, "invalid_visitor_id");
  assert.equal(invalidGame.response.status, 400);
  assert.equal(invalidGame.payload.error, "invalid_game");
  assert.equal(missingField.response.status, 400);
  assert.equal(missingField.payload.error, "missing_field");
});

test("reminder notes reach only their own plain-text email and cannot bypass dedupe", async () => {
  const store = new MemoryStatsStore();
  const env = { ...makeEnv(store), ...testEmailConfig };
  const texts: string[] = [];
  const send = (id: string, note: string, at: number) => handleRequest(request('/v1/update-reminders', 'POST', { visitorId: id, game: 'arcaea', note }), env, {
    store, now: () => at,
    fetchImpl: async (_input, init) => { texts.push((JSON.parse(String(init?.body)) as { text: string }).text); return Response.json({ id: 'test-email' }, { status: 202 }); },
  });
  const accepted = await send(visitorId, ' first note ', baseTime);
  assert.equal(accepted.status, 202);
  assert.ok(!JSON.stringify(await accepted.json()).includes('first note'));
  assert.equal((await send(visitorId, 'changed note', baseTime + 1)).status, 409);
  assert.equal((await send(otherVisitorId, 'second note', baseTime + 2)).status, 202);
  assert.equal(texts.length, 2);
  assert.ok(texts[0]?.includes('补充说明：first note'));
  assert.ok(texts[1]?.includes('补充说明：second note'));
  assert.ok(!texts[1]?.includes('first note'));
});

test("first reminder email succeeds without exposing visitor identity", async () => {
  const store = new MemoryStatsStore();
  const env = { ...makeEnv(store), ...testEmailConfig };
  let calls = 0;
  let requestInput: RequestInfo | URL | undefined;
  let requestInit: RequestInit | undefined;
  let body = "";
  const response = await handleRequest(
    request("/v1/update-reminders", "POST", { visitorId, game: "arcaea" }),
    env,
    {
      store,
      now: () => baseTime,
      fetchImpl: async (input, init) => {
        calls += 1;
        requestInput = input;
        requestInit = init;
        body = String(init?.body);
        return new Response(JSON.stringify({ id: "email-test-id" }), { status: 202, headers: { "Content-Type": "application/json" } });
      },
    },
  );

  assert.equal(response.status, 202);
  assert.equal(calls, 1);
  assert.equal(String(requestInput), "https://api.resend.com/emails");
  assert.equal(new Headers(requestInit?.headers).get("Authorization")?.startsWith("Bearer "), true);
  const email = JSON.parse(body) as { from: string; to: string[]; subject: string; text: string };
  assert.equal(email.from, "Rhythm Archive <onboarding@resend.dev>");
  assert.deepEqual(email.to, ["recipient"]);
  assert.equal(email.subject, "[Rhythm Archive] Arcaea 可能有新内容");
  assert.match(email.text, /Rhythm Archive 更新提醒/u);
  assert.match(email.text, /游戏：Arcaea/u);
  assert.match(email.text, /game slug：arcaea/u);
  assert.match(email.text, /当前 cycle 有效提醒数量：1/u);
  assert.match(email.text, new RegExp(new Date(baseTime).toISOString(), "u"));
  assert.match(email.text, /当前 pending 状态：是/u);
  assert.doesNotMatch(body, /11111111-1111-7111-8111-111111111111/u);
  const pending = await store.listPendingUpdateReminders();
  assert.equal(pending[0]?.notificationStatus, "sent");
  assert.equal(pending[0]?.lastNotifiedAt, baseTime);
});

test("each accepted reminder in one pending cycle sends its own email", async () => {
  const store = new MemoryStatsStore();
  const env = { ...makeEnv(store), ...testEmailConfig };
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return new Response(null, { status: 204 });
  };
  const first = await handleRequest(
    request("/v1/update-reminders", "POST", { visitorId, game: "arcaea" }),
    env,
    { store, now: () => baseTime, fetchImpl },
  );
  const later = await handleRequest(
    request("/v1/update-reminders", "POST", { visitorId: otherVisitorId, game: "arcaea" }),
    env,
    { store, now: () => baseTime + 1_000, fetchImpl },
  );

  assert.equal(first.status, 202);
  assert.equal(later.status, 202);
  assert.equal(calls, 2);
  assert.equal((await responseJson(later)).reminder.cycleEffectiveReminderCount, 2);
});
test("notification failure keeps accepted reminder recoverable and scheduled retry can succeed", async () => {
  const store = new MemoryStatsStore();
  const env = { ...makeEnv(store), ...testEmailConfig };
  let attempts = 0;
  const fetchImpl = async () => {
    attempts += 1;
    return attempts === 1 ? new Response(null, { status: 503 }) : new Response(null, { status: 204 });
  };
  const response = await handleRequest(
    request("/v1/update-reminders", "POST", { visitorId, game: "arcaea" }),
    env,
    { store, now: () => baseTime, fetchImpl },
  );

  assert.equal(response.status, 202);
  assert.equal(attempts, 1);
  const failed = (await store.listPendingUpdateReminders())[0]!;
  assert.equal(failed.notificationStatus, "failed");
  assert.equal(failed.notificationAttempts, 1);
  assert.equal(failed.lastNotificationError, "http_503");
  assert.ok(failed.nextNotificationAt && failed.nextNotificationAt > baseTime);

  await processPendingUpdateReminderNotifications(env, {
    store,
    now: failed.nextNotificationAt,
    fetchImpl,
  });
  const recovered = (await store.listPendingUpdateReminders())[0]!;
  assert.equal(attempts, 2);
  assert.equal(recovered.notificationStatus, "sent");
  assert.equal(recovered.lastNotifiedAt, failed.nextNotificationAt);
});

test("Resend retry classification keeps transient errors retryable and ordinary 4xx terminal", async () => {
  for (const status of [429, 503, 400]) {
    const store = new MemoryStatsStore();
    const env = { ...makeEnv(store), ...testEmailConfig };
    const response = await handleRequest(
      request("/v1/update-reminders", "POST", { visitorId, game: "arcaea" }),
      env,
      {
        store,
        now: () => baseTime,
        fetchImpl: async () => new Response(null, { status }),
      },
    );

    assert.equal(response.status, 202);
    const pending = (await store.listPendingUpdateReminders())[0]!;
    assert.equal(pending.lastNotificationError, "http_" + status);
    assert.equal(pending.nextNotificationAt !== null, status === 429 || status >= 500);
  }
});

test("non-retryable Resend errors are not claimed again by scheduled retry", async () => {
  const store = new MemoryStatsStore();
  const env = { ...makeEnv(store), ...testEmailConfig };
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return new Response(null, { status: 400 });
  };

  const initial = await handleRequest(
    request("/v1/update-reminders", "POST", { visitorId, game: "arcaea" }),
    env,
    { store, now: () => baseTime, fetchImpl },
  );
  await processPendingUpdateReminderNotifications(env, {
    store,
    now: baseTime + UPDATE_REMINDER_NOTIFICATION_LEASE_MS + 1,
    fetchImpl,
  });

  assert.equal(initial.status, 202);
  assert.equal(calls, 1);
  const pending = (await store.listPendingUpdateReminders())[0]!;
  assert.equal(pending.notificationStatus, "failed");
  assert.equal(pending.notificationAttempts, 1);
  assert.equal(pending.nextNotificationAt, null);
});
test("Resend network and timeout errors remain recoverable", async () => {
  for (const [error, errorCode] of [
    [new Error("network failure"), "network"],
    [new DOMException("request timed out", "AbortError"), "timeout"],
  ] as const) {
    const store = new MemoryStatsStore();
    const env = { ...makeEnv(store), ...testEmailConfig };
    const response = await handleRequest(
      request("/v1/update-reminders", "POST", { visitorId, game: "arcaea" }),
      env,
      {
        store,
        now: () => baseTime,
        fetchImpl: async () => { throw error; },
      },
    );

    assert.equal(response.status, 202);
    const pending = (await store.listPendingUpdateReminders())[0]!;
    assert.equal(pending.lastNotificationError, errorCode);
    assert.ok(pending.nextNotificationAt && pending.nextNotificationAt > baseTime);
  }
});

test("a resolved cycle can send a new email in the next cycle", async () => {
  const store = new MemoryStatsStore();
  const env = { ...makeEnv(store), ...testEmailConfig };
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return new Response(null, { status: 202 });
  };

  const first = await handleRequest(
    request("/v1/update-reminders", "POST", { visitorId, game: "arcaea" }),
    env,
    { store, now: () => baseTime, fetchImpl },
  );
  const resolved = await store.resolveUpdateReminder("arcaea", baseTime + 1_000);
  const next = await handleRequest(
    request("/v1/update-reminders", "POST", { visitorId, game: "arcaea" }),
    env,
    { store, now: () => baseTime + 2_000, fetchImpl },
  );

  assert.equal(first.status, 202);
  assert.equal(resolved?.pending, false);
  assert.equal(next.status, 202);
  assert.equal(calls, 2);
  const pending = (await store.listPendingUpdateReminders())[0]!;
  assert.equal(pending.cycleNumber, 2);
  assert.equal(pending.notificationStatus, "sent");
  assert.equal(pending.lastNotifiedAt, baseTime + 2_000);
});
test("resolve closes the current cycle and the next valid reminder starts a new cycle", async () => {
  const store = new MemoryStatsStore();
  await postReminder(store, { visitorId, game: "arcaea" }, baseTime);
  const resolved = await store.resolveUpdateReminder("arcaea", baseTime + 1_000);
  assert.equal(resolved?.pending, false);
  assert.equal(resolved?.resolvedAt, baseTime + 1_000);

  const next = await postReminder(store, { visitorId, game: "arcaea" }, baseTime + 2_000);
  assert.equal(next.response.status, 202);
  assert.equal(next.payload.firstReminder, true);
  assert.equal(next.payload.reminder.cycleNumber, 2);
  assert.equal(next.payload.reminder.cycleEffectiveReminderCount, 1);
  assert.equal(next.payload.reminder.effectiveReminderCount, 2);
});

test("admin pending query and resolve require the Worker secret", async () => {
  const store = new MemoryStatsStore();
  const env = { ...makeEnv(store), UPDATE_REMINDER_ADMIN_TOKEN: "admin-secret" };
  await postReminder(store, { visitorId, game: "arcaea" }, baseTime);

  const unauthorized = await handleRequest(request("/v1/admin/update-reminders", "GET"), env, { store, now: () => baseTime });
  assert.equal(unauthorized.status, 401);

  const adminHeaders = { Origin: "https://rhythmarchive.github.io", Authorization: "Bearer admin-secret" };
  const listed = await handleRequest(new Request("https://stats.example.test/v1/admin/update-reminders", { method: "GET", headers: adminHeaders }), env, { store, now: () => baseTime });
  assert.equal(listed.status, 200);
  assert.equal((await responseJson(listed)).pending.length, 1);

  const resolved = await handleRequest(new Request("https://stats.example.test/v1/admin/update-reminders/arcaea/resolve", { method: "POST", headers: adminHeaders }), env, { store, now: () => baseTime + 1_000 });
  assert.equal(resolved.status, 200);
  assert.equal((await responseJson(resolved)).status, "resolved");

  const after = await handleRequest(new Request("https://stats.example.test/v1/admin/update-reminders", { method: "GET", headers: adminHeaders }), env, { store, now: () => baseTime + 1_000 });
  assert.deepEqual((await responseJson(after)).pending, []);
});
test("malformed JSON returns a stable 400 error", async () => {
  const store = new MemoryStatsStore();
  const malformed = new Request("https://stats.example.test/v1/update-reminders", {
    method: "POST",
    headers: { Origin: "https://rhythmarchive.github.io", "Content-Type": "application/json" },
    body: "{",
  });
  const response = await handleRequest(malformed, makeEnv(store), { store, now: () => baseTime });

  assert.equal(response.status, 400);
  assert.equal((await responseJson(response)).error, "invalid_json_body");
});

test("oversized JSON bodies are rejected before parsing", async () => {
  const store = new MemoryStatsStore();
  const response = await handleRequest(new Request("https://stats.example.test/v1/events", { method: "POST", headers: { Origin: "https://rhythmarchive.github.io", "Content-Type": "application/json" }, body: "x".repeat(MAX_EVENT_BODY_BYTES + 1) }), makeEnv(store), { store, now: () => baseTime });
  assert.equal(response.status, 413);
  assert.equal((await responseJson(response)).error, "request_too_large");
});

test("update reminder CORS follows the configured origin policy", async () => {
  const store = new MemoryStatsStore();
  const preflight = await handleRequest(request("/v1/update-reminders", "OPTIONS"), makeEnv(store), { store });
  const rejected = await handleRequest(request("/v1/update-reminders", "POST", { visitorId, game: "arcaea" }, "https://evil.example.test"), makeEnv(store), { store, now: () => baseTime });

  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "https://rhythmarchive.github.io");
  assert.match(preflight.headers.get("Access-Control-Allow-Methods") ?? "", /POST/u);
  assert.equal(rejected.status, 403);
  assert.equal(rejected.headers.get("Access-Control-Allow-Origin"), null);
});

test("database failures become stable 503 responses", async () => {
  const failingStore: StatsStore = {
    recordEvent: async () => { throw new Error("database unavailable"); },
    recordUpdateReminder: async () => { throw new Error("database unavailable"); },
    listPendingUpdateReminders: async () => { throw new Error("database unavailable"); },
    resolveUpdateReminder: async () => { throw new Error("database unavailable"); },
    retryUpdateReminderNotification: async () => { throw new Error("database unavailable"); },
    claimDueUpdateReminderNotifications: async () => { throw new Error("database unavailable"); },
    consumeUpdateReminderEmailBudget: async () => { throw new Error("database unavailable"); },
    markUpdateReminderNotificationSent: async () => { throw new Error("database unavailable"); },
    markUpdateReminderNotificationFailed: async () => { throw new Error("database unavailable"); },
    getSiteStats: async () => { throw new Error("database unavailable"); },
    getResourceTotals: async () => { throw new Error("database unavailable"); },
    getResourceStats: async () => { throw new Error("database unavailable"); },
    getResourceRanking: async () => { throw new Error("database unavailable"); },
  };
  const response = await handleRequest(
    request("/v1/update-reminders", "POST", { visitorId, game: "arcaea" }),
    makeEnv(failingStore),
    { store: failingStore, now: () => baseTime },
  );

  assert.equal(response.status, 503);
  assert.deepEqual(await responseJson(response), { error: "stats_unavailable" });
});
test("the Worker offers its deployed source revision with the health response", async () => {
  const sourceUrl = `https://github.com/rhythmarchive/rhythmarchive.github.io/tree/${"a".repeat(40)}`;
  const env = { ...makeEnv(new MemoryStatsStore()), SOURCE_URL: sourceUrl };
  const response = await worker.fetch(request("/health", "GET"), env, { waitUntil() {} });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Link"), `<${sourceUrl}>; rel="related"; title="Corresponding Source (AGPL-3.0-only)"`);
  assert.equal((await responseJson(response)).registryHash, PUBLIC_RESOURCE_REGISTRY_SHA256);
});

test("CORS only exposes configured origins", async () => {
  const store = new MemoryStatsStore();
  const allowed = await handleRequest(request("/health", "GET"), makeEnv(store));
  const preflight = await handleRequest(request("/v1/events", "OPTIONS"), makeEnv(store), { store });
  const rejected = await handleRequest(request("/health", "GET", undefined, "https://evil.example.test"), makeEnv(store));

  assert.equal(allowed.status, 200);
  assert.equal((await responseJson(allowed)).registryHash, PUBLIC_RESOURCE_REGISTRY_SHA256);
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), "https://rhythmarchive.github.io");
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "https://rhythmarchive.github.io");
  assert.equal(rejected.status, 403);
  assert.equal(rejected.headers.get("Access-Control-Allow-Origin"), null);
});

test("D1 unavailability returns a non-blocking service error", async () => {
  const response = await handleRequest(request("/v1/site/stats", "GET"), { ALLOWED_ORIGINS: "https://rhythmarchive.github.io" });
  assert.equal(response.status, 503);
  assert.equal((await responseJson(response)).error, "stats_unavailable");
});
