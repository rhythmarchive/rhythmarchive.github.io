import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { CATEGORY_LABELS } from "../src/lib/game-config.js";
import { englishCardLabel, englishControlLabel, englishPageTitle, englishResourceLabel } from "../src/lib/interface-english.js";
import * as site from "../src/lib/english-site.js";
import * as library from "../src/lib/english-library.js";
import * as browse from "../src/lib/english-browse.js";
import * as info from "../src/lib/english-info.js";
import * as album from "../src/lib/english-album.js";
import * as awards from "../src/lib/english-awards.js";
import { rankSearchEntries } from "../src/lib/search.js";
import { offlineFavorites } from "../src/lib/library-offline.js";

test("all static UI keys resolve, with no ambiguous definitions between English modules", () => {
  const keys = new Set<string>();
  for (const messages of [site, library, browse, info, awards, album]) {
    for (const key of Object.keys(messages.keys)) {
      assert.ok(!keys.has(key), key);
      keys.add(key);
    }
  }
  const src = fileURLToPath(new URL("../src/", import.meta.url));
  for (const path of readdirSync(src, { recursive: true, encoding: "utf8" })) {
    if (!path.endsWith(".astro")) continue;
    const source = readFileSync(join(src, path), "utf8");
    for (const match of source.matchAll(/data-ui-key="([^"]+)"/gu)) {
      for (const key of match[1]!.split(" ")) assert.ok(key === "-" || keys.has(key), path + " " + key);
    }
  }
  for (const type of Object.values(CATEGORY_LABELS)) assert.ok(englishControlLabel(type), type);
});

test("resource names, groups and titles that resemble commands stay literal", () => {
  for (const name of ["下载", "曲绘", "选择 首页", "A · 保存", "$& $1", "🌙", "中文 · 曲绘 · 01"]) {
    assert.equal(englishResourceLabel(name + " · 曲绘"), name + " · Covers");
    assert.equal(englishResourceLabel(name + " · 头像 · A", true), name + " · Avatars · A");
    assert.equal(englishResourceLabel(name + " · 首页"), undefined);
    assert.equal(englishCardLabel("关联：" + name), "Related: " + name);
    assert.equal(englishCardLabel(name + " · 作品"), undefined);
    assert.equal(englishPageTitle(name + " - Arcaea 曲绘下载 | Rhythm Archive", englishControlLabel), name + " - Arcaea Covers | Rhythm Archive");
    assert.equal(englishPageTitle(name + " · 画师作品 | Rhythm Archive", text => browse.labels[text]), name + " · Art by this illustrator | Rhythm Archive");
    assert.equal(library.format("取消收藏 " + name, englishControlLabel), "Remove " + name + " from saved items");
    assert.equal(site.format(name + " · 2 项"), undefined);
  }
});

test("official English game names change only the game slot and work as search terms", () => {
  const name = "范式：起源";
  const entry = { game: "paradigm-reboot" as const, category: "jacket", categoryLabel: "曲绘", resourceId: "x", route: "/r/x/", title: "Test", keywords: [] };
  for (const query of ["Paradigm: Reboot", "Paradigm Reboot", name, "范式起源"]) {
    assert.equal(rankSearchEntries([entry], query).length, 1);
  }
  assert.equal(englishPageTitle(name + " - " + name + " 曲绘下载 | Rhythm Archive", englishControlLabel),
    name + " - Paradigm: Reboot Covers | Rhythm Archive");
  assert.equal(englishResourceLabel(name + " " + name + " · 曲绘"), "Paradigm: Reboot " + name + " · Covers");
  assert.equal(englishControlLabel(name + " · 全部日期"), "Paradigm: Reboot · All dates");
  assert.equal(browse.format("曲目 · " + name + " · " + name, englishControlLabel), "Song · Paradigm: Reboot · " + name);
  assert.equal(browse.format("移除筛选：搜索：" + name, englishControlLabel), "Remove filter: Search: " + name);
  const exportItem = { id: "x", game: entry.game, category: entry.category, title: name, group: name, at: 0 };
  const html = offlineFavorites([exportItem], "https://example.com/r/", site.offlineLabel);
  assert.match(html, /Paradigm: Reboot · Covers · <bdi>范式：起源<\/bdi>/u);
  assert.match(html, /<bdi>范式：起源<\/bdi><\/a>/u);
});

test("ranking, reminder and library messages keep the date, counts and recovery action", () => {
  assert.equal(englishCardLabel("用于 1 首歌曲"), "Used in 1 song");
  assert.equal(englishCardLabel("12 张图片"), "12 images");
  assert.equal(englishCardLabel("首页"), undefined);
  assert.equal(englishCardLabel("主线章节封面"), "Main story cover");
  assert.equal(site.format("12月27日至1月2日的浏览量"), "Views from 27 Dec to 2 Jan");
  assert.equal(site.format("刷新失败，仍显示累计浏览量，统计到1月2日。"), "Couldn’t refresh. All-time views through 2 Jan");
  assert.equal(site.format("第 1 名 雨，夜，Phigros · 曲绘，1 次浏览，下载 2 次"), "#1, 雨，夜, Phigros · Covers, 1 view, 2 downloads");
  assert.equal(site.format("ZIP · 2024/02/29 13:04"), "ZIP · 29 Feb 2024 13:04");
  assert.equal(site.format("下载 1.2万"), "12K downloads");
  assert.equal(site.format("2024/13/32"), undefined);
  assert.match(site.labels["提醒提交失败，请稍后重试。"]!, /Try again/);
  assert.equal(library.format("已导入 1 项收藏。", englishControlLabel), "Imported 1 item.");
  assert.match(library.format("已导入 3 项收藏。重复 1 项，保留原有收藏和分组。", englishControlLabel)!, /3 items.*1 duplicate/);
});

test("an English offline export translates its chrome, keeps literal titles and safely escapes groups", () => {
  const entry = { id: "abc", game: "arcaea", category: "jacket", title: "下载", group: "首页 <music>", at: Date.UTC(2024, 1, 28, 16) };
  const root = "https://example.com/r/";
  const en = offlineFavorites([entry], root, site.offlineLabel);
  assert.match(en, /<html lang="en">/);
  assert.match(en, /29 Feb 2024/);
  assert.match(en, /Arcaea · Covers/);
  assert.match(en, /首页 &lt;music&gt;/);
  assert.match(en, /<bdi>下载<\/bdi>/);
  assert.match(offlineFavorites([entry], root), /<html lang="zh-CN">/);
});
