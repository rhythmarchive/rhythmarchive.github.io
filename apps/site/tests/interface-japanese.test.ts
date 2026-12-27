import assert from "node:assert/strict";
import test from "node:test";
import { CATEGORY_LABELS } from "../src/lib/game-config.js";
import { cardLabel, controlLabel, pageTitle, resourceLabel } from "../src/lib/interface-japanese.js";
import { format } from "../src/lib/japanese-browse.js";
import { offlineFavorites } from "../src/lib/library-offline.js";

test("Japanese covers the same keyed UI and controls as English", async () => {
  for (const name of ["site", "library", "browse", "info", "awards", "album"]) {
    const en = await import("../src/lib/english-" + name + ".js");
    const ja = await import("../src/lib/japanese-" + name + ".js");
    assert.deepEqual(Object.keys(ja.keys).sort(), Object.keys(en.keys).sort(), name);
    assert.deepEqual(Object.keys(ja.labels).sort(), Object.keys(en.labels).sort(), name);
    assert.deepEqual(ja.controls, en.controls);
  }
  for (const type of Object.values(CATEGORY_LABELS)) assert.ok(controlLabel(type), type);
});

test("Japanese translates control text but preserves content and file names", () => {
  assert.equal(controlLabel("找到 1,234 项资源"), "1,234件");
  assert.equal(controlLabel("关闭导航菜单"), "メニューを閉じる");
  assert.equal(controlLabel("Cloudflare 可连接 · 雨云 超时"), "Cloudflare 接続可 · 雨雲 タイムアウト");
  assert.equal(format("谱师：搜索", controlLabel), "譜面制作：搜索");
  assert.equal(format("已选择 2 / 30 项", controlLabel), "2 / 30件選択中");
  assert.equal(cardLabel("首页"), undefined);
  assert.equal(resourceLabel("首页 · 曲绘"), "首页 · ジャケット");
  assert.equal(pageTitle("搜索 - Arcaea 曲绘下载 | Rhythm Archive", controlLabel), "搜索 - Arcaea ジャケット | Rhythm Archive");
  const html = offlineFavorites([], "https://example.org/r/", controlLabel, "ja");
  assert.match(html, /<html lang="ja">/);
  assert.match(html, /オフラインのお気に入り/);
});
