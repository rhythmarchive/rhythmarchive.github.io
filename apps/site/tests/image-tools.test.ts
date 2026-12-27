import test from "node:test";
import assert from "node:assert/strict";
import { MAX_BATCH_BYTES, MAX_BATCH_FILES } from "../src/lib/batch";
import { clampOffset, selectionInfo, shareImageUrl } from "../src/lib/image-tools";
import { dominantTone, palette } from "../src/lib/palette";

const file = (sizeBytes: number) => ({ url: "https://fixture.invalid/file", downloadFilename: "test.png", mime: "image/png", sizeBytes });

test("image links keep the base path and isolate variant identity from list state", () => {
  const base = "https://example.test/archive/r/id/";
  const link = base + "?q=private&variant=old&source=history#download";
  assert.equal(shareImageUrl(link), base);
  for (const id of ["other", "a&source=x", "角色 #7", "?variant=duplicate", "%20", "/../"]) {
    const url = new URL(shareImageUrl(link, id));
    assert.equal(url.origin + url.pathname, base);
    assert.equal(url.hash, "");
    assert.deepEqual([...url.searchParams], [["variant", id]]);
  }
});

test("image ZIP selection checks file count, missing files and the exact byte boundary", () => {
  assert.equal(selectionInfo([]).canDownload, false);
  assert.equal(selectionInfo([file(1), undefined]).canDownload, false);
  for (const size of [NaN, Infinity, 1.5, -1, 0, MAX_BATCH_BYTES + 1]) {
    assert.equal(selectionInfo([file(size)]).canDownload, false);
  }
  const files = Array.from({ length: MAX_BATCH_FILES - 1 }, () => file(1));
  files.push(file(MAX_BATCH_BYTES - files.length));
  assert.deepEqual(selectionInfo(files), { bytes: MAX_BATCH_BYTES, error: "", canDownload: true });
  assert.equal(selectionInfo([file(MAX_BATCH_BYTES), file(1)]).canDownload, false);
  assert.equal(selectionInfo(Array.from({ length: MAX_BATCH_FILES + 1 }, () => file(1))).canDownload, false);
});

test("pan limits keep the viewport over the enlarged image at both edges", () => {
  for (const size of [0, 1, 213, 720, 1900]) {
    for (const scale of [1, 1.5, 2, 3.5, 4]) {
      const edge = size * (scale - 1) / 2;
      for (const delta of [-8000, -11, 0, 12, 4500]) {
        const x = clampOffset(delta, size, scale);
        assert.ok(Math.abs(x) <= edge);
        assert.equal(Math.abs(x), Math.min(Math.abs(delta), edge));
        if (x) assert.equal(Math.sign(x), Math.sign(delta));
      }
    }
  }
});

test("tone clusters distinguish all swatches and ignore transparent pixels and incomplete samples", () => {
  const tone = (...bytes: number[]) => dominantTone(Uint8ClampedArray.from(bytes));
  assert.equal(tone(), undefined);
  assert.equal(tone(255, 30, 0, 0, 0, 0, 2), undefined);
  assert.equal(tone(255, 255, 255, 255, 0, 0, 255, 255, 255, 0, 0, 20), 5);
  for (const [index, [, hex]] of palette.entries()) {
    const color = Number.parseInt(hex.slice(1), 16);
    assert.equal(tone(color >> 16, color >> 8 & 255, color & 255, 255), index, hex);
  }
});
