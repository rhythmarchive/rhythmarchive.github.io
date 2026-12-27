import { searchCardShard } from "../lib/search-projection";
import type { PublicSearchCard, PublicSearchEntry } from "../lib/types";
import type { CardViewModel } from "../lib/card-view-model";
import { GAME_CONFIG } from "../lib/game-config";

export function resultCardView(card: PublicSearchCard): CardViewModel {
  return {
    resourceId: card.resourceId, route: card.route ?? `/r/${encodeURIComponent(card.resourceId)}/`, game: card.game, resourceType: card.resourceType,
    displayTitle: card.displayTitle ?? "", ...(card.artist ? { artist: card.artist } : {}),
    context: `${GAME_CONFIG[card.game].displayName} · ${card.categoryLabel}`,
    preview: { primary: card.image, fallback: card.fallback, srcset: "" },
    hasUpscaled: Boolean(card.upscaled), labels: card.variantLabels ?? [],
  };
}

// Only the current search page retains these shards. Keep them out of the
// shared six-item cache, which also holds the index and gallery projections.
export function createSearchCardStore(base: string, signal: AbortSignal) {
  const cards = new Map<string, PublicSearchCard>();
  const pending = new Map<string, Promise<void>>();

  function load(shard: string): Promise<void> {
    const current = pending.get(shard);
    if (current) return current;
    const request = fetch(base + shard, { credentials: "omit", signal }).then(async (response) => {
      if (!response.ok) throw new Error("Search cards unavailable: " + response.status);
      const values = await response.json() as PublicSearchCard[];
      for (const card of values) cards.set(card.resourceId, card);
    }).finally(() => pending.delete(shard));
    pending.set(shard, request);
    return request;
  }

  function ensure(entries: Pick<PublicSearchEntry, "resourceId" | "game" | "category">[]): Promise<void> | undefined {
    const missing = entries.filter((entry) => !cards.has(entry.resourceId));
    if (!missing.length) return;
    const shards = [...new Set(missing.map(searchCardShard))];
    return Promise.all(shards.map(load)).then(() => {
      if (missing.some((entry) => !cards.has(entry.resourceId))) throw new Error("Incomplete search cards");
    });
  }
  return { cards, ensure };
}
