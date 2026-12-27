import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { format, formatPreview, keys } from "../src/lib/english-info.js";

test("each information page key has a translation and every translation is used", () => {
  const used = new Set<string>();
  for (const page of ["404", "feedback/index", "updates/index", "updates/[id]/index", "privacy", "license"]) {
    const source = readFileSync(new URL("../src/pages/" + page + ".astro", import.meta.url), "utf8");
    for (const [, group] of source.matchAll(/data-ui-key="([^"]+)"/gu)) {
      for (const key of group!.split(" ")) {
        if (!key.startsWith("info.")) continue;
        assert.ok(keys[key]?.trim(), page + " is missing " + key);
        used.add(key);
      }
    }
  }
  assert.deepEqual(used, new Set(Object.keys(keys)));
});

test("update counts preserve grouping and distinguish one update from one item", () => {
  for (const count of ["0", "1", "2", "1,000", "1,234,567"]) {
    const suffix = count === "1" ? "" : "s";
    assert.equal(format("共 " + count + " 批更新"), count + " update" + suffix);
    assert.equal(format("本批共 " + count + " 项"), count + " item" + suffix + " in total");
    assert.equal(format("更新 " + count + " 项"), count + " item" + suffix + " updated");
    assert.equal(format("· 更新 " + count + " 项"), "· " + count + " item" + suffix + " updated");
  }
  assert.equal(format("2024/02/29"), "29 Feb 2024");
  assert.equal(format("范式：起源 1.1 更新记录（2024/02/29 00:10）"), "Paradigm: Reboot 1.1 update (29 Feb 2024, 00:10 Beijing time)");
  for (const text of ["共 1 项", "更新 1 批更新", "更新 1,2 项", "共 -1 批更新", "共 2 批更新！", "2024/13/01"]) {
    assert.equal(format(text), undefined);
  }
});

test("update preview labels leave the title intact, even when it resembles another UI label", () => {
  const translate = (type: string) => type === "曲绘" ? "Covers" : undefined;
  for (const title of ["下载", "更新 1 项", "曲绘", "A · 曲绘 · B", "$& $1", "🎵", "Another <title>"]) {
    assert.equal(formatPreview(title + " · 曲绘", translate), title + " · Covers");
    assert.equal(formatPreview(title + " · Unknown", translate), undefined);
  }
});
