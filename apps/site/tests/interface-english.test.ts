import assert from "node:assert/strict";
import test from "node:test";
import { englishControlLabel } from "../src/lib/interface-english.js";

test("English controls preserve formatted counts and distinguish the singular", () => {
  for (const n of [0, 1, 2, 30, 999, 1_000, 1_001, 99_999, 1_000_000]) {
    const count = n.toLocaleString("zh-CN");
    const expected = count + (n === 1 ? " item" : " items");
    assert.equal(englishControlLabel(count + " 项资源"), expected);
    assert.equal(englishControlLabel("找到 " + count + " 项资源"), expected);
    assert.equal(englishControlLabel("查看 " + count + " 项结果"), "Apply (" + count + ")");
  }
});

test("library filters and scoped deletion keep the live match counts", () => {
  for (const n of [0, 1, 2, 3, 200, 500]) {
    assert.equal(englishControlLabel(`筛选 · ${n}`), `Filters · ${n}`);
    assert.equal(englishControlLabel(`管理收藏 · ${n}`), `Manage · ${n}`);
    assert.equal(englishControlLabel(`匹配 ${n} / 500 项`), `${n} of 500 items`);
    assert.equal(englishControlLabel(`匹配 ${n} 条浏览记录`), `${n} matching ${n === 1 ? "visit" : "visits"}`);
    assert.equal(englishControlLabel(`删除 ${n} 条记录`), `Delete ${n} ${n === 1 ? "entry" : "entries"}`);
  }
  assert.equal(englishControlLabel("匹配 0 / 1 项"), "0 of 1 item");
  for (const value of ["筛选 · 首页", "匹配 0 / 2 项资源", "删除 -1 条记录", "删除 1 条记录？"]) {
    assert.equal(englishControlLabel(value), undefined);
  }
});

test("Control localization keeps exact titles, aliases and variant numbers intact", () => {
  for (const name of ["范式：起源", "vivid/stasis", "曲绘", "Another · EX", "a $& $1", "<img>", "🌙".repeat(120)]) {
    assert.equal(englishControlLabel("下载 · " + name), "Download · " + name);
    assert.equal(englishControlLabel("查看分类9 类：" + name), name + ": browse 9 types");
  }
  assert.equal(englishControlLabel("备用下载原图 12"), "Backup 12");
  assert.equal(englishControlLabel("下载原图 3"), "Original 3");
  for (const value of ["", "constructor", "__proto__", "1 项资源额外内容", "下载 · ", "abc项资源", "找到 -3 项资源", "AXION"]) {
    assert.equal(englishControlLabel(value), undefined);
  }
});
