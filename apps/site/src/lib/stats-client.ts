import { isUuidV7, normalizeUuid } from "@rhythm-archive/domain/identifiers.js";

// Keep the old key only for durable achievement positions and explicit reminders.
// Ordinary telemetry never creates or sends that persistent identifier.
const FEATURE_VISITOR_KEY = "rhythm-archive-anonymous-visitor-id";
export const STATS_VISITOR_STORAGE_KEY = "rhythm-archive-daily-visitor-id";
export const STATS_BATCH_SIZE = 100;

export type SiteStats = {
  totalVisits: number;
  todayVisits: number;
  totalDownloads?: number;
  totalViews?: number;
  date?: string;
};

export type ResourceStats = {
  views: number;
  downloads: number;
};

type DetailStatsResult = { state: "ready"; stats: ResourceStats } | { state: "missing" | "failed" };

export type ResourceRankingPeriod = "7d" | "all";

export type ResourceRankingEntry = ResourceStats & {
  resourceId: string;
};

export type ResourceRanking = {
  period: ResourceRankingPeriod;
  date: string;
  startDate?: string;
  entries: ResourceRankingEntry[];
};

export type StatsClient = {
  enabled: boolean;
  getVisitorId(): string | undefined;
  trackSiteVisit(includeDownloads?: boolean): Promise<SiteStats | undefined>;
  getSiteStats(includeDownloads?: boolean): Promise<SiteStats | undefined>;
  trackResourceDetail(resourceId: string): Promise<DetailStatsResult>;
  trackApkDownload(source?: "r2" | "github"): Promise<void>;
  trackResourceDownload(resourceId: string, delivery?: { source: "r2" | "ros"; bytes: number; automatic?: boolean; manual?: boolean }): Promise<ResourceStats | undefined>;
  getResourceStats(resourceIds: readonly string[]): Promise<Map<string, ResourceStats>>;
  getResourceRanking(period: ResourceRankingPeriod, limit: number): Promise<ResourceRanking | undefined>;
};

type StorageLike = Pick<Storage, "getItem" | "setItem">;
type StatsFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type StatsWindow = Window & { __rhythmArchiveStatsClient?: StatsClient };

declare global {
  interface Window {
    __rhythmArchiveStatsClient?: StatsClient;
  }
}

export function normalizeStatsApiUrl(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    return url.toString().replace(/\/+$/u, "");
  } catch {
    return undefined;
  }
}

export function isValidResourceId(value: unknown): value is string {
  return isUuidV7(value);
}

export function isValidVisitorId(value: unknown): value is string {
  return normalizeUuid(value) !== undefined;
}

export function formatStatsCount(value: number): string {
  return (Number.isSafeInteger(value) && value >= 0 ? value : 0).toLocaleString("zh-CN");
}

export function chunkResourceIds(resourceIds: readonly string[], chunkSize = STATS_BATCH_SIZE): string[][] {
  if (!Number.isSafeInteger(chunkSize) || chunkSize < 1) return [];
  const unique = [...new Set(resourceIds.filter(isValidResourceId))];
  const chunks: string[][] = [];
  for (let index = 0; index < unique.length; index += chunkSize) chunks.push(unique.slice(index, index + chunkSize));
  return chunks;
}

export function createStatsClient(options: {
  apiUrl?: string | undefined;
  storage?: StorageLike | undefined;
  fetchImpl?: StatsFetch | undefined;
  visitorIdFactory?: (() => string) | undefined;
} = {}): StatsClient {
  const apiUrl = normalizeStatsApiUrl(options.apiUrl);
  const storage = options.storage;
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const visitorIdFactory = options.visitorIdFactory ?? createAnonymousId;
  const resourceCache = new Map<string, ResourceStats>();
  const pendingResourceRequests = new Map<string, Promise<void>>();
  const rankingCache = new Map<string, ResourceRanking>();
  const pendingRankingRequests = new Map<string, Promise<ResourceRanking | undefined>>();
  let cachedVisitorId: string | undefined;
  let cachedSite: { value: SiteStats; expiresAt: number } | undefined;
  const pendingSite = new Map<boolean, Promise<SiteStats | undefined>>();

  const client: StatsClient = {
    enabled: Boolean(apiUrl),
    getVisitorId,
    trackSiteVisit,
    getSiteStats,
    trackResourceDetail,
    trackResourceDownload,
    async trackApkDownload(source) {
      const visitorId = getDailyVisitorId();
      if (apiUrl && visitorId) await postEvent({ type: "apk_download", visitorId, ...(source ? { source } : {}) });
    },
    getResourceStats,
    getResourceRanking,
  };

  return client;

  function getDailyVisitorId(): string | undefined {
    if (!storage || !apiUrl) return undefined;
    // Check the civil day even in a persistent tab. One atomic value keeps the
    // identifier and its expiry together across reloads and other tabs.
    const day = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
    try {
      const [storedDay, value] = (storage.getItem(STATS_VISITOR_STORAGE_KEY) ?? "").split("|");
      const prior = storedDay === day ? normalizeUuid(value) : undefined;
      if (prior) return prior;
      const fresh = normalizeUuid(visitorIdFactory());
      if (!fresh) return undefined;
      storage.setItem(STATS_VISITOR_STORAGE_KEY, day + "|" + fresh);
      return fresh;
    } catch {
      return undefined;
    }
  }

  function getVisitorId(): string | undefined {
    if (cachedVisitorId) return cachedVisitorId;
    if (!storage) return undefined;
    try {
      const stored = normalizeUuid(storage.getItem(FEATURE_VISITOR_KEY));
      if (stored) {
        cachedVisitorId = stored;
        return cachedVisitorId;
      }
      const generated = normalizeUuid(visitorIdFactory());
      if (!generated) return undefined;
      storage.setItem(FEATURE_VISITOR_KEY, generated);
      cachedVisitorId = generated;
      return cachedVisitorId;
    } catch {
      return undefined;
    }
  }

  async function trackSiteVisit(includeDownloads = false): Promise<SiteStats | undefined> {
    const visitorId = getDailyVisitorId();
    if (!apiUrl || !visitorId) return undefined;
    const payload = await postEvent({ type: "site_visit", visitorId, ...(includeDownloads ? { includeDownloads: true } : {}) });
    const value = payload ? parseSiteStats(payload.site) : undefined;
    if (value) cachedSite = { value, expiresAt: Date.now() + 60_000 };
    return value;
  }

  async function getSiteStats(includeDownloads = false): Promise<SiteStats | undefined> {
    if (!apiUrl) return undefined;
    if (cachedSite && cachedSite.expiresAt > Date.now() && (!includeDownloads || cachedSite.value.totalDownloads !== undefined)) return cachedSite.value;
    const existing = pendingSite.get(includeDownloads);
    if (existing) return existing;
    const request = (async () => {
      try {
        const response = await fetchImpl(`${apiUrl}/v1/site/stats${includeDownloads ? "?downloads=1" : ""}`, { credentials: "omit" });
        const value = response.ok ? parseSiteStats(await response.json()) : undefined;
        if (value) cachedSite = { value, expiresAt: Date.now() + 60_000 };
        return value;
      } catch { return undefined; }
    })();
    pendingSite.set(includeDownloads, request);
    try { return await request; } finally { pendingSite.delete(includeDownloads); }
  }

  async function trackResourceDetail(resourceId: string): Promise<DetailStatsResult> {
    return trackResourceEvent({ type: "resource_detail", resourceId });
  }

  async function trackResourceDownload(resourceId: string, delivery?: { source: "r2" | "ros"; bytes: number; automatic?: boolean; manual?: boolean }): Promise<ResourceStats | undefined> {
    const result = await trackResourceEvent({ type: "resource_download", resourceId, ...delivery });
    return result.state === "ready" ? result.stats : undefined;
  }

  async function trackResourceEvent(event: { type: "resource_detail" | "resource_download"; resourceId: string }): Promise<DetailStatsResult> {
    const visitorId = getDailyVisitorId();
    if (!apiUrl || !visitorId || !isValidResourceId(event.resourceId)) return { state: "missing" };
    const payload = await postEvent({ ...event, visitorId });
    if (!payload) return { state: "failed" };
    const stats = parseResourceStats(payload.resource);
    if (!stats) return { state: "missing" };
    resourceCache.set(event.resourceId, stats);
    return { state: "ready", stats };
  }

  async function getResourceRanking(period: ResourceRankingPeriod, limit: number): Promise<ResourceRanking | undefined> {
    if (!apiUrl || (period !== "7d" && period !== "all") || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) return undefined;
    const key = period + ":" + limit;
    const cached = rankingCache.get(key);
    if (cached) return cached;
    const pending = pendingRankingRequests.get(key);
    if (pending) return pending;
    const request = requestResourceRanking(period, limit).finally(() => {
      if (pendingRankingRequests.get(key) === request) pendingRankingRequests.delete(key);
    });
    pendingRankingRequests.set(key, request);
    return request;
  }

  async function getResourceStats(resourceIds: readonly string[]): Promise<Map<string, ResourceStats>> {
    const ids = [...new Set(resourceIds.filter(isValidResourceId))];
    if (ids.length === 0) return new Map();
    if (!apiUrl) return cachedStats(ids);

    const requests: Promise<void>[] = [];
    for (const batch of chunkResourceIds(ids)) {
      const missing = batch.filter((id) => !resourceCache.has(id) && !pendingResourceRequests.has(id));
      if (missing.length > 0) {
        const promise = requestResourceStats(missing).finally(() => {
          for (const id of missing) if (pendingResourceRequests.get(id) === promise) pendingResourceRequests.delete(id);
        });
        for (const id of missing) pendingResourceRequests.set(id, promise);
      }
      for (const id of batch) {
        const pending = pendingResourceRequests.get(id);
        if (pending) requests.push(pending);
      }
    }
    await Promise.all(requests);
    return cachedStats(ids);
  }

  function cachedStats(ids: readonly string[]): Map<string, ResourceStats> {
    return new Map(ids.flatMap((id) => {
      const stats = resourceCache.get(id);
      return stats ? [[id, stats] as [string, ResourceStats]] : [];
    }));
  }

  async function requestResourceRanking(period: ResourceRankingPeriod, limit: number): Promise<ResourceRanking | undefined> {
    if (!apiUrl) return undefined;
    try {
      const url = new URL(apiUrl + "/v1/resources/ranking");
      url.searchParams.set("period", period);
      url.searchParams.set("limit", String(limit));
      const response = await fetchImpl(url.toString(), {
        method: "GET",
        credentials: "omit",
      });
      if (!response.ok) return undefined;
      const ranking = parseResourceRanking(await response.json());
      if (!ranking) return undefined;
      rankingCache.set(period + ":" + limit, ranking);
      return ranking;
    } catch {
      return undefined;
    }
  }

  async function requestResourceStats(resourceIds: readonly string[]): Promise<void> {
    if (!apiUrl || resourceIds.length === 0) return;
    try {
      const response = await fetchImpl(`${apiUrl}/v1/resources/stats`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resourceIds }),
        credentials: "omit",
      });
      if (!response.ok) return;
      const body = await response.json() as { stats?: Record<string, unknown> };
      if (!body.stats || typeof body.stats !== "object") return;
      for (const resourceId of resourceIds) {
        const stats = parseResourceStats(body.stats[resourceId]);
        if (stats) resourceCache.set(resourceId, stats);
      }
    } catch {
      // Statistics are optional; gallery rendering must continue without them.
    }
  }

  async function postEvent(event: Record<string, string | number | boolean>): Promise<{ site?: unknown; resource?: unknown } | undefined> {
    if (!apiUrl) return undefined;
    try {
      const response = await fetchImpl(`${apiUrl}/v1/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(event),
        credentials: "omit",
        keepalive: true,
      });
      if (!response.ok) return undefined;
      const body = await response.json() as { ok?: unknown; site?: unknown; resource?: unknown };
      return body.ok === true ? body : undefined;
    } catch {
      // A failed optional request must not surface an error in the site UI.
      return undefined;
    }
  }
}

export function getBrowserStatsClient(): StatsClient {
  if (typeof window === "undefined" || typeof document === "undefined") return createStatsClient();
  const statsWindow = window as StatsWindow;
  if (statsWindow.__rhythmArchiveStatsClient) return statsWindow.__rhythmArchiveStatsClient;
  let storage: StorageLike | undefined;
  try {
    storage = window.localStorage;
  } catch {
    storage = undefined;
  }
  const client = createStatsClient({ apiUrl: document.documentElement.dataset.statsApiUrl, storage, fetchImpl: window.fetch.bind(window) });
  statsWindow.__rhythmArchiveStatsClient = client;
  return client;
}

export async function updateResourceStatsInDom(scope: ParentNode, resourceIds?: readonly string[]): Promise<void> {
  const client = getBrowserStatsClient();
  if (!client.enabled) return;
  const cards = [...scope.querySelectorAll<HTMLElement>("[data-resource-card][data-resource-id]")].flatMap((card) => {
    const id = card.dataset.resourceId;
    const views = card.querySelector<HTMLElement>("[data-resource-views]");
    return views && isValidResourceId(id) ? [{ id, views }] : [];
  });
  const ids = resourceIds ? [...new Set(resourceIds.filter(isValidResourceId))] : cards.map(({ id }) => id);
  if (ids.length === 0) return;
  const stats = await client.getResourceStats(ids);
  for (const { id, views } of cards) {
    const value = views.querySelector<HTMLElement>("[data-resource-views-value]");
    const description = views.querySelector<HTMLElement>("[data-resource-views-description]");
    if (!value || !description) continue;
    const count = stats.get(id)?.views;
    if (count === undefined && (!views.hasAttribute("data-stats-pending") || resourceIds && !ids.includes(id))) continue;
    const exact = count === undefined ? "" : formatStatsCount(count);
    value.textContent = count === undefined ? "—" : formatCompactStatsCount(count, exact);
    const label = exact ? `浏览量 ${exact}` : "浏览量暂不可用";
    description.textContent = label;
    views.title = label;
    views.removeAttribute("data-stats-pending");
    views.removeAttribute("aria-hidden");
  }
}

let compactCardViews: Intl.NumberFormat | undefined;
export function formatCompactStatsCount(views: number, exact = formatStatsCount(views)): string {
  if (views < 10_000) return exact;
  // Keep the largest supported counts within the same visual slot.
  if (views >= 1e12) return `${Math.round(views / 1e12)}万亿`;
  compactCardViews ??= new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 1 });
  return compactCardViews.format(views);
}

// Parsed once and cloned per card, so client-rendered batches skip an HTML parse each.
let resourceViewsTemplate: HTMLElement | undefined;
export function appendResourceViews(parent: HTMLElement): HTMLElement {
  if (!resourceViewsTemplate) resourceViewsTemplate = createResourceViewsTemplate();
  const node = resourceViewsTemplate.cloneNode(true) as HTMLElement;
  parent.append(node);
  return node;
}

function createResourceViewsTemplate(): HTMLElement {
  const node = document.createElement("span");
  node.className = "resource-card-views";
  node.dataset.resourceViews = "";
  node.dataset.statsPending = "";
  node.setAttribute("aria-hidden", "true");
  node.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-5.5 9.5-5.5 9.5 5.5 9.5 5.5-3.5 5.5-9.5 5.5S2.5 12 2.5 12Z"></path><circle cx="12" cy="12" r="2.5"></circle></svg><span data-resource-views-value aria-hidden="true"></span><span class="sr-only" data-resource-views-description></span>';
  return node;
}

export function renderSiteStats(stats: SiteStats | undefined, scope: ParentNode = document): void {
  const container = scope.querySelector<HTMLElement>("[data-site-stats]");
  const total = scope.querySelector<HTMLElement>("[data-site-total-visits]");
  const today = scope.querySelector<HTMLElement>("[data-site-today-visits]");
  const downloads = scope.querySelector<HTMLElement>("[data-site-total-downloads]");
  const views = scope.querySelector<HTMLElement>("[data-site-total-views]");
  if (!container || !total || !today) return;
  container.removeAttribute("aria-busy");
  if (!stats || !Number.isSafeInteger(stats.totalVisits) || !Number.isSafeInteger(stats.todayVisits) || stats.totalVisits < 0 || stats.todayVisits < 0) {
    container.dataset.statsState = "unavailable";
    container.setAttribute("aria-label", "访问统计暂不可用");
    total.textContent = today.textContent = "—";
    if (downloads) downloads.textContent = "—";
    if (views) views.textContent = "—";
    return;
  }
  total.textContent = formatStatsCount(stats.totalVisits);
  today.textContent = formatStatsCount(stats.todayVisits);
  if (downloads) downloads.textContent = stats.totalDownloads !== undefined && Number.isSafeInteger(stats.totalDownloads) && stats.totalDownloads >= 0 ? formatStatsCount(stats.totalDownloads) : "—";
  if (views) views.textContent = stats.totalViews !== undefined && Number.isSafeInteger(stats.totalViews) && stats.totalViews >= 0 ? formatStatsCount(stats.totalViews) : "—";
  container.hidden = false;
  container.dataset.statsState = "ready";
  container.removeAttribute("aria-label");
}

function parseSiteStats(value: unknown): SiteStats | undefined {
  if (!isRecord(value)) return undefined;
  const totalVisits = value.totalVisits;
  const todayVisits = value.todayVisits;
  if (typeof totalVisits !== "number" || typeof todayVisits !== "number") return undefined;
  return {
    totalVisits,
    todayVisits,
    ...(typeof value.totalDownloads === "number" && Number.isSafeInteger(value.totalDownloads) && value.totalDownloads >= 0 ? { totalDownloads: value.totalDownloads } : {}),
    ...(typeof value.totalViews === "number" && Number.isSafeInteger(value.totalViews) && value.totalViews >= 0 ? { totalViews: value.totalViews } : {}),
    ...(typeof value.date === "string" ? { date: value.date } : {}),
  };
}

function parseResourceStats(value: unknown): ResourceStats | undefined {
  if (!isRecord(value) || typeof value.views !== "number" || typeof value.downloads !== "number") return undefined;
  if (!Number.isSafeInteger(value.views) || !Number.isSafeInteger(value.downloads) || value.views < 0 || value.downloads < 0) return undefined;
  return { views: value.views, downloads: value.downloads };
}

function parseResourceRanking(value: unknown): ResourceRanking | undefined {
  if (!isRecord(value) || (value.period !== "7d" && value.period !== "all") || typeof value.date !== "string" || !Array.isArray(value.entries)) return undefined;
  const seen = new Set<string>();
  const entries = value.entries.flatMap((entry) => {
    if (!isRecord(entry) || !isValidResourceId(entry.resourceId) || seen.has(entry.resourceId)) return [];
    const stats = parseResourceStats(entry);
    if (!stats) return [];
    seen.add(entry.resourceId);
    return [{ resourceId: entry.resourceId, ...stats }];
  });
  return {
    period: value.period,
    date: value.date,
    ...(typeof value.startDate === "string" ? { startDate: value.startDate } : {}),
    entries,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createAnonymousId(): string {
  const cryptoObject = globalThis.crypto;
  if (cryptoObject?.randomUUID) return cryptoObject.randomUUID();
  if (cryptoObject?.getRandomValues) {
    const bytes = cryptoObject.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6]! & 0x0f) | 0x70;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return "00000000-0000-7000-8000-" + Math.random().toString(16).slice(2).padEnd(12, "0").slice(0, 12);
}
