export type DownloadLine = "r2" | "ros";
export type DownloadLineMode = "auto" | DownloadLine;

export const downloadLineStorageKey = "rhythm-archive-download-line";
export const downloadLineChange = "rhythm-download-line-change";
export const downloadLineNames = { r2: "Cloudflare R2", ros: "RainYun ROS" } as const;

function normalizeMode(value: unknown): DownloadLineMode {
  return value === "r2" || value === "ros" ? value : "auto";
}

function savedMode(): DownloadLineMode {
  try { return normalizeMode(localStorage.getItem(downloadLineStorageKey)); }
  catch { return "auto"; }
}

let mode = savedMode();
let automaticLine: DownloadLine = "r2";

export function getDownloadLineMode(): DownloadLineMode {
  return mode;
}

export function getDownloadLine(): DownloadLine {
  return mode === "auto" ? automaticLine : mode;
}

export function setDownloadLine(value: unknown, persist = true): void {
  const next = normalizeMode(value);
  if (persist) {
    try { localStorage.setItem(downloadLineStorageKey, next); } catch { /* Session preference still works. */ }
  }
  if (next === mode) return;
  mode = next;
  announceChange();
}

export function setAutomaticDownloadLine(line: DownloadLine): void {
  if (line === automaticLine) return;
  automaticLine = line;
  if (mode === "auto") announceChange();
}

function announceChange(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(downloadLineChange));
}
