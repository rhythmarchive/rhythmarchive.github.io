export type DownloadLine = "r2" | "ros";
export type DownloadLineMode = "auto" | DownloadLine;

export const downloadLineStorageKey = "rhythm-archive-download-line";
export const downloadLineChange = "rhythm-download-line-change";
export const downloadLineNames = { r2: "Cloudflare", ros: "雨云" } as const;

function normalizeMode(value: unknown): DownloadLineMode {
  return value === "r2" || value === "ros" ? value : "auto";
}

function savedMode(): DownloadLineMode {
  try { return normalizeMode(localStorage.getItem(downloadLineStorageKey)); }
  catch { return "auto"; }
}

let mode = savedMode();
let revision = 0;

export function getDownloadLineMode(): DownloadLineMode {
  return mode;
}

export function getDownloadLineRevision(): number {
  return revision;
}

export function getDownloadLine(): DownloadLine {
  // Synchronous callers (e.g. video playback) have no per-download grant.
  return mode === "auto" ? "r2" : mode;
}

export function setDownloadLine(value: unknown, persist = true): void {
  const next = normalizeMode(value);
  if (persist) {
    try { localStorage.setItem(downloadLineStorageKey, next); } catch { /* Session preference still works. */ }
  }
  if (next === mode) return;
  mode = next;
  revision++;
  announceChange();
}

function announceChange(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(downloadLineChange));
}
