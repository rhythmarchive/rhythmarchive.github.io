import type { PublicSearchCard, PublicSearchEntry } from "./types";

type CompactSearchEntry = Omit<PublicSearchEntry, "route" | "song"> & {
  route?: string;
  song?: true | NonNullable<PublicSearchEntry["song"]>;
};

function defaultRoute(id: string): string {
  return `/r/${encodeURIComponent(id)}/`;
}

// Preserve numeric keywords, distinct music credits and aliases. Names already
// covered by a higher-priority search field need not recur in the keyword list.
export function compactSearchEntry(entry: PublicSearchEntry, card: PublicSearchCard): CompactSearchEntry {
  const { route, song, keywords, ...fields } = entry;
  const names = new Set([entry.title, entry.artist, ...entry.titleAliases ?? [], ...entry.artistAliases ?? []]);
  const preview = card.image ?? card.fallback;
  return {
    ...fields,
    ...(route === defaultRoute(entry.resourceId) ? {} : { route }),
    ...(song ? { song: song.key === entry.resourceId && song.title === entry.title && song.artist === entry.artist ? true : song } : {}),
    keywords: keywords.filter((keyword) => !names.has(keyword)),
    ...(preview?.width && preview.height ? { width: preview.width, height: preview.height } : {}),
    ...(card.upscaled ? { upscaled: true } : {}),
  };
}

export function expandSearchEntry({ route, song, ...fields }: CompactSearchEntry): PublicSearchEntry {
  return {
    ...fields,
    route: route ?? defaultRoute(fields.resourceId),
    ...(song === true ? { song: { key: fields.resourceId, title: fields.title, ...(fields.artist ? { artist: fields.artist } : {}) } }
      : song ? { song } : {}),
  };
}

export function searchCardShard(entry: PublicSearchEntry): string {
  return `${entry.game}/${entry.category}.json`;
}

export type SearchIndex = CompactSearchEntry[];
