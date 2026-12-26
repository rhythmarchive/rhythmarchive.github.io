import { abortScope, throwIfAborted } from "./abort";
import { MAX_BATCH_BYTES } from "./batch";
import type { DownloadLineStatus } from "./download-line-check";
import { getDownloadLineMode, type DownloadLine } from "./download-preference";
import { normalizeStatsApiUrl } from "./stats-client";

// A grant belongs to exactly one file or ZIP. Share only negative evidence,
// never a positive decision, across clicks in the current document.
const DECISION_MS = 800;
const MIRROR_PAUSE_MS = 120_000;
const SERVICE_PAUSE_MS = 30_000;
let avoidRosUntil = 0;
let avoidApiUntil = 0;
let declined: { bytes: number; until: number } | undefined;

export function reportProbeResult(ros: DownloadLineStatus): void {
  avoidRosUntil = ros === "reachable" ? 0 : Date.now() + MIRROR_PAUSE_MS;
}

export async function chooseAutomaticLine(bytes: number, signal: AbortSignal): Promise<DownloadLine> {
  throwIfAborted(signal);
  const initial = getDownloadLineMode();
  if (initial !== "auto") return initial;
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > MAX_BATCH_BYTES ||
      Date.now() < Math.max(avoidRosUntil, avoidApiUntil)) return "r2";
  // A declined large ZIP must not block a later, smaller file.
  if (declined && Date.now() < declined.until && bytes >= declined.bytes) return "r2";
  const api = typeof document !== "undefined" && normalizeStatsApiUrl(document.documentElement?.dataset?.statsApiUrl);
  if (!api) return "r2";

  const deadline = abortScope([signal], DECISION_MS);
  let granted = false;
  try {
    // A simple CORS POST avoids a separate preflight. No object key, URL,
    // visitor identifier or client-supplied region is needed for admission.
    const response = await fetch(api + "/v1/download-route", {
      method: "POST", body: JSON.stringify({ bytes }), signal: deadline.signal,
      mode: "cors", credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw new Error("Download route unavailable");
    const result: unknown = await response.json();
    if (!deadline.signal.aborted && result && typeof result === "object" && "line" in result) {
      granted = result.line === "ros";
      if (result.line === "r2") declined = { bytes, until: Date.now() + SERVICE_PAUSE_MS };
    }
  } catch {
    throwIfAborted(signal);
    avoidApiUntil = Date.now() + SERVICE_PAUSE_MS;
  } finally {
    deadline.dispose();
  }
  throwIfAborted(signal);
  // A user or another tab may have changed the preference during the request.
  const current = getDownloadLineMode();
  if (current !== "auto") return current;
  return granted && Date.now() >= avoidRosUntil ? "ros" : "r2";
}
