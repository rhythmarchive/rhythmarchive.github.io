import type { PublicSearchEntry } from "./types";
import type { GalleryCard } from "./gallery-projection";
import { GAME_CONFIG, type GameId } from "./game-config";

const naturalTextCollators = new Map<string, Intl.Collator>([
  ["zh-CN", new Intl.Collator("zh-CN", { numeric: true, sensitivity: "variant" })],
]);

// Sorting compares the same titles hundreds of times; the result is pure, so a
// bounded cache removes most of that cost without holding the whole catalog.
const normalizedCache = new Map<string, string>();

export function normalizeSearchText(value: string): string {
  const cached = normalizedCache.get(value);
  if (cached !== undefined) return cached;
  const normalized = value
    .normalize("NFKC")
    .toLocaleLowerCase("zh-CN")
    .trim()
    .replace(/[\u2010-\u2015\u2212]/gu, "-")
    .replace(/[\u3001\u3002，。！？；：、“”‘’（）【】《》]/gu, " ")
    .replace(/[\s_-]+/gu, " ")
    .trim();
  if (normalizedCache.size >= 8192) normalizedCache.clear();
  normalizedCache.set(value, normalized);
  return normalized;
}

export function compareNaturalText(left: string, right: string, locale = "zh-CN"): number {
  let collator = naturalTextCollators.get(locale);
  if (!collator) {
    collator = new Intl.Collator(locale, { numeric: true, sensitivity: "variant" });
    naturalTextCollators.set(locale, collator);
  }
  return collator.compare(normalizeSearchText(left), normalizeSearchText(right));
}

export function splitSearchQuery(value: string): string[] {
  return normalizeSearchText(value).split(" ").filter(Boolean);
}

export function foldSearchName(value: string): string {
  return normalizeSearchText(value).replace(/[^\p{L}\p{N}]/gu, "");
}

// Galleries retain their own ordering, metadata and grouping. A query may span
// several fields just as it does in the resource library. Never strip symbols
// from arbitrary metadata (e.g. a chart constant or a version).
export function matchesGalleryCardQuery(query: string, card: GalleryCard): boolean {
  return matchesGalleryQuery(query,
    [card.displayTitle, card.artist ?? "", ...(card.searchAliases ?? [])],
    [card.subtitle ?? "", ...(card.searchTerms ?? []), ...(card.badges ?? []), ...Object.values(card.facets ?? {}).flat(), ...Object.values(card.metadata).map(String)],
  );
}

export function matchesGalleryQuery(query: string, names: string[], metadata: string[]): boolean {
  const terms = splitSearchQuery(query);
  if (!terms.length) return true;
  const all = [...names, ...metadata].map(normalizeSearchText);
  const missing = terms.filter(term => !all.some(value => value.includes(term)));
  if (!missing.length) return true;
  const folded = foldSearchName(query);
  if (folded.length < 3) return false;
  const foldedNames = names.map(foldSearchName);
  return foldedNames.includes(folded) || missing.every(term => {
    const compact = foldSearchName(term);
    return compact.length >= 3 && foldedNames.includes(compact);
  });
}

type SearchFields = { title: string; titles: string[]; artists: string[]; musicArtists: string[]; foldedTitles: string[]; foldedArtists: string[]; keywords: string[] };
const searchFields = new WeakMap<PublicSearchEntry, SearchFields>();

export type SearchIdentity = { field: "artist" } | { field: "song"; songGame: GameId; credit: string };
export type SearchScope = { game?: string; category?: string; hasImageFilter?: boolean } & (SearchIdentity | { field?: undefined });
export function rankSearchEntries(entries: PublicSearchEntry[], query: string, scope: SearchScope = {}): PublicSearchEntry[] {
  const terms = splitSearchQuery(query);
  const normalizedQuery = normalizeSearchText(query);
  const foldedQuery = foldSearchName(query);
  if (terms.length === 0 && !scope.game && !scope.category && !scope.hasImageFilter && scope.field !== "song") return [];
  if (terms.length === 0 && query.trim() && scope.field !== "song") return [];

  const scored = entries.flatMap((entry) => {
    if ((scope.game && scope.game !== entry.game) || (scope.category && scope.category !== entry.category)) return [];
    if (scope.field === "song") {
      // Only public names are present in the suggestions file. Preserve every
      // jacket of the chosen work, including difficulty-specific artwork.
      const song = entry.song;
      return song && entry.category === "jacket" && entry.game === scope.songGame
        && song.title.trim() === query.trim() && (song.artist ?? "") === scope.credit
        ? [{ entry, score: 1 }] : [];
    }
    let fields = searchFields.get(entry);
    if (!fields) {
      const game = GAME_CONFIG[entry.game];
      const titles = [entry.title, ...(entry.titleAliases ?? [])].map(normalizeSearchText);
      const artists = [entry.artist ?? "", ...(entry.artistAliases ?? [])].map(normalizeSearchText).filter(Boolean);
      const musicArtists = entry.song?.artist ? [entry.song.artist, ...(entry.artistAliases ?? [])].map(normalizeSearchText) : [];
      fields = { title: titles[0]!, titles, artists, musicArtists,
        foldedTitles: titles.map(foldSearchName), foldedArtists: artists.map(foldSearchName),
        keywords: [...entry.keywords, entry.game, game.displayName, ...(game.englishName ? [game.englishName] : []),
          ...(game.searchAliases ?? []), entry.category, entry.categoryLabel].map(normalizeSearchText) };
      searchFields.set(entry, fields);
    }
    // An explicit composer choice matches that complete public credit or a known
    // alias, never an illustrator, title occurrence or an inferred collaborator.
    const score = scope.field === "artist"
      ? fields.musicArtists.some(name => name === normalizedQuery || foldedQuery.length >= 3 && foldSearchName(name) === foldedQuery) ? 1 : 0
      : terms.length ? scoreEntry(fields, normalizedQuery, foldedQuery, terms) : 1;
    return score === 0 ? [] : [{ entry, score }];
  });

  return scored
    .sort((a, b) => b.score - a.score || compareNaturalText(a.entry.title, b.entry.title) || a.entry.resourceId.localeCompare(b.entry.resourceId))
    .map(({ entry }) => entry);
}

function scoreEntry(fields: SearchFields, query: string, folded: string, terms: string[]): number {
  const { title, titles, artists, keywords } = fields;
  if (title === query) return 10_000;
  if (titles.includes(query)) return 9_000;
  if (folded.length >= 3 && fields.foldedTitles.includes(folded)) return 8_000;
  const foldedArtistScore = folded.length >= 3 && fields.foldedArtists.includes(folded) ? 300 * terms.length : 0;
  let total = 0;
  for (const term of terms) {
    if (title === term) total += 1000;
    else if (title.startsWith(term)) total += 700;
    else if (title.includes(term)) total += 500;
    else if (titles.some(name => name.startsWith(term))) total += 650;
    else if (titles.some(name => name.includes(term))) total += 450;
    else if (artists.some(name => name.includes(term))) total += 300;
    else if (keywords.some((keyword) => keyword.includes(term))) total += 100;
    else {
      const compact = foldSearchName(term);
      if (compact.length >= 3 && fields.foldedTitles.includes(compact)) total += 450;
      else if (compact.length >= 3 && fields.foldedArtists.includes(compact)) total += 300;
      else return foldedArtistScore;
    }
  }
  return Math.max(total, foldedArtistScore);
}
