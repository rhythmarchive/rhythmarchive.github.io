import { abortScope, throwIfAborted } from "./abort";
import { getDownloadLine, type DownloadLine } from "./download-preference";
import { reportProbeResult } from "./download-routing";
import { DownloadHttpError } from "./resource-reports-client";

export const r2DownloadHost = "dl.rhythmarchive.top";
const DOWNLOAD_IDLE_MS = 15_000;

export class DownloadTimeoutError extends TypeError {}

// A 2xx response can still lack the resource. Retry a mirror, but never open
// the same empty URL directly as we might for a network error.
class EmptyDownloadError extends Error {}

function requireContent(blob: Blob | null): Blob {
  if (!blob?.size) throw new EmptyDownloadError("empty download body");
  return blob;
}

export function downloadLineOf(url: string): DownloadLine {
  return new URL(url).hostname === r2DownloadHost ? "r2" : "ros";
}

// A projected pair is R2 followed by its ROS mirror. A single URL stands alone.
export function orderDownloadSources(url: string, mirror: string | undefined, line = getDownloadLine()): [string, string?] {
  if (!mirror || mirror === url) return [url];
  return line === "ros" ? [mirror, url] : [url, mirror];
}

async function withDownloadAttempt<T>(
  signal: AbortSignal,
  run: (signal: AbortSignal, onActivity: () => void) => Promise<T>,
): Promise<T> {
  throwIfAborted(signal);
  const attempt = new AbortController();
  const { signal: attemptSignal, dispose } = abortScope([signal, attempt.signal]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onActivity = () => {
    clearTimeout(timer);
    timer = setTimeout(() => attempt.abort(new DownloadTimeoutError("download stalled")), DOWNLOAD_IDLE_MS);
  };
  try {
    onActivity();
    const data = await run(attemptSignal, onActivity);
    throwIfAborted(attemptSignal);
    return data;
  } catch (error) {
    // Stop unread bodies as well as readers that failed a local size check.
    attempt.abort();
    throwIfAborted(signal);
    if (attempt.signal.reason instanceof DownloadTimeoutError) throw attempt.signal.reason;
    throw error;
  } finally {
    dispose();
    clearTimeout(timer);
  }
}

export function readDownloadResponse<T>(
  url: string,
  signal: AbortSignal,
  read: (response: Response, onActivity: () => void) => Promise<T>,
): Promise<T> {
  return withDownloadAttempt(signal, async (attemptSignal, onActivity) => {
    const response = await fetch(url, { credentials: "omit", referrerPolicy: "strict-origin-when-cross-origin", signal: attemptSignal });
    if (!response.ok) throw new DownloadHttpError(response.status);
    onActivity();
    return read(response, onActivity);
  });
}

export function monitorDownloadBody(response: Response, onBytes: (size: number) => void): Response {
  if (!response.body) return response;
  const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, stream) {
      if (chunk.byteLength) onBytes(chunk.byteLength);
      stream.enqueue(chunk);
    },
  }));
  // Expose only the body and its media type to the downstream consumer.
  return new Response(body, { headers: { "Content-Type": response.headers.get("Content-Type") ?? "" } });
}

export async function readDownload<T>(
  primary: string,
  backup: string | undefined,
  signal: AbortSignal,
  read: (url: string, signal: AbortSignal) => Promise<T>,
): Promise<{ data: T; source: DownloadLine; automatic: boolean }> {
  throwIfAborted(signal);
  try {
    return { data: await read(primary, signal), source: downloadLineOf(primary), automatic: false };
  } catch (error) {
    throwIfAborted(signal);
    if (!backup || backup === primary ||
        !(error instanceof TypeError || error instanceof DownloadHttpError || error instanceof EmptyDownloadError)) throw error;
    // A missing object need not imply that the entire mirror is down.
    const unavailable = error instanceof DownloadHttpError
      ? error.status === 403 || error.status === 429 || error.status >= 500
      : error instanceof TypeError;
    if (unavailable && downloadLineOf(primary) === "ros") reportProbeResult("unavailable");
    return { data: await read(backup, signal), source: downloadLineOf(backup), automatic: true };
  }
}

export function readDownloadBlob(
  url: string,
  signal: AbortSignal,
  onBytes?: (delta: number) => void,
  onLength?: (length: number) => void,
): Promise<Blob> {
  // Resource files use separate CDN origins. XHR omits cross-origin credentials
  // and follows the page's default strict-origin-when-cross-origin policy.
  if (typeof XMLHttpRequest === "undefined" || new URL(url, location.href).origin === location.origin) {
    return readDownloadResponse(url, signal, (response, onActivity) => {
      onLength?.(Number(response.headers.get("Content-Length")));
      return monitorDownloadBody(response, size => { onActivity(); onBytes?.(size); }).blob().then(requireContent);
    });
  }
  return withDownloadAttempt(signal, (attemptSignal, onActivity) => new Promise<Blob>((resolve, reject) => {
    // Native progress events let the browser own the Blob, with no JS byte queue.
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url);
    xhr.withCredentials = false;
    xhr.responseType = "blob";
    let received = 0;
    const abort = () => xhr.abort();
    const cleanup = () => attemptSignal.removeEventListener("abort", abort);
    const fail = (error: unknown) => { cleanup(); reject(error); xhr.abort(); };
    const receive = (total: number) => {
      if (total > received) {
        onActivity();
        onBytes?.(total - received);
        received = total;
      }
    };
    xhr.onreadystatechange = () => {
      if (xhr.readyState !== XMLHttpRequest.HEADERS_RECEIVED) return;
      onActivity();
      try {
        if (xhr.status < 200 || xhr.status >= 300) throw new DownloadHttpError(xhr.status);
        onLength?.(Number(xhr.getResponseHeader("Content-Length")));
      } catch (error) { fail(error); }
    };
    xhr.onprogress = (event) => {
      try { receive(event.loaded); } catch (error) { fail(error); }
    };
    xhr.onload = () => {
      try {
        const blob = requireContent(xhr.response);
        receive(blob.size);
        cleanup();
        resolve(blob);
      } catch (error) { fail(error); }
    };
    xhr.onerror = () => fail(new TypeError("download request failed"));
    xhr.onabort = () => { cleanup(); reject(attemptSignal.reason); };
    attemptSignal.addEventListener("abort", abort, { once: true });
    try { xhr.send(); } catch (error) { fail(error); }
  }));
}
