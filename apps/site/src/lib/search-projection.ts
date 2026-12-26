import type { PublicSearchCard, PublicSearchEntry } from "./types";

export type SearchEntry = PublicSearchEntry & {
  /** Original size, independent of the preview width/height used to frame cards. */
  dims?: [number, number];
};

type CompactSearchEntry = Omit<SearchEntry, "route" | "song"> & {
  route?: string;
  song?: true | NonNullable<PublicSearchEntry["song"]>;
};

function defaultRoute(id: string): string {
  return `/r/${encodeURIComponent(id)}/`;
}

// Preserve numeric keywords, distinct music credits and aliases. Names already
// covered by a higher-priority search field need not recur in the keyword list.
export function compactSearchEntry(entry: PublicSearchEntry, card: PublicSearchCard, original?: { width?: number; height?: number }): CompactSearchEntry {
  const { route, song, keywords, ...fields } = entry;
  const names = new Set([entry.title, entry.artist, ...entry.titleAliases ?? [], ...entry.artistAliases ?? []]);
  const preview = card.image ?? card.fallback;
  return {
    ...fields,
    ...(route === defaultRoute(entry.resourceId) ? {} : { route }),
    ...(song ? { song: song.key === entry.resourceId && song.title === entry.title && song.artist === entry.artist ? true : song } : {}),
    keywords: keywords.filter((keyword) => !names.has(keyword)),
    ...(preview?.width && preview.height ? { width: preview.width, height: preview.height } : {}),
    ...(entry.category !== "video" && original?.width && original.height
      && [original.width, original.height].every(value => value > 0 && Number.isSafeInteger(value))
      ? { dims: [original.width, original.height] as [number, number] } : {}),
    ...(card.upscaled ? { upscaled: true } : {}),
  };
}

export function expandSearchEntry({ route, song, ...fields }: CompactSearchEntry): SearchEntry {
  return {
    ...fields,
    route: route ?? defaultRoute(fields.resourceId),
    ...(song === true ? { song: { key: fields.resourceId, title: fields.title, ...(fields.artist ? { artist: fields.artist } : {}) } }
      : song ? { song } : {}),
  };
}

export function searchCardShard(entry: Pick<PublicSearchEntry, "game" | "category">): string {
  return `${entry.game}/${entry.category}.json`;
}

export type SearchIndex = CompactSearchEntry[];

// Pages opened before search-index-v2 crash on a game outside their bundled config.
// This list is closed: later games never join it, so onboarding one needs no edit here.
const SEARCH_V1_GAMES: ReadonlySet<string> = new Set(["arcaea", "phigros", "rizline", "infalsus", "rotaeno", "paradigm-reboot", "orzmic", "dynamix", "milthm"]);

export function searchIndexV1(entries: readonly PublicSearchEntry[]): PublicSearchEntry[] {
  return entries.filter((entry) => SEARCH_V1_GAMES.has(entry.game));
}
