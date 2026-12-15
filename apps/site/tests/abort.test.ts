import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import test from "node:test";
import { abortScope, throwIfAborted } from "../src/lib/abort.js";

test("fallback cancellation forwards the first reason and detaches all listeners", t => {
  const original = Object.getOwnPropertyDescriptor(AbortSignal, "any")!;
  Reflect.deleteProperty(AbortSignal, "any");
  t.after(() => { Object.defineProperty(AbortSignal, "any", original); });
  const page = new AbortController();
  const task = new AbortController();
  const request = abortScope([page.signal, task.signal]);
  const stopped = new Error("cancelled");
  task.abort(stopped);
  assert.throws(() => throwIfAborted(request.signal), error => error === stopped);
  assert.equal(getEventListeners(page.signal, "abort").length, 0);
  assert.equal(getEventListeners(task.signal, "abort").length, 0);
  const preCancelled = abortScope([page.signal, task.signal], 1000);
  assert.equal(preCancelled.signal.reason, stopped);
  assert.equal(getEventListeners(page.signal, "abort").length, 0);

  const completed = abortScope([page.signal]);
  completed.dispose();
  page.abort();
  assert.equal(completed.signal.aborted, false);
});

test("timed requests detach page listeners on timeout or success without AbortSignal.timeout", async t => {
  const original = Object.getOwnPropertyDescriptor(AbortSignal, "timeout")!;
  Reflect.deleteProperty(AbortSignal, "timeout");
  t.after(() => { Object.defineProperty(AbortSignal, "timeout", original); });
  const page = new AbortController();
  const completed = abortScope([page.signal], 1);
  completed.dispose();
  const pending = abortScope([page.signal], 2);
  await new Promise<void>(resolve => pending.signal.addEventListener("abort", () => resolve(), { once: true }));
  assert.equal(pending.signal.reason.name, "TimeoutError");
  assert.equal(completed.signal.aborted, false);
  assert.equal(getEventListeners(page.signal, "abort").length, 0);
});
