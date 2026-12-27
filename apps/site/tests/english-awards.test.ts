import assert from "node:assert/strict";
import test from "node:test";
import { achievements, tiers } from "../src/data/achievements";
import { bookmarkMethod, generalBookmarkMethod } from "../src/lib/bookmark-guide";
import * as awards from "../src/lib/english-awards";
import * as album from "../src/lib/english-album";

test("all active stamps have a toast and a complete entry tied to their permanent ID", () => {
  for (const { id, section } of achievements) {
    assert.ok(awards.keys[`awards.${id}.name`]);
    for (const field of ["hint", "rule", "line"]) {
      assert.ok(album.keys[`awards.${id}.${field}`]);
      assert.equal(awards.keys[`awards.${id}.${field}`], undefined);
    }
    assert.match(album.format(`${section}　/　已获得`)!, / \/ Unlocked$/u);
  }
  for (const tier of tiers) assert.ok(album.labels[tier]);
  assert.match(album.keys["awards.38.rule"]!, /重生, 望影の方舟Six and Igallta/u);
  assert.equal(awards.format("一次解锁 2 个成就"), "2 achievements unlocked");
});

test("album progress, counts, clues and track labels preserve meaningful values", () => {
  assert.equal(album.format("已收集 0 / 40 枚邮票\n零号唱片 · 移交单 0 / 4"), "0 / 40 stamps\nCase 00 · 0 / 4 slips");
  assert.equal(album.format("已收集 40 / 40 枚邮票\n零号唱片已归档"), "40 / 40 stamps\nRecord 00 filed");
  assert.equal(album.format("已有 1 人解锁"), "1 unlock");
  assert.equal(album.format("已有 1,234 人解锁"), "1,234 unlocks");
  assert.equal(album.format("移交单 A　·　第 2 联"), "Slip A · Copy 2");
  assert.equal(album.format("空唱片套　·　还缺 1 张移交单"), "Empty sleeve · 1 slip missing");
  assert.equal(album.format("查看线索，未获得 00"), "View clue for locked stamp 00");
  for (const title of ["重生", "WATER", "首页", "X · $1 $&"]) {
    assert.equal(album.format(`移除 ${title}`), `Remove ${title}`);
  }
  for (const invalid of ["constructor　/　已获得", "移交单 E　·　第 2 联", "移除 ", "已有 2,3 人解锁"]) {
    assert.equal(album.format(invalid), undefined);
  }
});

test("all platform-specific bookmark prompts have an English equivalent", () => {
  assert.ok(awards.labels[generalBookmarkMethod.text]);
  for (const userAgent of [
    "MicroMessenger", "iPhone CriOS/1", "iPhone FxiOS/1", "iPhone Version/26 Safari/",
    "iPhone Version/18 Safari/", "Android Firefox/1", "Android Chrome/1", "Macintosh Version/18 Safari/",
    "Windows NT Chrome/1", "Macintosh Chrome/1",
  ]) {
    assert.ok(awards.labels[bookmarkMethod(userAgent, 0).text], userAgent);
  }
});
