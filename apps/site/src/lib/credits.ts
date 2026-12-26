import type { PublicSearchEntry, PublicSiteData } from "./types";

export type CreditEntry = Pick<PublicSearchEntry, "resourceId" | "title" | "game" | "category"> & {
  artist?: string;
  songTitle?: string;
  illustrators?: string[];
};
export type CreditQuery = { kind: "song"; title: string; artist: string }
  | { kind: "artist"; name: string } | { kind: "illustrator"; name: string };

// A complete credit is one identity. Keep punctuation, case and collaborators.
function credit(value: unknown): string {
  const name = typeof value === "string" ? value.trim().normalize("NFC") : "";
  return /^(?:-|–|—|\?|？|none|null|n\/a|unknown|暂无|未知|不详|无|未公开|未注明|未署名|不明)$/iu.test(name) ? "" : name;
}

export function publicCredits(data: Pick<PublicSiteData, "resources" | "searchIndex">): CreditEntry[] {
  const resources = new Map(data.resources.map(item => [item.resourceId, item]));
  return data.searchIndex.flatMap(({ resourceId, game, category, title, song }) => {
    const item = resources.get(resourceId);
    if (!item) return [];
    const songTitle = song?.title.trim().normalize("NFC");
    const artist = category === "jacket" && songTitle ? credit(song?.artist) : "";
    const illustrators = [...new Set(["illustrator", "jacketIllustrator", "coverPainter"]
      .map(key => credit(item.metadata[key])).filter(Boolean))];
    if (!artist && !illustrators.length) return [];
    return [{ resourceId, game, category, title, ...(artist ? { artist } : {}),
      ...(artist && songTitle && songTitle !== title ? { songTitle } : {}), ...(illustrators.length ? { illustrators } : {}) }];
  });
}

export function parseCreditQuery(params: URLSearchParams): CreditQuery | undefined {
  const artist = credit(params.get("artist"));
  const illustrator = credit(params.get("illustrator"));
  const title = params.get("song")?.trim().normalize("NFC");
  if (["artist", "illustrator", "song"].some(key => params.getAll(key).length > 1)) return;
  if (params.has("illustrator")) return illustrator && !params.has("artist") && !params.has("song")
    ? { kind: "illustrator", name: illustrator } : undefined;
  if (!artist) return;
  if (params.has("song")) return title ? { kind: "song", title, artist } : undefined;
  return { kind: "artist", name: artist };
}

export function creditPath(query: CreditQuery): string {
  const values = query.kind === "song" ? new URLSearchParams({ song: query.title, artist: query.artist })
    : new URLSearchParams({ [query.kind]: query.name });
  return "/credits/?" + values.toString();
}

export function matchesCredit(entry: CreditEntry, query: CreditQuery): boolean {
  if (query.kind === "illustrator") return Boolean(entry.illustrators?.includes(query.name));
  if (query.kind === "artist") return entry.artist === query.name;
  return entry.artist === query.artist && (entry.songTitle ?? entry.title) === query.title;
}

type Link = { path: string; label: string; name: string; count: string };
const cachedLinks = new WeakMap<PublicSiteData, Map<string, Link[]>>();

/** Count the entire public snapshot once, not once per static detail page. */
export function relatedCreditLinks(data: PublicSiteData, resourceId: string): Link[] {
  const cached = cachedLinks.get(data);
  if (cached) return cached.get(resourceId) ?? [];
  const entries = publicCredits(data);
  const games = new Map<string, Set<string>>();
  const counts = new Map<string, number>();
  const links = new Map<string, Link[]>();
  for (const entry of entries) {
    const queries: CreditQuery[] = [];
    if (entry.artist) {
      queries.push({ kind: "song", title: entry.songTitle ?? entry.title, artist: entry.artist });
      queries.push({ kind: "artist", name: entry.artist });
    }
    for (const name of entry.illustrators ?? []) queries.push({ kind: "illustrator", name });
    links.set(entry.resourceId, queries.map(query => {
      const path = creditPath(query);
      if (query.kind === "song") {
        const sources = games.get(path) ?? new Set<string>();
        sources.add(entry.game);
        games.set(path, sources);
        return { path, label: "跨游戏同曲", name: query.title, count: "" };
      }
      counts.set(path, (counts.get(path) ?? 0) + 1);
      return { path, label: query.kind === "artist" ? "曲师作品" : "画师作品", name: query.name, count: "" };
    }));
  }
  for (const [id, related] of links) {
    links.set(id, related.filter(link => {
      const gameCount = games.get(link.path)?.size;
      const total = gameCount ?? counts.get(link.path)!;
      link.count = gameCount ? `${total} 款游戏` : `${total} 项`;
      return total > 1;
    }));
  }
  cachedLinks.set(data, links);
  return links.get(resourceId) ?? [];
}
