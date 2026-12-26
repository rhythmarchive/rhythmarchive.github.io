import { normalizeSearchText } from "./search";
import type { LibraryEntry } from "./local-library";

// Match the dates and clocks in format-date.ts. All retained history (90 days)
// uses Beijing time, even when the device has a different local time zone.
export function historyCutoff(date: string): number {
  if (!/^\d{4}-\d\d-\d\d$/u.test(date)) return NaN;
  const day = Date.parse(date + "T00:00:00Z");
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date) return NaN;
  return Date.parse(date + "T00:00:00+08:00");
}

export type FavoriteFilters = { query: string; game: string; category: string; group: string; expanded?: boolean };
export function filterFavorites(entries: LibraryEntry[], filters: FavoriteFilters): LibraryEntry[] {
  const query = normalizeSearchText(filters.query);
  return entries.filter((entry) => (!filters.game || filters.game === entry.game) &&
    (!filters.category || filters.category === entry.category) &&
    (!filters.group || filters.group === (entry.group || "未分组")) &&
    (!query || normalizeSearchText(entry.title).includes(query)));
}

// A storage event for a history visit should only update the counter on the
// favorites tab. Compare the visible dataset, not the serialized storage key.
export function sameEntries(previous: LibraryEntry[], next: LibraryEntry[]): boolean {
  return previous.length === next.length && previous.every((entry, index) => {
    const other = next[index]!;
    return entry.id === other.id && entry.at === other.at && entry.title === other.title &&
      entry.game === other.game && entry.category === other.category &&
      entry.variantId === other.variantId && entry.group === other.group;
  });
}
