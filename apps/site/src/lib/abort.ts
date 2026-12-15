// Scope cancellation to one operation. A successful request must detach from
// long-lived page signals too, not only when the page eventually aborts.
export function abortScope(signals: readonly AbortSignal[], timeoutMs?: number) {
  const cleanup: Array<() => void> = [];
  const dispose = () => {
    for (const remove of cleanup.splice(0)) remove();
  };
  if (typeof AbortSignal.any === "function" && timeoutMs === undefined) {
    return { signal: AbortSignal.any([...signals]), dispose };
  }
  const controller = new AbortController();
  for (const signal of signals) {
    const abort = () => { dispose(); controller.abort(signal.reason); };
    if (signal.aborted) { abort(); break; }
    signal.addEventListener("abort", abort, { once: true });
    cleanup.push(() => signal.removeEventListener("abort", abort));
  }
  if (timeoutMs !== undefined && !controller.signal.aborted) {
    const timer = setTimeout(() => {
      dispose();
      controller.abort(new DOMException("Request timed out", "TimeoutError"));
    }, timeoutMs);
    cleanup.push(() => clearTimeout(timer));
  }
  return { signal: controller.signal, dispose };
}

export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw signal.reason ?? new DOMException("Cancelled", "AbortError");
}
