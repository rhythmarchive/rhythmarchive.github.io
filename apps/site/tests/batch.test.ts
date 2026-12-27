import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { MAX_BATCH_FILES, MAX_BATCH_BYTES, toggleBatchSelection, uniqueZipFilename } from "../src/lib/batch.js";
import { downloadSelectedBatch, downloadSelectedBatchFromManifest } from "../src/scripts/batch-tray.js";
import { packBatchZip } from "../src/lib/batch-zip.js";
import { unzipSync } from "fflate";

const siteRoot = path.resolve(process.cwd(), "apps", "site");

test("update selection downloads originals from multiple existing category manifests into one ZIP", async (t) => {
  const originalFetch = globalThis.fetch;
  const descriptors = ["window", "document"].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  let archiveUrl = "";
  const tracked: string[] = [];
  const requested: string[] = [];
  const statuses: string[] = [];
  t.after(() => {
    if (archiveUrl) URL.revokeObjectURL(archiveUrl);
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const download = (id: string) => ({ url: `https://assets.test/${id}`, downloadFilename: `${id}.png`, mime: "image/png", sizeBytes: 2 });
  t.mock.method(globalThis, "fetch", async (input: string) => {
    requested.push(input);
    if (input === "/batch/jacket.json") return Response.json({ jacket: { original: download("jacket") } });
    if (input === "/batch/cg.json") return Response.json({ cg: { original: download("cg") } });
    assert.match(input, /^https:\/\/assets.test\//u);
    return new Response(new Uint8Array([1, 2]));
  });
  Object.defineProperty(globalThis, "document", { configurable: true, value: {
    body: { append: () => undefined },
    createElement: () => ({ href: "", click() { archiveUrl = this.href; }, remove: () => undefined }),
  } });
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    setTimeout: () => undefined,
    __rhythmArchiveStatsClient: { trackResourceDownload: async (id: string) => { tracked.push(id); } },
  } });
  await downloadSelectedBatchFromManifest({
    selectedIds: ["jacket", "cg"], manifestUrl: ["/batch/jacket.json", "/batch/cg.json"],
    getResource: (id) => ({ resourceId: id, route: `/r/${id}/`, displayTitle: id, preview: { small: null, medium: null, large: null } }),
    preferUpscaled: false, filename: "update.zip", setStatus: (value) => statuses.push(value),
  });
  assert.deepEqual(requested, ["/batch/jacket.json", "/batch/cg.json", "https://assets.test/jacket", "https://assets.test/cg"]);
  assert.deepEqual(tracked, ["jacket", "cg"]);
  assert.ok(statuses.includes("正在打包 ZIP…"));
  assert.equal(statuses.at(-1), "已开始下载");
  const archive = unzipSync(new Uint8Array(await (await originalFetch(archiveUrl)).arrayBuffer()));
  assert.deepEqual(Object.keys(archive).sort(), ["cg.png", "jacket.png"]);
  assert.deepEqual([...archive["cg.png"]!], [1, 2]);
});

test("batch selection keeps the 30-file limit while allowing individual removal", () => {
  const ids = Array.from({ length: MAX_BATCH_FILES }, (_, index) => "resource-" + index);
  const full = toggleBatchSelection(ids, "resource-new");
  assert.equal(full.changed, false);
  assert.equal(full.limited, true);
  assert.equal(full.selected.length, MAX_BATCH_FILES);

  const removed = toggleBatchSelection(ids, ids[4]!);
  assert.equal(removed.changed, true);
  assert.equal(removed.limited, false);
  assert.equal(removed.selected.includes(ids[4]!), false);
  assert.equal(removed.selected.length, MAX_BATCH_FILES - 1);
});

test("batch archives use safe unique names", () => {
  const used = new Set<string>();
  assert.equal(uniqueZipFilename(used, ".."), "resource.bin");
  assert.equal(uniqueZipFilename(used, ".."), "resource (2).bin");
});

test("ZIP entries survive case-insensitive extraction across galleries", async () => {
  const used = new Set<string>();
  const names = ["Drop It.png", "DROP IT (2).PNG", "Drop it.png", "Café.png", "Cafe\u0301.PNG", "Drop It.png."];
  const entries = names.map((name, index): [string, Blob] => [uniqueZipFilename(used, name), new Blob([String(index)])]);
  const zip = await packBatchZip(entries, new AbortController().signal);
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  const expected = ["Drop It.png", "DROP IT (2).PNG", "Drop it (3).png", "Café.png", "Cafe\u0301 (2).PNG", "Drop It (4).png"];
  assert.deepEqual(Object.keys(files), expected);
  for (const [index, name] of expected.entries()) assert.equal(new TextDecoder().decode(files[name]), String(index));
});

test("ZIP truncation reserves the extension and collision suffix without splitting a surrogate pair", () => {
  const used = new Set<string>();
  const stem = "x".repeat(231);
  const name = stem + "🎵".repeat(8) + ".png";
  assert.equal(uniqueZipFilename(used, name), stem + "🎵🎵.png");
  assert.equal(uniqueZipFilename(used, name), stem + " (2).png");
  assert.equal(uniqueZipFilename(used, "🎵." + "x".repeat(238)), "🎵." + "x".repeat(237));
  assert.equal(uniqueZipFilename(used, "A".repeat(239) + "." + "x".repeat(250)), "A".repeat(239));
  assert.equal(uniqueZipFilename(used, "B".repeat(239) + " C"), "B".repeat(239));
});

test("oversized manifests and pre-cancelled downloads never fetch resource objects", async (t) => {
  const requested: string[] = [];
  const statuses: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    requested.push(input);
    assert.equal(input, "/batch/search.json");
    return Response.json({ song: { original: { url: "https://assets.test/large", downloadFilename: "large.png", mime: "image/png", sizeBytes: MAX_BATCH_BYTES + 1 } } });
  });
  const options = {
    selectedIds: ["song"], manifestUrl: "/batch/search.json",
    getResource: (id: string) => ({ resourceId: id, route: `/r/${id}/`, displayTitle: "Song", preview: { small: null, medium: null, large: null } }),
    preferUpscaled: false, filename: "search.zip", setStatus: (value: string) => statuses.push(value),
  };
  await downloadSelectedBatchFromManifest(options);
  assert.deepEqual(requested, ["/batch/search.json"]);
  assert.match(statuses.at(-1)!, /300 MiB/u);
  const controller = new AbortController();
  controller.abort();
  await downloadSelectedBatchFromManifest({ ...options, signal: controller.signal });
  assert.equal(statuses.at(-1), "下载已取消");
  assert.deepEqual(requested, ["/batch/search.json"]);
});

test("Gallery and BrowseGallery share the fixed batch tray and client module", () => {
  const gallery = fs.readFileSync(path.join(siteRoot, "src", "components", "Gallery.astro"), "utf8");
  const browse = fs.readFileSync(path.join(siteRoot, "src", "components", "BrowseGallery.astro"), "utf8");
  const galleryScript = fs.readFileSync(path.join(siteRoot, "src", "scripts", "gallery.ts"), "utf8");
  const browseScript = fs.readFileSync(path.join(siteRoot, "src", "scripts", "browse-gallery.ts"), "utf8");
  const tray = fs.readFileSync(path.join(siteRoot, "src", "components", "BatchTray.astro"), "utf8");
  const batchScript = fs.readFileSync(path.join(siteRoot, "src", "scripts", "batch-tray.ts"), "utf8");
  const styles = fs.readFileSync(path.join(siteRoot, "src", "styles", "global.css"), "utf8");

  assert.match(gallery, /<BatchTray \/>/u);
  assert.match(browse, /<BatchTray \/>/u);
  assert.match(galleryScript, /createBatchTray/u);
  assert.match(browseScript, /createBatchTray/u);
  assert.match(galleryScript, /downloadSelectedBatch/u);
  assert.match(browseScript, /downloadSelectedBatch/u);
  assert.match(tray, /data-batch-view/u);
  assert.match(batchScript, /data-batch-remove/u);
  assert.match(tray, /data-batch-version-control hidden/u);
  assert.match(batchScript, /versionControl\.hidden = !\[\.\.\.selected\]/u);
  assert.match(tray, /aria-expanded="false"/u);
  assert.match(batchScript, /toggleBatchSelection/u);
  assert.match(batchScript, /Escape/u);
  assert.match(styles, /\.batch-tray \{ position: fixed/u);
  assert.match(styles, /safe-area-inset-bottom/u);
  assert.match(styles, /\.batch-tray-download-actions \{ grid-column: 1 \/ -1/u);
  assert.match(styles, /\.resource-select \{[\s\S]*pointer-events: auto/u);
  assert.match(styles, /prefers-reduced-motion/u);
});


test("the stored ZIP preserves CRC, chunk boundaries, Unicode names and empty entries", async () => {
  const bytes = new Uint8Array(1024 * 1024 + 7);
  bytes.fill(5, 0, 1024 * 1024);
  bytes.set([1, 2, 3], 1024 * 1024);
  const zip = await packBatchZip([["曲绘.png", new Blob([bytes])], ["空.txt", new Blob([])]], new AbortController().signal);
  const archive = new Uint8Array(await zip.arrayBuffer());
  const entries = unzipSync(archive);
  assert.deepEqual(entries["曲绘.png"], bytes);
  assert.equal(entries["空.txt"]?.length, 0);
  // The descriptor holds CRC32, independently calculated by zlib over the source bytes.
  const { crc32 } = await import("node:zlib");
  const descriptor = 30 + new TextEncoder().encode("曲绘.png").length + bytes.length;
  const fields = new DataView(archive.buffer, descriptor, 16);
  assert.equal(fields.getUint32(0, true), 0x08074b50);
  assert.equal(fields.getUint32(4, true), crc32(bytes));
});

test("aborting during ZIP preparation rejects without producing an archive", async () => {
  const controller = new AbortController();
  const zip = packBatchZip([["large.png", new Blob([new Uint8Array(2 * 1024 * 1024)])]], controller.signal);
  controller.abort();
  await assert.rejects(zip, { name: "AbortError" });
});

test("declared and streamed batch size limits stop the request without mirror traffic", async t => {
  let streamed = false;
  const requests: string[] = [];
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    return streamed
      ? new Response(new ReadableStream({ start: controller => controller.enqueue({ byteLength: MAX_BATCH_BYTES + 1 }) }))
      : new Response(null, { headers: { "Content-Length": String(MAX_BATCH_BYTES + 1) } });
  });
  const statuses: string[] = [];
  const options = {
    selectedIds: ["a"], getResource: () => ({ resourceId: "a", route: "/a/", displayTitle: "a",
      preview: { small: null, medium: null, large: null }, original: { url: "https://dl.rhythmarchive.top/a",
        fallbackUrl: "https://ros.example/a", downloadFilename: "a.png", sizeBytes: 1, mime: "image/png" } }),
    preferUpscaled: false, line: "r2" as const, filename: "test.zip", setStatus: (status: string) => statuses.push(status),
  };
  await downloadSelectedBatch(options);
  streamed = true;
  await downloadSelectedBatch(options);
  assert.deepEqual(requests, [options.getResource().original.url, options.getResource().original.url]);
  assert.equal(statuses.filter(status => status.includes("300 MiB")).length, 2);
});
