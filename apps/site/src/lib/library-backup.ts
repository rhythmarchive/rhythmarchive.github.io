import { FAVORITES_LIMIT, normalizeEntries, type LibraryEntry } from "./local-library";

const format = "rhythm-archive-favorites";
const fields = new Set(["id", "game", "category", "title", "at", "group", "variantId"]);
export const BACKUP_BYTES_LIMIT = 2 * 1024 * 1024;

// Only save the identity needed to look up current public cards. Never include
// history, download URLs, settings or any other local storage keys.
export function favoriteBackup(favorites: LibraryEntry[], now = Date.now()): string {
  return JSON.stringify({ format, version: 1, favorites: normalizeEntries(favorites, FAVORITES_LIMIT, 0, now) });
}

export function readFavoriteBackup(text: string, now = Date.now()): LibraryEntry[] {
  if (text.length > BACKUP_BYTES_LIMIT) throw new Error("文件过大，请选择本站导出的收藏备份。");
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error("无法解析文件，请选择本站导出的收藏备份。"); }
  if (!value || typeof value !== "object" || !("format" in value) || value.format !== format ||
      !("version" in value) || value.version !== 1 || !("favorites" in value) ||
      Object.keys(value).length !== 3 || !Array.isArray(value.favorites) || value.favorites.length > FAVORITES_LIMIT) {
    throw new Error("备份格式或版本不受支持，原有收藏已保留。");
  }
  return value.favorites.map((item: unknown) => {
    if (item && typeof item === "object" && Object.keys(item).every((key) => fields.has(key))) {
      const [entry] = normalizeEntries([item], 1, 0, now);
      if (entry && (!("group" in item) || entry.group !== undefined) &&
          (!("variantId" in item) || entry.variantId !== undefined)) return entry;
    }
    throw new Error("备份中有无效记录，未导入任何收藏。");
  });
}

export function planFavoriteMerge(existing: LibraryEntry[], incoming: LibraryEntry[]) {
  const seen = new Set(existing.map(({ id }) => id));
  const additions: LibraryEntry[] = [];
  let duplicates = 0;
  let overflow = 0;
  for (const entry of incoming) {
    if (seen.has(entry.id)) { duplicates++; continue; }
    seen.add(entry.id);
    if (existing.length + additions.length >= FAVORITES_LIMIT) { overflow++; continue; }
    additions.push(entry);
  }
  return { additions, duplicates, overflow };
}
