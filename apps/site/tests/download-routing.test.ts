import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { MAX_BATCH_BYTES } from "../src/lib/batch";
import { setDownloadLine } from "../src/lib/download-preference";
import { chooseAutomaticLine, chooseDownloadRoute, lineForTransfer, reportProbeResult } from "../src/lib/download-routing";
import { readDownload } from "../src/lib/download-source";
import { DownloadHttpError } from "../src/lib/resource-reports-client";

const choose = (bytes: number) => chooseAutomaticLine(bytes, new AbortController().signal);
const grant = async () => Response.json({ line: "ros" });
let day = 0;

function setup(t: TestContext) {
  // Start after all previous cooldowns, without a test-only reset in the client.
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: ++day * 86_400_000 });
  const dataset = { statsApiUrl: "https://api.test/site/" };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: { dataset } } });
  t.after(() => {
    setDownloadLine("auto", false);
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  });
  const fetch = t.mock.method(globalThis, "fetch", grant);
  return { dataset, fetch: fetch.mock };
}

test("a grant covers exactly one download and shares only its byte count", async t => {
  const { fetch } = setup(t);
  assert.deepEqual(await Promise.all([choose(1), choose(1)]), ["ros", "ros"]);
  assert.equal(await choose(1), "ros");
  assert.equal(fetch.callCount(), 3);
  for (const { arguments: [input, init] } of fetch.calls) {
    assert.equal(input, "https://api.test/site/v1/download-route");
    const { signal, ...options } = init!;
    assert.ok(signal instanceof AbortSignal);
    assert.deepEqual(options, {
      method: "POST", body: '{"bytes":1}', credentials: "omit", mode: "cors",
      redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
    });
  }
});

test("missing or invalid configuration and out-of-range sizes never trigger a request", async t => {
  const { dataset, fetch } = setup(t);
  for (const bytes of [-1, 0, 0.01, NaN, Infinity, MAX_BATCH_BYTES + 1]) assert.equal(await choose(bytes), "r2");
  for (const value of ["", " ", "not a URL", "file:///path"]) {
    dataset.statsApiUrl = value;
    assert.equal(await choose(42), "r2");
  }
  Reflect.deleteProperty(globalThis, "document");
  assert.equal(await choose(42), "r2");
  assert.equal(fetch.callCount(), 0);
});

test("a refusal suppresses equal and larger files for 30 seconds but allows smaller files", async t => {
  const { fetch } = setup(t);
  fetch.mockImplementationOnce(async () => Response.json({ line: "r2" }));
  assert.equal(await choose(4096), "r2");
  assert.equal(await choose(4095), "ros");
  t.mock.timers.tick(29_999);
  assert.equal(await choose(4096), "r2");
  assert.equal(await choose(MAX_BATCH_BYTES), "r2");
  assert.equal(fetch.callCount(), 2);
  t.mock.timers.tick(1);
  assert.equal(await choose(MAX_BATCH_BYTES), "ros");
  assert.equal(fetch.callCount(), 3);
});

for (const first of [10, 100]) {
  test(`concurrent refusals expire independently when ${first} bytes is rejected first`, async t => {
    const { fetch } = setup(t);
    const pending = new Map<number, (response: Response) => void>();
    fetch.mockImplementation((_input, init) => new Promise<Response>(resolve => {
      pending.set(JSON.parse(init!.body as string).bytes, resolve);
    }));
    const decisions = new Map([10, 100].map(bytes => [bytes, choose(bytes)]));
    fetch.mockImplementation(grant);
    const last = first === 10 ? 100 : 10;
    pending.get(first)!(Response.json({ line: "r2" }));
    assert.equal(await decisions.get(first), "r2");
    t.mock.timers.tick(500);
    pending.get(last)!(Response.json({ line: "r2" }));
    assert.equal(await decisions.get(last), "r2");
    assert.equal(await choose(20), "r2");
    assert.equal(fetch.callCount(), 2);
    t.mock.timers.tick(29_500);
    assert.equal(await choose(20), last === 10 ? "r2" : "ros");
    assert.equal(await choose(100), "r2");
    t.mock.timers.tick(500);
    assert.equal(await choose(100), "ros");
  });
}

test("malformed decisions and unsuccessful responses pause routing even for smaller files", async t => {
  const { fetch } = setup(t);
  const replies = [
    Response.json(null), Response.json("ros"), Response.json({}), Response.json({ line: "ROS" }),
    Response.json({ line: ["ros"] }), Response.json({ line: "ros" }, { status: 503 }), new Response("{"),
  ];
  for (const [index, response] of replies.entries()) {
    fetch.mockImplementationOnce(async () => response);
    assert.equal(await choose(42), "r2");
    assert.equal(await choose(1), "r2");
    assert.equal(fetch.callCount(), index + 1);
    t.mock.timers.tick(30_000);
  }
  assert.equal(fetch.callCount(), replies.length);
  assert.equal(await choose(42), "ros");
});

function pendingRequest(_input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const signal = init!.signal!;
  return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
}

test("the 800 ms deadline cancels only the routing request and pauses the service for 30 seconds", async t => {
  const { fetch } = setup(t);
  fetch.mockImplementationOnce(pendingRequest);
  const user = new AbortController();
  const decision = chooseAutomaticLine(512, user.signal);
  const request = fetch.calls[0]!.arguments[1]!.signal!;
  t.mock.timers.tick(799);
  assert.equal(request.aborted, false);
  t.mock.timers.tick(1);
  assert.equal(request.aborted, true);
  assert.equal(user.signal.aborted, false);
  assert.equal(await decision, "r2");
  t.mock.timers.tick(29_999);
  assert.equal(await choose(1), "r2");
  assert.equal(fetch.callCount(), 1);
  t.mock.timers.tick(1);
  assert.equal(await choose(1), "ros");
});

test("cancellation propagates before or during routing without cooling down the next click", async t => {
  const { fetch } = setup(t);
  await assert.rejects(chooseAutomaticLine(512, AbortSignal.abort()), { name: "AbortError" });
  assert.equal(fetch.callCount(), 0);
  fetch.mockImplementationOnce(pendingRequest);
  const user = new AbortController();
  const decision = chooseAutomaticLine(512, user.signal);
  user.abort();
  await assert.rejects(decision, { name: "AbortError" });
  assert.equal(fetch.calls[0]!.arguments[1]!.signal!.aborted, true);
  assert.equal(await choose(512), "ros");
});

test("a manual preference bypasses routing and takes precedence over an in-flight answer", async t => {
  const { fetch } = setup(t);
  for (const line of ["ros", "r2"] as const) {
    setDownloadLine(line, false);
    assert.equal(await choose(512), line);
  }
  assert.equal(fetch.callCount(), 0);
  setDownloadLine("auto", false);
  const pending = choose(512);
  setDownloadLine("r2", false);
  assert.equal(await pending, "r2");
  assert.equal(fetch.callCount(), 1);
});

test("a newly reselected manual preference still wins if it matches the one before the dialog choice", async t => {
  const { fetch } = setup(t);
  setDownloadLine("r2", false);
  const pending = chooseDownloadRoute(512, new AbortController().signal, true);
  setDownloadLine("auto", false);
  setDownloadLine("r2", false);
  assert.equal(lineForTransfer(await pending), "r2");
  assert.equal(fetch.callCount(), 1);
});

test("probe failure invalidates a pending grant and recovery still requires a fresh grant", async t => {
  const { fetch } = setup(t);
  const pending = choose(512);
  reportProbeResult("timeout");
  assert.equal(await pending, "r2");
  t.mock.timers.tick(119_999);
  assert.equal(await choose(1), "r2");
  assert.equal(fetch.callCount(), 1);
  t.mock.timers.tick(1);
  assert.equal(await choose(1), "ros");
  reportProbeResult("unknown");
  assert.equal(await choose(1), "r2");
  reportProbeResult("reachable");
  assert.equal(await choose(1), "ros");
  assert.equal(fetch.callCount(), 3);
});

test("a missing object falls back locally, a failed mirror pauses future automatic grants", async t => {
  const { fetch } = setup(t);
  const ros = "https://assets.test/a", r2 = "https://dl.rhythmarchive.top/a";
  const download = (status: number) => readDownload(ros, r2, new AbortController().signal, async url => {
    if (url === ros) throw new DownloadHttpError(status);
    return "ok";
  });
  assert.equal((await download(404)).source, "r2");
  assert.equal(await choose(512), "ros");
  assert.equal((await download(503)).source, "r2");
  assert.equal(await choose(512), "r2");
  assert.equal(fetch.callCount(), 1);
});
