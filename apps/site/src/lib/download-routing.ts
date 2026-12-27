import { abortScope, throwIfAborted } from "./abort";
import { MAX_BATCH_BYTES } from "./batch";
import type { DownloadLineStatus } from "./download-line-check";
import { getDownloadLineMode, getDownloadLineRevision, type DownloadLine } from "./download-preference";
import { normalizeStatsApiUrl } from "./stats-client";

// A grant belongs to exactly one file or ZIP. Share only negative evidence,
// never a positive decision, across clicks in the current document.
const DECISION_MS = 800;
const MIRROR_PAUSE_MS = 120_000;
const SERVICE_PAUSE_MS = 30_000;
let avoidRosUntil = 0;
let avoidApiUntil = 0;
let declined: { bytes: number; until: number }[] = [];

export function reportProbeResult(ros: DownloadLineStatus): void {
  avoidRosUntil = ros === "reachable" ? 0 : Date.now() + MIRROR_PAUSE_MS;
}

export async function chooseAutomaticLine(bytes: number, signal: AbortSignal): Promise<DownloadLine> {
  return lineForTransfer(await chooseDownloadRoute(bytes, signal));
}

// A manual ROS choice stays fixed. A grant can fall back to R2 between queued transfers.
export type DownloadRoute = DownloadLine | "granted";

export function lineForTransfer(route: DownloadRoute): DownloadLine {
  if (route !== "granted") return route;
  return Date.now() < avoidRosUntil ? "r2" : "ros";
}

export async function chooseDownloadRoute(bytes: number, signal: AbortSignal, explicitAuto = false): Promise<DownloadRoute> {
  throwIfAborted(signal);
  const initial = getDownloadLineMode();
  if (!explicitAuto && initial !== "auto") return initial;
  const now = Date.now();
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > MAX_BATCH_BYTES ||
      now < Math.max(avoidRosUntil, avoidApiUntil)) return "r2";
  // A declined large ZIP must not block a later, smaller file.
  declined = declined.filter(entry => entry.until > now);
  if (declined.some(entry => bytes >= entry.bytes)) return "r2";
  const api = typeof document !== "undefined" && normalizeStatsApiUrl(document.documentElement?.dataset?.statsApiUrl);
  if (!api) return "r2";

  const revision = getDownloadLineRevision();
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
    throwIfAborted(deadline.signal);
    if (!result || typeof result !== "object" || !("line" in result) || (result.line !== "ros" && result.line !== "r2")) {
      throw new Error("Invalid download route");
    }
    granted = result.line === "ros";
    if (!granted) {
      // Only a newer, stricter refusal subsumes an earlier one.
      declined = declined.filter(entry => entry.bytes < bytes);
      declined.push({ bytes, until: Date.now() + SERVICE_PAUSE_MS });
    }
  } catch {
    throwIfAborted(signal);
    avoidApiUntil = Date.now() + SERVICE_PAUSE_MS;
  } finally {
    deadline.dispose();
  }
  throwIfAborted(signal);
  // A dialog choice beats an earlier preference, but not a later manual change.
  const current = getDownloadLineMode();
  if (current !== "auto" && getDownloadLineRevision() !== revision) return current;
  return granted ? "granted" : "r2";
}
