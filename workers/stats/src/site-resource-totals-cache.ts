import type { ResourceTotals, StatsStore } from "./core.js";
import { RANKING_CACHE_TTL_MS, type RankingCache } from "./ranking-cache.js";

const pending = new WeakMap<RankingCache, Map<string, Promise<ResourceTotals>>>();

/** One historical table scan on a cache miss; no registry filter or additional writes. */
export async function getResourceTotalsWithCache(store: StatsStore, cache: RankingCache | undefined, origin: string, nowMs: number): Promise<ResourceTotals> {
  if (!cache) return store.getResourceTotals();
  const request = new Request(new URL("/__stats-cache/site-resource-totals/v1", origin));
  let requests = pending.get(cache);
  if (!requests) { requests = new Map(); pending.set(cache, requests); }
  const existing = requests.get(request.url);
  if (existing) return existing;
  const work = (async () => {
    try {
      const hit = await cache.match(request);
      if (hit?.ok) {
        const value = await hit.json() as Partial<ResourceTotals> & { expiresAt?: number };
        const { totalViews, totalDownloads, expiresAt } = value;
        if (typeof totalViews === "number" && Number.isSafeInteger(totalViews) && totalViews >= 0
          && typeof totalDownloads === "number" && Number.isSafeInteger(totalDownloads) && totalDownloads >= 0
          && typeof expiresAt === "number" && expiresAt > nowMs) return { totalViews, totalDownloads };
      }
    } catch { /* A cache failure falls through to D1. */ }
    const totals = await store.getResourceTotals();
    try {
      await cache.put(request, new Response(JSON.stringify({ ...totals, expiresAt: nowMs + RANKING_CACHE_TTL_MS }), {
        headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${RANKING_CACHE_TTL_MS / 1000}` },
      }));
    } catch { /* Successful reads remain available without a writable cache. */ }
    return totals;
  })();
  requests.set(request.url, work);
  try { return await work; } finally { requests.delete(request.url); }
}
