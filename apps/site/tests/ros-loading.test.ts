import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { loadSelectedDetailImages, observeImage } from "../src/scripts/viewport-images.js";
import { downloadRendition } from "../src/scripts/download.js";
import { downloadSelectedBatch, downloadSelectedBatchFromManifest } from "../src/scripts/batch-tray.js";
import { setDownloadLine } from "../src/lib/download-preference.js";
import { reportProbeResult } from "../src/lib/download-routing.js";
import { unzipSync } from "fflate";
import { classifyDownloadFailure, DownloadHttpError } from '../src/lib/resource-reports-client.js';

test("offscreen and hidden images stay inert; visible responsive images bind candidates before src", async (t) => {
  let notify: (entries: unknown[]) => void = () => undefined;
  const observed: unknown[] = [], removed: unknown[] = [], writes: string[] = [];
  const previous = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver");
  t.after(() => { if (previous) Object.defineProperty(globalThis, "IntersectionObserver", previous); else Reflect.deleteProperty(globalThis, "IntersectionObserver"); });
  Object.defineProperty(globalThis, "IntersectionObserver", { configurable: true, value: class {
    constructor(callback: typeof notify) { notify = callback; }
    observe(target: unknown) { observed.push(target); }
    unobserve(target: unknown) { removed.push(target); }
  } });
  let hidden = false;
  const image = {
    dataset: { viewportSrc: "original-preview", viewportSrcset: "small 320w, large 640w" },
    isConnected: true,
    closest: () => hidden ? {} : null,
    set src(value: string) { writes.push("src:" + value); },
    set srcset(value: string) { writes.push("srcset:" + value); },
  } as unknown as HTMLImageElement;
  observeImage(image);
  assert.equal(observed.length, 1);
  assert.deepEqual(writes, []);
  notify([{ target: image, isIntersecting: false }]);
  hidden = true;
  notify([{ target: image, isIntersecting: true }]);
  assert.deepEqual(writes, []);
  hidden = false;
  notify([{ target: image, isIntersecting: true }]);
  assert.deepEqual(writes, ["srcset:small 320w, large 640w", "src:original-preview"]);
  assert.equal(image.dataset.viewportSrc, undefined);
  observeImage(image);
  assert.equal(observed.length, 1);
  assert.deepEqual(removed, [image]);
  const replaced = { dataset: { viewportSrc: "discarded-preview" }, isConnected: false } as unknown as HTMLImageElement;
  observeImage(replaced);
  await Promise.resolve();
  assert.deepEqual(removed, [image, replaced]);
});

test("browsers without IntersectionObserver still display image previews", () => {
  const image = { dataset: { viewportSrc: "preview" }, src: "" } as unknown as HTMLImageElement;
  observeImage(image);
  assert.equal(image.src, "preview");
});

test("detail images retain full resolution and hydrate only the selected source and variant once", () => {
  const create = (url: string, hidden: boolean) => ({ dataset: { detailSrc: url }, hidden, src: "", closest() { return this.hidden ? {} : null; } });
  const original = create("original-full", false), upscale = create("upscaled-full", true), variant = create("other-original-full", true);
  const scope = { querySelectorAll: () => [original, upscale, variant].filter(image => image.dataset.detailSrc) } as unknown as ParentNode;
  loadSelectedDetailImages(scope);
  assert.equal(original.src, "original-full");
  assert.equal(upscale.src, "");
  assert.equal(variant.src, "");
  original.hidden = true;
  upscale.hidden = false;
  loadSelectedDetailImages(scope);
  assert.equal(upscale.src, "upscaled-full");
  assert.equal(variant.src, "");
  variant.hidden = false;
  loadSelectedDetailImages(scope);
  assert.equal(variant.src, "other-original-full");
  assert.equal(scope.querySelectorAll("img").length, 0);
});

function browser(t: TestContext, statsApiUrl?: string) {
  const tracked: string[] = [];
  let archiveUrl = "";
  const anchors: Array<{ href: string; rel: string; referrerPolicy: string }> = [];
  for (const key of ["window", "document"] as const) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => { if (previous) Object.defineProperty(globalThis, key, previous); else Reflect.deleteProperty(globalThis, key); });
  }
  Object.defineProperty(globalThis, "window", { configurable: true, value: { dispatchEvent: () => true, setTimeout: () => undefined, __rhythmArchiveStatsClient: { trackResourceDownload: async (id: string) => { tracked.push(id); } } } });
  Object.defineProperty(globalThis, "document", { configurable: true, value: {
    documentElement: { dataset: { statsApiUrl } },
    body: { append: () => undefined },
    createElement: () => { const anchor = { href: "", rel: "", referrerPolicy: "", click() { archiveUrl = this.href; }, remove() {} }; anchors.push(anchor); return anchor; },
  } });
  t.after(() => { for (const { href } of anchors) if (href.startsWith("blob:")) URL.revokeObjectURL(href); });
  return { anchors, tracked, archiveUrl: () => archiveUrl };
}

function grantRouter(t: TestContext) {
  const requests: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    if (input === "https://api.test/v1/download-route") {
      requests.push(JSON.parse(init?.body as string));
      return Response.json({ line: "ros" });
    }
    requests.push(input);
    return new Response(new Uint8Array([1, 2]));
  });
  return requests;
}

test("automatic detail routing sends exact bytes and leaves the opposite line for an explicit backup", async t => {
  browser(t, "https://api.test");
  const requests = grantRouter(t), delivery: unknown[] = [];
  const url = "https://dl.rhythmarchive.top/a", backupUrl = "https://assets.test/a";
  const dataset = { downloadUrl: url, backupUrl, fileBytes: "13719", downloadFilename: "a.png", resourceId: "a" };
  const base = { classList: { contains: () => true }, closest: () => null };
  const backup = { ...base, dataset: { ...dataset, downloadKind: "backup", downloadLine: "ros" } } as unknown as HTMLButtonElement;
  const primary = { ...base, dataset, parentElement: { querySelector: () => backup } } as unknown as HTMLButtonElement;
  window.__rhythmArchiveStatsClient!.trackResourceDownload = async (_id, info) => { delivery.push(info); return undefined; };
  await downloadRendition(primary);
  assert.equal(backup.dataset.downloadLine, "r2");
  await downloadRendition(backup);
  assert.deepEqual(requests, [{ bytes: 13719 }, backupUrl, url]);
  assert.deepEqual(delivery, [
    { source: "ros", bytes: 2, automatic: false, manual: false },
    { source: "r2", bytes: 2, automatic: false, manual: true },
  ]);
});

test("ZIP automatic routing counts only distinct dual-source transfers, once for the entire archive", async t => {
  const ui = browser(t, "https://api.test"), requests = grantRouter(t);
  await downloadSelectedBatch({
    selectedIds: ["a", "copy", "b", "single"], preferUpscaled: false, filename: "batch.zip", setStatus: () => undefined,
    chooseLine: async () => "auto" as const,
    getResource: id => {
      const key = id === "copy" ? "a" : id;
      return { resourceId: id, route: "/", displayTitle: id, preview: { small: null, medium: null, large: null },
        original: { url: "https://dl.rhythmarchive.top/" + key, downloadFilename: id + ".png", mime: "image/png",
          sizeBytes: key === "a" ? 13 : 41, ...(key !== "single" ? { fallbackUrl: "https://assets.test/" + key } : {}) } };
    },
  });
  assert.deepEqual(requests, [{ bytes: 54 }, "https://assets.test/a", "https://assets.test/b", "https://dl.rhythmarchive.top/single"]);
  assert.deepEqual(ui.tracked, ["a", "copy", "b", "single"]);
});

test("ZIP with an invalid dual-source size skips automatic routing, explicit choices still work", async t => {
  browser(t, "https://api.test");
  const url = "https://dl.rhythmarchive.top/", fallbackUrl = "https://assets.test/", requests = grantRouter(t);
  const download = (size: number, choice: "auto" | "ros") => downloadSelectedBatch({
    selectedIds: ["a", "b"], preferUpscaled: false, filename: "batch.zip", setStatus: () => undefined,
    chooseLine: async () => choice,
    getResource: id => ({ resourceId: id, route: "/", displayTitle: id, preview: { small: null, medium: null, large: null },
      original: { url: url + id, fallbackUrl: fallbackUrl + id, downloadFilename: id + ".png", mime: "image/png", sizeBytes: id === "a" ? 12 : size } }),
  });
  await download(-1, "auto");
  await download(4, "ros");
  assert.deepEqual(requests, [url + "a", url + "b", fallbackUrl + "a", fallbackUrl + "b"]);
});

const pairedZip = {
  selectedIds: ["a", "b", "c", "d", "e", "f"], preferUpscaled: false, filename: "batch.zip", setStatus: () => undefined,
  getResource: (id: string) => ({
    resourceId: id, route: "/", displayTitle: id, preview: { small: null, medium: null, large: null },
    original: { url: "https://dl.rhythmarchive.top/" + id, fallbackUrl: "https://assets.test/" + id,
      downloadFilename: id + ".png", mime: "image/png", sizeBytes: 10 },
  }),
};

test("empty 200 and 204 bodies retry the mirror and stay out of ZIP entries and counts", async t => {
  const realFetch = globalThis.fetch;
  const ui = browser(t), tracked: unknown[] = [];
  let retry: readonly string[] = [];
  window.__rhythmArchiveStatsClient!.trackResourceDownload = async (id, delivery) => {
    tracked.push([id, delivery]);
    return undefined;
  };
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.endsWith("/b")) return new Response(null, { status: 204 });
    return new Response(url.startsWith("https://assets.test/") ? new Uint8Array([42]) : new Uint8Array());
  });
  await downloadSelectedBatch({ ...pairedZip, selectedIds: ["a", "b"], line: "r2", keepFailed: ids => { retry = ids; } });
  const files = unzipSync(new Uint8Array(await (await realFetch(ui.archiveUrl())).arrayBuffer()));
  assert.deepEqual(Object.keys(files), ["a.png"]);
  assert.deepEqual([...files["a.png"]!], [42]);
  assert.deepEqual(retry, ["b"]);
  assert.deepEqual(tracked, [["a", { source: "ros", bytes: 1, automatic: true }]]);
});

test("an empty XHR response cannot save a file or force a direct link on a single or explicit backup line", async t => {
  const ui = browser(t), requests: string[] = [];
  t.mock.method(console, "error", () => undefined);
  class EmptyRequest {
    response = new Blob();
    onload?: () => void;
    open(_method: string, url: string) { requests.push(url); }
    send() { this.onload?.(); }
    abort() {}
  }
  for (const [key, value] of Object.entries({ XMLHttpRequest: EmptyRequest, location: new URL("https://site.test/") })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { if (old) Object.defineProperty(globalThis, key, old); else Reflect.deleteProperty(globalThis, key); });
  }
  const data = { downloadUrl: "https://dl.rhythmarchive.top/a", downloadFilename: "a.png", resourceId: "a" };
  const backupUrl = "https://assets.test/a";
  for (const dataset of [data, { ...data, backupUrl, downloadKind: "backup", downloadLine: "ros" }]) {
    await downloadRendition({ dataset, classList: { contains: () => true }, closest: () => null } as unknown as HTMLButtonElement);
  }
  assert.deepEqual(requests, [data.downloadUrl, backupUrl]);
  assert.deepEqual(ui.tracked, []);
  assert.equal(ui.anchors.length, 0);
});

test("a ZIP avoids a failing mirror for queued transfers only, never for a manual choice or an isolated 404", async t => {
  const ui = browser(t, "https://api.test");
  t.after(() => reportProbeResult("reachable"));
  let status = 404, routes = 0, mirrors = 0, primaries = 0;
  t.mock.method(globalThis, "fetch", async (input: string) => {
    if (input.endsWith("/download-route")) { routes++; return Response.json({ line: "ros" }); }
    if (input.startsWith("https://assets.test/")) { mirrors++; return new Response(null, { status }); }
    primaries++;
    return new Response(new Uint8Array([1]));
  });
  await downloadSelectedBatch(pairedZip);
  assert.deepEqual([routes, mirrors, primaries], [1, 6, 6]);
  status = 429;
  mirrors = primaries = 0;
  await downloadSelectedBatch({ ...pairedZip, chooseLine: async () => "auto" as const });
  assert.deepEqual([routes, mirrors, primaries], [2, 3, 6]);
  mirrors = primaries = 0;
  await downloadSelectedBatch({ ...pairedZip, line: "ros" });
  assert.deepEqual([routes, mirrors, primaries], [2, 6, 6]);
  assert.equal(ui.tracked.length, 18);
});

test("a ZIP dialog's automatic choice supersedes an earlier preference but respects a later change", async t => {
  browser(t, "https://api.test");
  t.after(() => setDownloadLine("auto", false));
  const requests: string[] = [];
  let changeDuringRequest = false;
  t.mock.method(globalThis, "fetch", async (input: string) => {
    requests.push(input);
    if (input.endsWith("/download-route")) {
      if (changeDuringRequest) setDownloadLine("r2", false);
      return Response.json({ line: changeDuringRequest ? "ros" : "r2" });
    }
    return new Response(new Uint8Array([1]));
  });
  const zip = { ...pairedZip, selectedIds: ["a"] };
  const fromDialog = (selectedIds: string[]) => downloadSelectedBatch({ ...zip, selectedIds, chooseLine: async () => {
    setDownloadLine("ros", false);
    return "auto" as const;
  } });
  await fromDialog(["a", "b"]);
  assert.deepEqual(requests.splice(0), ["https://api.test/v1/download-route", "https://dl.rhythmarchive.top/a", "https://dl.rhythmarchive.top/b"]);
  await downloadSelectedBatch(zip);
  assert.deepEqual(requests.splice(0), ["https://assets.test/a"]);
  setDownloadLine("auto", false);
  changeDuringRequest = true;
  await fromDialog(["a"]);
  assert.deepEqual(requests, ["https://api.test/v1/download-route", "https://dl.rhythmarchive.top/a"]);
});

test("batch fetches a shared ROS object once while preserving both ZIP filenames", async (t) => {
  const realFetch = globalThis.fetch;
  const ui = browser(t), requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
    requests.push(String(url));
    assert.equal(init?.referrerPolicy, "strict-origin-when-cross-origin");
    return new Response(new Uint8Array([1, 2]));
  });
  await downloadSelectedBatch({ selectedIds: ["a", "b"], getResource: id => ({
    resourceId: id, route: "/", displayTitle: id, preview: { small: null, medium: null, large: null },
    original: { url: "https://assets.test/shared", downloadFilename: id + ".png", sizeBytes: 2, mime: "image/png" },
  }), preferUpscaled: false, filename: "batch.zip", setStatus: () => undefined });
  assert.deepEqual(requests, ["https://assets.test/shared"]);
  const zip = unzipSync(new Uint8Array(await (await realFetch(ui.archiveUrl())).arrayBuffer()));
  assert.deepEqual(Object.keys(zip).sort(), ["a.png", "b.png"]);
  assert.deepEqual([...zip["a.png"]!], [...zip["b.png"]!]);
});

test("user cancellation aborts in-flight transfers and never starts queued downloads without AbortSignal.any", async (t) => {
  const original = Object.getOwnPropertyDescriptor(AbortSignal, "any")!;
  Reflect.deleteProperty(AbortSignal, "any");
  t.after(() => { Object.defineProperty(AbortSignal, "any", original); });
  const controller = new AbortController();
  const ui = browser(t), signals: AbortSignal[] = [], requested: string[] = [], statuses: string[] = [];
  t.mock.method(console, "error", () => undefined);
  t.mock.method(globalThis, "fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
    requested.push(String(url));
    const signal = init!.signal as AbortSignal;
    signals.push(signal);
    if (String(url).endsWith("/a")) queueMicrotask(() => controller.abort());
    return await new Promise<Response>((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
  });
  await downloadSelectedBatch({ selectedIds: ["a", "b", "c", "d"], getResource: id => ({
    resourceId: id, route: "/", displayTitle: id, preview: { small: null, medium: null, large: null },
    original: { url: "https://assets.test/" + id, downloadFilename: id + ".png", sizeBytes: 2, mime: "image/png" },
  }), preferUpscaled: false, filename: "batch.zip", signal: controller.signal, setStatus: s => statuses.push(s) });
  assert.equal(requested.length, 3);
  assert.ok(signals.every(signal => signal.aborted));
  assert.equal(ui.anchors.length, 0);
  assert.equal(statuses.at(-1), "下载已取消");
});

test("batch retries an interrupted R2 body and tracks only completed ROS bytes", async (t) => {
  const realFetch = globalThis.fetch;
  const ui = browser(t), requests: string[] = [], tracked: unknown[] = [];
  window.__rhythmArchiveStatsClient!.trackResourceDownload = async (id, delivery) => {
    tracked.push([id, delivery]);
    return undefined;
  };
  const r2 = "https://dl.rhythmarchive.top/r2", ros = "https://assets.test/backup";
  t.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    if (url === ros) return new Response(new Uint8Array([4, 5, 6]));
    let sent = false;
    return new Response(new ReadableStream({
      pull(controller) {
        if (sent) controller.error(new TypeError("connection lost"));
        else { sent = true; controller.enqueue(new Uint8Array([1, 2])); }
      },
    }));
  });
  await downloadSelectedBatch({ selectedIds: ["a"], getResource: id => ({
    resourceId: id, route: "/", displayTitle: id, preview: { small: null, medium: null, large: null },
    original: { url: r2, fallbackUrl: ros, downloadFilename: "a.png", sizeBytes: 3, mime: "image/png" },
  }), preferUpscaled: false, filename: "batch.zip", setStatus: () => undefined });
  assert.deepEqual(requests, [r2, ros]);
  const zip = unzipSync(new Uint8Array(await (await realFetch(ui.archiveUrl())).arrayBuffer()));
  assert.deepEqual([...zip["a.png"]!], [4, 5, 6]);
  assert.deepEqual(tracked, [["a", { automatic: true, source: "ros", bytes: 3 }]]);
});

test("manual batch backup prefers the mirror for the requested rendition and includes single-source files", async (t) => {
  const realFetch = globalThis.fetch;
  const ui = browser(t), requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    return new Response(new Uint8Array([1]));
  });
  const original = { url: "https://assets.test/original", downloadFilename: "original.png", sizeBytes: 1, mime: "image/png" };
  const upscaled = { ...original, url: "https://dl.rhythmarchive.top/upscaled", fallbackUrl: "https://assets.test/upscaled", downloadFilename: "upscaled.png" };
  await downloadSelectedBatch({ selectedIds: ["a", "b"], getResource: id => ({
    resourceId: id, route: "/", displayTitle: id, preview: { small: null, medium: null, large: null },
    original, ...(id === "a" ? { upscaled } : {}),
  }), preferUpscaled: true, line: "ros", filename: "batch.zip", setStatus: () => undefined });
  assert.deepEqual(requests, [upscaled.fallbackUrl, original.url]);
  const zip = unzipSync(new Uint8Array(await (await realFetch(ui.archiveUrl())).arrayBuffer()));
  assert.deepEqual(Object.keys(zip).sort(), ["original.png", "upscaled.png"]);
});

test("detail download shows first bytes once per line and permits retry after disconnection", async (t) => {
  const original = Object.getOwnPropertyDescriptor(AbortSignal, "any")!;
  Reflect.deleteProperty(AbortSignal, "any");
  t.after(() => { Object.defineProperty(AbortSignal, "any", original); });
  const ui = browser(t), messages: string[] = [], requests: string[] = [];
  const status = { set textContent(value: string) { messages.push(value); } };
  const primary = "https://dl.rhythmarchive.top/file", backup = "https://assets.test/file";
  const button = {
    dataset: { downloadUrl: primary, backupUrl: backup, downloadFilename: "file.png", resourceId: "a" },
    classList: { contains: () => true }, closest: () => ({ querySelector: () => status }),
  } as unknown as HTMLButtonElement;
  t.mock.method(console, "error", () => undefined);
  t.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    if (requests.length <= 2) throw new TypeError("connection closed");
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([1]));
        controller.enqueue(new Uint8Array([2]));
        controller.close();
      },
    }));
  });

  const pending = downloadRendition(button);
  assert.deepEqual(messages, ["正在连接…"]);
  await pending;
  assert.deepEqual(messages, ["正在连接…", "正在切换线路…", "下载失败，请稍后重试。"]);
  assert.equal(button.ariaBusy, null);
  assert.equal(button.ariaDisabled, null);
  assert.equal(ui.anchors.length, 0);

  messages.length = 0;
  await downloadRendition(button);
  assert.deepEqual(requests, [primary, backup, primary]);
  assert.deepEqual(messages, ["正在连接…", "正在下载…", "已开始下载"]);
  assert.equal(ui.anchors.length, 1);
});

test("download HTTP failures are not retried as direct links; network fallback preserves Referer", async (t) => {
  const ui = browser(t), status = { textContent: "" };
  const button = { dataset: { downloadUrl: "https://assets.test/file", downloadFilename: "file.png", resourceId: "a" }, innerHTML: "下载", disabled: false,
    closest: () => ({ querySelector: () => status }),
  } as unknown as HTMLButtonElement;
  t.mock.method(console, "error", () => undefined);
  const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 403 }));
  await downloadRendition(button);
  assert.equal(ui.anchors.length, 0);
  assert.equal(fetchMock.mock.callCount(), 1);
  fetchMock.mock.mockImplementation(async () => { throw new TypeError("network error"); });
  await downloadRendition(button);
  assert.equal(ui.anchors[0]!.rel, "noopener");
  assert.equal(ui.anchors[0]!.referrerPolicy, "strict-origin-when-cross-origin");
  assert.equal(button.disabled, false);
  assert.deepEqual(ui.tracked, []);
  fetchMock.mock.mockImplementation(async () => new Response(new Uint8Array([1])));
  await downloadRendition(button);
  assert.deepEqual(ui.tracked, ['a']);
});

test('download failures classify HTTP/network only; cancellation and local limits stay silent', () => {
  assert.equal(classifyDownloadFailure(new DownloadHttpError(404)), 'http_404');
  assert.equal(classifyDownloadFailure(new TypeError('Failed to fetch')), 'network');
  assert.equal(classifyDownloadFailure(new DOMException('cancelled', 'AbortError')), undefined);
  assert.equal(classifyDownloadFailure(new Error('batch download exceeds the maximum size')), undefined);
  assert.equal(classifyDownloadFailure(new DownloadHttpError(200)), undefined);
});

test('single HTTP failures report once, keep downloads zero, and cancellation does not report', async (t) => {
  const ui = browser(t);
  const doc = document as unknown as { documentElement: unknown };
  doc.documentElement = { dataset: { statsApiUrl: 'https://api.test' } };
  const resourceId = '0008cc8e-0f13-798c-9e3a-93168d5f8d6e';
  const button = { dataset: { downloadUrl: 'https://assets.test/fail', downloadFilename: 'file.png', resourceId },
    innerHTML: '下载', disabled: false, closest: () => null } as unknown as HTMLButtonElement;
  const reports: unknown[] = [];
  t.mock.method(console, 'error', () => undefined);
  const mocked = t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).startsWith('https://api.test')) { reports.push(JSON.parse(init!.body as string)); return Response.json({ ok: true }); }
    return new Response(null, { status: 404 });
  });
  await downloadRendition(button); await downloadRendition(button);
  assert.deepEqual(reports, [{ resourceId, kind: 'http_404' }]);
  assert.deepEqual(ui.tracked, []);
  mocked.mock.mockImplementation(async () => { throw new DOMException('cancelled', 'AbortError'); });
  await downloadRendition(button);
  assert.equal(reports.length, 1);
});

test('partial batches save and count only successes, identify failures and keep them selected', async (t) => {
  const realFetch = globalThis.fetch;
  const statuses: string[] = [];
  let retry: readonly string[] = [];
  const ui = browser(t);
  (document as unknown as { documentElement: unknown }).documentElement = { dataset: { statsApiUrl: 'https://api.test' } };
  const ids = ['00495e71-9b2e-7a25-9147-bdf661b5b7c4', '007eb8d6-55f8-75c2-b119-23ce1f06c0d1'];
  const reports: unknown[] = [];
  t.mock.method(console, 'error', () => undefined);
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).startsWith('https://api.test')) { reports.push(JSON.parse(init!.body as string)); return Response.json({ ok: true }); }
    if (String(input).endsWith(ids[0]!)) return new Response(null, { status: 403 });
    return new Response(new Uint8Array([42]));
  });
  await downloadSelectedBatch({ selectedIds: ids, getResource: id => ({ resourceId: id, route: `/r/${id}/`, displayTitle: id === ids[0] ? '测试曲绘' : '成功项',
    preview: { small: null, medium: null, large: null }, original: { url: `https://assets.test/${id}`, downloadFilename: `${id}.png`, mime: 'image/png', sizeBytes: 1 } }),
    preferUpscaled: false, filename: 'test.zip', setStatus: s => statuses.push(s), keepFailed: ids => { retry = ids; } });
  assert.deepEqual(reports, [{ resourceId: ids[0], kind: 'http_403' }]);
  assert.deepEqual(ui.tracked, [ids[1]]);
  assert.deepEqual(retry, [ids[0]]);
  assert.match(statuses.at(-1)!, /已打包 1 项，1 项失败：测试曲绘。已保留失败项/u);
  assert.ok(statuses.includes('正在下载 2 / 2'));
  const zip = unzipSync(new Uint8Array(await (await realFetch(ui.archiveUrl())).arrayBuffer()));
  assert.deepEqual(Object.keys(zip), [ids[1] + '.png']);
  assert.deepEqual([...zip[ids[1] + '.png']!], [42]);
});

test("a failed manifest and shared URL do not drop a successful queued item", async t => {
  const ui = browser(t);
  const statuses: string[] = [], requests: string[] = [];
  const entry = (id: string) => ({ original: {
    url: "https://assets.test/" + (id === "d" ? "good" : "shared"),
    downloadFilename: id + ".png", sizeBytes: 2, mime: "image/png",
  } });
  t.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    if (url === "/batch.json") return Response.json({ a: entry("a"), b: entry("b"), c: entry("c"), d: entry("d") });
    if (url.endsWith("/good")) return new Response(new Uint8Array([1, 2]));
    return new Response(null, { status: 503 });
  });
  await downloadSelectedBatchFromManifest({
    selectedIds: ["a", "b", "c", "d", "e"], manifestUrl: ["/batch.json", "/missing.json"],
    getResource: id => ({ resourceId: id, route: "/", displayTitle: id, preview: { small: null, medium: null, large: null } }),
    preferUpscaled: false, filename: "batch.zip", setStatus: s => statuses.push(s),
  });
  assert.deepEqual(requests, ["/batch.json", "/missing.json", "https://assets.test/shared", "https://assets.test/good"]);
  assert.deepEqual(ui.tracked, ["d"]);
  assert.match(statuses.at(-1)!, /已打包 1 项，4 项失败：a、b、c、e。请单独重试/u);
});

test("when every batch item fails, no empty ZIP or success stats are produced", async t => {
  const ui = browser(t), statuses: string[] = [];
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  await downloadSelectedBatch({ selectedIds: ["a", "missing"], getResource: id => id === "missing" ? undefined : ({
    resourceId: id, route: "/", displayTitle: id, preview: { small: null, medium: null, large: null },
    original: { url: "https://assets.test/a", downloadFilename: "a.png", sizeBytes: 1, mime: "image/png" },
  }), preferUpscaled: false, filename: "batch.zip", setStatus: s => statuses.push(s) });
  assert.deepEqual(ui.tracked, []);
  assert.equal(ui.anchors.length, 0);
  assert.equal(statuses.at(-1), "全部下载失败，请重试。");
});

test("a user can cancel an in-progress single download without a fallback, a save or statistics", async (t) => {
  const ui = browser(t);
  const cancel = Object.assign(new EventTarget(), { remove() {} });
  const sibling = { disabled: false };
  const status = { textContent: "", parentElement: {}, after() {} };
  const panel = { querySelector: () => status, querySelectorAll: () => [sibling] };
  const button = {
    dataset: { downloadUrl: "https://dl.rhythmarchive.top/original", backupUrl: "https://assets.test/mirror", downloadFilename: "a.png", resourceId: "a" },
    closest: () => panel,
  } as unknown as HTMLButtonElement;
  t.mock.method(document, "createElement", () => cancel);
  const requests = t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => new Response(new ReadableStream({
    start(stream) {
      stream.enqueue(new Uint8Array([1]));
      init.signal?.addEventListener("abort", () => stream.error(init.signal?.reason), { once: true });
    },
  }), { headers: { "Content-Length": "2" } }));
  const pending = downloadRendition(button);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(sibling.disabled, true);
  assert.equal(status.textContent, "正在下载 50%");
  cancel.dispatchEvent(new Event("click"));
  await pending;
  assert.equal(status.textContent, "下载已取消");
  assert.equal(requests.mock.callCount(), 1);
  assert.equal(button.ariaBusy, null);
  assert.equal(sibling.disabled, false);
  assert.equal(ui.anchors.length, 0);
  assert.deepEqual(ui.tracked, []);
});

for (const mixed of [false, true]) {
  test(`one resource with three successful ZIP entries reports once (${mixed ? "mixed" : "same"} source)`, async t => {
    const realFetch = globalThis.fetch;
    const ui = browser(t), tracked: unknown[] = [];
    let retry: readonly string[] = [];
    window.__rhythmArchiveStatsClient!.trackResourceDownload = async (id, delivery) => {
      tracked.push([id, delivery]);
      return undefined;
    };
    t.mock.method(globalThis, "fetch", async (input: string) => {
      const size = Number(new URL(input).pathname.slice(1));
      return size === 4 ? new Response(null, { status: 404 }) : new Response(new Uint8Array(size));
    });
    await downloadSelectedBatch({
      selectedIds: ["1", "2", "3", "4"], preferUpscaled: false, filename: "images.zip", setStatus() {},
      keepFailed(ids) { retry = ids; },
      getResource: id => ({
        resourceId: "shared", route: "/", displayTitle: id, preview: { small: null, medium: null, large: null },
        original: { url: (mixed && id === "2" ? "https://dl.rhythmarchive.top/" : "https://assets.test/") + id,
          downloadFilename: id + ".png", mime: "image/png", sizeBytes: Number(id) },
      }),
    });
    const files = unzipSync(new Uint8Array(await (await realFetch(ui.archiveUrl())).arrayBuffer()));
    assert.deepEqual(Object.keys(files), ["1.png", "2.png", "3.png"]);
    assert.deepEqual(retry, ["4"]);
    assert.deepEqual(tracked, [["shared", mixed ? undefined : { source: "ros", bytes: 6, automatic: false }]]);
  });
}
