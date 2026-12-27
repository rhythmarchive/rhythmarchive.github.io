import { isKnownGame } from "./game-config";
import type { SearchEntry } from "./search-projection";
import { foldSearchName, type SearchIdentity } from "./search";

export function readSearchIdentity(params: URLSearchParams): SearchIdentity | undefined {
  const field = params.get("field");
  if (!params.get("q")?.trim()) return;
  if (field === "artist") return { field };
  const songGame = params.get("songGame") ?? "";
  const credit = params.get("credit");
  if (field === "song" && isKnownGame(songGame) && credit !== null) return { field, songGame, credit };
}

export function identityForScope(identity: SearchIdentity | undefined, game?: string, category?: string): SearchIdentity | undefined {
  // Only a specific song belongs to one game's jacket category. Keep a selected
  // credit active even when a narrower category currently contains no matches.
  if (identity?.field === "song" && (category && category !== "jacket" || game && game !== identity.songGame)) return;
  return identity;
}

export const IMAGE_SHAPES = [
  { value: "landscape", label: "横图" },
  { value: "portrait", label: "竖图" },
  { value: "square", label: "正方形" },
  { value: "16x9", label: "约 16∶9" },
  { value: "9x16", label: "约 9∶16" },
];
export const IMAGE_LENGTHS = [512, 1024, 1920, 2560, 3840];

export function matchesOriginalSize(entry: SearchEntry, shape: string, minEdge: number): boolean {
  if (!shape && !minEdge) return true;
  if (!entry.dims) return false;
  for (let i = 0; i + 1 < entry.dims.length; i += 2) {
    if (matchesDimensions(entry.dims[i]!, entry.dims[i + 1]!, shape, minEdge)) return true;
  }
  return false;
}

function matchesDimensions(w: number, h: number, shape: string, minEdge: number): boolean {
  if (!(w > 0 && h > 0) || Math.max(w, h) < minEdge) return false;
  if (shape === "square") return w === h;
  if (shape === "landscape") return w > h;
  if (shape === "portrait") return h > w;
  if (shape === "16x9") return Math.abs(w / h * 9 / 16 - 1) <= .01;
  if (shape === "9x16") return Math.abs(h / w * 9 / 16 - 1) <= .01;
  return !shape;
}

// Only used after a miss. Keep the edit window bounded even for pasted queries.
function closeTitle(query: string[], name: string, limit: number): number {
  if (name.length > (query.length + limit) * 2 || name.length < query.length - limit) return Infinity;
  const letters = [...name];
  if (Math.abs(letters.length - query.length) > limit) return Infinity;
  const row = Array.from({ length: letters.length + 1 }, (_, index) => index);
  for (const [i, letter] of query.entries()) {
    let diagonal = row[0]!;
    let best = row[0] = i + 1;
    for (let j = 1; j <= letters.length; j++) {
      const prev = row[j]!;
      row[j] = Math.min(row[j - 1]! + 1, prev + 1, diagonal + Number(letter !== letters[j - 1]));
      best = Math.min(best, row[j]!);
      diagonal = prev;
    }
    if (best > limit) return Infinity;
  }
  return row[letters.length]!;
}

/** Use only already loaded titles in scope. Never fetch preview shards for alternatives. */
export function alternativeTitles(entries: SearchEntry[], value: string): string[] {
  if (value.length > 128) return [];
  const query = [...foldSearchName(value)];
  if (query.length < 3 || query.length > 48) return [];
  const limit = query.length >= 7 ? 2 : 1;
  const choices = new Map<string, { title: string; score: number }>();
  for (const entry of entries) {
    for (const name of [entry.title, ...entry.titleAliases ?? []]) {
      const distance = closeTitle(query, foldSearchName(name), limit);
      if (distance > limit) continue;
      const key = foldSearchName(entry.title) || entry.title;
      const score = distance * 2 + Number(entry.category !== "jacket");
      if (score < (choices.get(key)?.score ?? Infinity)) choices.set(key, { title: entry.title, score });
    }
  }
  return [...choices.values()].sort((a, b) => a.score - b.score).slice(0, 3).map(choice => choice.title);
}
