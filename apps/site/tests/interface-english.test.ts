import assert from "node:assert/strict";
import test from "node:test";
import { englishControlLabel } from "../src/lib/interface-english.js";

test("English download controls cover both the original and adaptive source selection flows", () => {
  const original = "仅适用于有备用线路的 Arcaea、Phigros 图片和部分视频。自动模式默认优先 Cloudflare，检测只判断能否连接，不测速。";
  const adaptive = "双线路文件在中国大陆按大小和雨云余量自动选线，其他地区或信息不足时优先 Cloudflare。仅检测连通性，不测速。";
  assert.match(englishControlLabel(original)!, /Auto prefers Cloudflare/);
  assert.match(englishControlLabel(adaptive)!, /mainland China.*file size.*RainYun.*Cloudflare/i);
  assert.equal(englishControlLabel("下载时自动选择"), "Auto at download time");
  assert.equal(englishControlLabel("当前首选 雨云"), "Preferred: RainYun");
  assert.equal(englishControlLabel("当前首选 Cloudflare"), "Preferred: Cloudflare");
  assert.equal(englishControlLabel("雨云（首选）"), "RainYun (preferred)");
  assert.equal(englishControlLabel("自动选择"), "Auto");
  assert.equal(englishControlLabel("正在选择下载线路…"), "Choosing a download source…");
  assert.equal(englishControlLabel("自动（播放 Cloudflare）"), "Auto (play via Cloudflare)");
  assert.equal(englishControlLabel("自动（雨云）"), "Auto (RainYun)");
  assert.equal(englishControlLabel("Cloudflare 不可用 · 雨云 可连接"), "Cloudflare unavailable · RainYun reachable");
  assert.equal(englishControlLabel("Cloudflare 超时 · 雨云 无法确认。未切换线路，可稍后重试。"), "Cloudflare timed out · RainYun unknown. Source unchanged. Try again later.");
  assert.equal(englishControlLabel("下载 · 雨云"), "Download · 雨云");
});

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
  assert.equal(englishControlLabel("全部游戏 · 全部日期"), "All games · All dates");
  assert.equal(englishControlLabel("Arcaea · 2026-12-21 之前（不含当天）"), "Arcaea · Before 2026-12-21");
  assert.equal(englishControlLabel("导入 1 项收藏"), "Import 1 item");
  assert.equal(englishControlLabel("导入 200 项收藏"), "Import 200 items");
  assert.match(englishControlLabel("重复 2 项，保留原有收藏和分组。超出收藏上限，跳过 3 项。")!, /2.*3/);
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
    assert.equal(englishControlLabel("查看分类9 类：" + name), (name === "范式：起源" ? "Paradigm: Reboot" : name) + ": browse 9 types");
  }
  assert.equal(englishControlLabel("备用下载原图 12"), "Backup 12");
  assert.equal(englishControlLabel("下载原图 3"), "Original 3");
  for (const value of ["", "constructor", "__proto__", "1 项资源额外内容", "下载 · ", "abc项资源", "找到 -3 项资源", "AXION"]) {
    assert.equal(englishControlLabel(value), undefined);
  }
});
