import type { PublicSearchCard, PublicSearchEntry, PublicVariant } from "./types";

export type SearchEntry = PublicSearchEntry & {
  /** Distinct original width/height pairs, preferred first for older v3 clients. */
  dims?: [number, number, ...number[]];
};

type CompactSearchEntry = Omit<SearchEntry, "route" | "song"> & {
  route?: string;
  song?: true | NonNullable<PublicSearchEntry["song"]>;
};

function defaultRoute(id: string): string {
  return `/r/${encodeURIComponent(id)}/`;
}

type Size = { width?: number; height?: number };

function originalDimensions(original: Size | undefined, variants: readonly PublicVariant[]): SearchEntry["dims"] {
  let dims: SearchEntry["dims"];
  const seen = new Set<string>();
  function add(image?: Size) {
    const w = image?.width, h = image?.height;
    if (!w || !h || w < 0 || h < 0 || !Number.isSafeInteger(w) || !Number.isSafeInteger(h)) return;
    const key = w + "x" + h;
    if (seen.has(key)) return;
    seen.add(key);
    if (dims) dims.push(w, h);
    else dims = [w, h];
  }
  add(original);
  for (const variant of variants) {
    if (variant.originals?.length) variant.originals.forEach(add);
    else add(variant.original);
  }
  return dims;
}

// Preserve numeric keywords, distinct music credits and aliases. Names already
// covered by a higher-priority search field need not recur in the keyword list.
export function compactSearchEntry(entry: PublicSearchEntry, card: PublicSearchCard, original?: Size, variants: readonly PublicVariant[] = []): CompactSearchEntry {
  const { route, song, keywords, ...fields } = entry;
  const names = new Set([entry.title, entry.artist, ...entry.titleAliases ?? [], ...entry.artistAliases ?? []]);
  const preview = card.image ?? card.fallback;
  const dims = entry.category === "video" ? undefined : originalDimensions(original, variants);
  return {
    ...fields,
    ...(route === defaultRoute(entry.resourceId) ? {} : { route }),
    ...(song ? { song: song.key === entry.resourceId && song.title === entry.title && song.artist === entry.artist ? true : song } : {}),
    keywords: keywords.filter((keyword) => !names.has(keyword)),
    ...(preview?.width && preview.height ? { width: preview.width, height: preview.height } : {}),
    ...(dims ? { dims } : {}),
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
