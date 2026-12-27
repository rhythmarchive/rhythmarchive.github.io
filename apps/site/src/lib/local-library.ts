// Store identity only: current previews and downloads always come from public data.
export const LIBRARY_KEY = "rhythm-archive-library-v1";
export const LIBRARY_CHANGE = "rhythm-library-change";
const STORAGE_LIMIT = 500_000;
export const GROUP_NAME_LIMIT = 24;
export const FAVORITES_LIMIT = 500;
export const HISTORY_LIMIT = 200;
export const HISTORY_MAX_AGE = 90 * 24 * 60 * 60 * 1000;
export type LibraryTab = "favorites" | "history";
export type LibraryEntry = { id: string; game: string; category: string; title: string; at: number; group?: string; variantId?: string };
export type LibraryData = { version: 1; favorites: LibraryEntry[]; history: LibraryEntry[] };
export type HistoryFilter = { before?: number; game?: string };
export function matchesHistoryFilter(entry: LibraryEntry, filter: HistoryFilter): boolean {
  // An empty or invalid filter must never turn a scoped deletion into clear-all.
  if (!filter.game && filter.before === undefined) return false;
  if (filter.before !== undefined && (!Number.isFinite(filter.before) || entry.at >= filter.before)) return false;
  return !filter.game || entry.game === filter.game;
}
type StorageAccess = () => Pick<Storage, "getItem" | "setItem">;
const empty = (): LibraryData => ({ version: 1, favorites: [], history: [] });

export function validGroupName(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= GROUP_NAME_LIMIT &&
    value.trim() === value && !/[\p{Cc}\p{Bidi_Control}]/u.test(value) && value !== "未分组" && value !== "全部分组";
}

export function normalizeEntries(value: unknown, limit: number, since = 0, now = Date.now()): LibraryEntry[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.filter((entry): entry is LibraryEntry => {
    if (!entry || typeof entry !== "object") return false;
    return typeof entry.id === "string" && /^[a-zA-Z0-9_-]{1,100}$/u.test(entry.id)
      && typeof entry.game === "string" && /^[a-z0-9-]{1,50}$/u.test(entry.game)
      && typeof entry.category === "string" && /^[a-z0-9-]{1,50}$/u.test(entry.category)
      && typeof entry.title === "string" && entry.title.length <= 240
      && Number.isSafeInteger(entry.at) && entry.at > 0 && entry.at >= since && entry.at <= now;
  }).sort((a, b) => b.at - a.at).filter((entry) => {
    if (seen.has(entry.id)) return false;
    seen.add(entry.id);
    return true;
  }).slice(0, limit).map(({ id, game, category, title, at, variantId, group }) => ({
    id, game, category, title, at,
    ...(typeof variantId === "string" && /^[a-zA-Z0-9_-]{1,100}$/u.test(variantId) ? { variantId } : {}),
    ...(validGroupName(group) ? { group } : {}),
  }));
}

export function createLocalLibrary(access: StorageAccess = () => localStorage, clock = Date.now) {
  function read(): { data: LibraryData; warning: string; writable: boolean } {
    try {
      const raw = access().getItem(LIBRARY_KEY);
      if (!raw) return { data: empty(), warning: "", writable: true };
      if (raw.length > STORAGE_LIMIT) return { data: empty(), warning: "记录过大，无法读取。", writable: false };
      let value;
      try { value = JSON.parse(raw); }
      catch { return { data: empty(), warning: "记录已损坏，添加收藏或浏览资源后将重新保存。", writable: true }; }
      if (!value || value.version !== 1) return { data: empty(), warning: "记录版本暂不支持。", writable: false };
      if (!Array.isArray(value.favorites) || !Array.isArray(value.history)) return { data: empty(), warning: "记录已损坏，添加收藏或浏览资源后将重新保存。", writable: true };
      const now = clock();
      return { data: { version: 1, favorites: normalizeEntries(value.favorites, FAVORITES_LIMIT, 0, now), history: normalizeEntries(value.history, HISTORY_LIMIT, now - HISTORY_MAX_AGE, now) }, warning: "", writable: true };
    } catch { return { data: empty(), warning: "收藏与浏览历史暂不可用。", writable: false }; }
  }
  function change(kind: LibraryTab, edit: (data: LibraryData) => string | void): string {
    const state = read();
    if (!state.writable) return state.warning;
    const warning = edit(state.data);
    if (warning) return warning;
    const serialized = JSON.stringify(state.data);
    if (serialized.length > STORAGE_LIMIT) return "记录过大，未保存此次更改。";
    try { access().setItem(LIBRARY_KEY, serialized); }
    catch { return "保存失败，请稍后重试。"; }
    // The browser only emits storage events in other documents.
    globalThis.window?.dispatchEvent?.(new CustomEvent(LIBRARY_CHANGE, { detail: { kind } }));
    return "";
  }
  return {
    read,
    visit: (entry: Omit<LibraryEntry, "at">) => change("history", (data) => {
      data.history = normalizeEntries([{ ...entry, at: clock() }, ...data.history.filter((item) => item.id !== entry.id)], HISTORY_LIMIT, clock() - HISTORY_MAX_AGE, clock());
    }),
    toggleFavorite: (entry: Omit<LibraryEntry, "at">) => change("favorites", (data) => {
      if (data.favorites.some((item) => item.id === entry.id)) data.favorites = data.favorites.filter((item) => item.id !== entry.id);
      else {
        if (data.favorites.length >= FAVORITES_LIMIT) return `最多收藏 ${FAVORITES_LIMIT} 项，请先移除部分收藏。`;
        data.favorites = normalizeEntries([{ ...entry, at: clock() }, ...data.favorites], FAVORITES_LIMIT, 0, clock());
      }
    }),
    setFavoriteGroup: (id: string, name: string) => change("favorites", (data) => {
      const target = data.favorites.find((item) => item.id === id);
      if (!target) return "这项收藏已移除。";
      if (!name) delete target.group;
      else if (validGroupName(name)) target.group = name;
      else return "分组名称无效，请换一个。";
    }),
    addFavorites: (additions: LibraryEntry[]) => change("favorites", (data) => {
      // Re-check after confirmation. A concurrent edit must never replace a
      // saved group or push an older favorite out of the collection.
      const combined = [...data.favorites, ...additions];
      const merged = normalizeEntries(combined, FAVORITES_LIMIT, 0, clock());
      if (combined.length !== merged.length) return "收藏已发生变化，请重新导入。";
      data.favorites = merged;
    }),
    remove: (tab: LibraryTab, id: string) => change(tab, (data) => { data[tab] = data[tab].filter((item) => item.id !== id); }),
    removeHistory: (confirmed: readonly LibraryEntry[]) => change("history", (data) => {
      // A revisit replaces the previous visit under the same resource ID.
      const visits = new Map(confirmed.map(entry => [entry.id, entry]));
      data.history = data.history.filter(entry => {
        const old = visits.get(entry.id);
        return !old || old.at !== entry.at || old.variantId !== entry.variantId || old.game !== entry.game;
      });
    }),
  };
}
