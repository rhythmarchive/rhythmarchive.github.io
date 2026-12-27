export const DOWNLOAD_HISTORY_KEY = "rhythm-archive-download-history-v1";
export const DOWNLOAD_HISTORY_LIMIT = 100;
type FileIdentity = { id: string; title: string };
type DownloadEntry = FileIdentity & { at: number; zip: boolean };
type StorageAccess = () => Pick<Storage, "getItem" | "setItem" | "removeItem">;

function validIdentity(entry: FileIdentity): boolean {
  return typeof entry.id === "string" && /^[a-zA-Z0-9_-]{1,100}$/u.test(entry.id) &&
    typeof entry.title === "string" && entry.title.length > 0 && entry.title.length <= 240 &&
    !/https?:\/\//iu.test(entry.title);
}

// This key is independent of favorites and viewing history. Reads happen only
// when the visitor opens the list or an actual download has been handed off.
export function createDownloadHistory(access: StorageAccess = () => localStorage) {
  function read(): DownloadEntry[] | null {
    try {
      const raw = access().getItem(DOWNLOAD_HISTORY_KEY);
      if (!raw) return [];
      if (raw.length > 200_000) return null;
      const items = JSON.parse(raw);
      if (!Array.isArray(items) || items.length > DOWNLOAD_HISTORY_LIMIT) return null;
      return items.filter((entry): entry is DownloadEntry =>
        entry && validIdentity(entry) && Number.isSafeInteger(entry.at) && entry.at > 0 &&
        entry.at <= Date.now() && typeof entry.zip === "boolean"
      ).map(({ id, title, at, zip }) => ({ id, title, at, zip }));
    } catch { return null; }
  }
  return {
    read,
    record(files: FileIdentity[], zip: boolean) {
      try {
        const previous = read();
        if (!previous) return;
        const at = Date.now();
        const current = files.map(({ id, title }) => ({ id, title: title.slice(0, 240), at, zip })).filter(validIdentity);
        if (current.length) access().setItem(DOWNLOAD_HISTORY_KEY, JSON.stringify([...current, ...previous].slice(0, DOWNLOAD_HISTORY_LIMIT)));
      } catch { /* Storage restrictions must never affect downloads or counters. */ }
    },
    clear(): boolean {
      try { access().removeItem(DOWNLOAD_HISTORY_KEY); return true; }
      catch { return false; }
    },
  };
}
