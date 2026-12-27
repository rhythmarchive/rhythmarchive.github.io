import assert from "node:assert/strict";
import test from "node:test";
import { format, keys, labels } from "../src/lib/english-browse.js";
import { englishControlLabel } from "../src/lib/interface-english.js";

const render = (text: string) => format(text, englishControlLabel);

test("browse controls keep the exact search term, artwork title and chart credit", () => {
  for (const name of ["首页", "曲绘", "Artist - $&", "× ×", "検索：À", "✨", "ＡＢ", "0", "<img>", "__proto__"]) {
    assert.equal(render("选择 " + name), "Select " + name);
    assert.equal(render("取消选择 " + name), "Deselect " + name);
    assert.equal(render("移除筛选：搜索：" + name), "Remove filter: Search: " + name);
    assert.equal(render("谱师：" + name), "Charter: " + name);
    assert.equal(render(name + " 点击查看大图（超分版）"), "Enlarge " + name + " (upscaled)");
    assert.equal(render(name), undefined);
  }
});

test("gallery and ZIP status messages retain counts and distinguish one item", () => {
  for (const n of [0, 1, 2, 30, 1000, 100000]) {
    const count = n.toLocaleString("en-US");
    const items = count + (n === 1 ? " item" : " items");
    assert.equal(render(`曲绘 · ${count} 项`), "Covers · " + items);
    assert.equal(render(`将下载当前全部 ${count} 项结果。`), "Your ZIP will contain " + items + ".");
    assert.equal(render(`${n} 个结果`), n + (n === 1 ? " result" : " results"));
  }
  assert.equal(render("仅下载图片 01（共 18 张）"), "Image 01 only (1 of 18 images)");
  assert.equal(render("仅下载默认图片（共 2 张）"), "Default image only (1 of 2 images)");
  assert.equal(render("仅下载站台 $& · 原图 1（共 9 张）"), "站台 $& · Original 1 only (1 of 9 images)");
  assert.equal(render("本次 1 项 · 正在下载 0 / 1"), "1 item · Downloading 0 / 1");
  assert.match(render("已打包 1 项，3 项失败：A、等待等等。已保留失败项，可重新下载。")!, /A、等待等 and more/);
  assert.match(render("本次 3 项 · 已打包 2 项，1 项失败：$&首页。请单独重试。")!, /3 items.*2 added.*1 failed.*\$&首页/u);
  assert.equal(render("本次 1 项 · 本次 1 项 · 取消"), undefined);
  assert.equal(render("本次 1 项 · constructor"), undefined);
  assert.equal(render("当前匹配 2 项，单次最多 3 项"), undefined);
});

test("filters and image comparison translate visual and assistive labels together", () => {
  assert.equal(render("BPM最小值"), "Minimum BPM");
  assert.equal(render("点按或拖动柱条，快速选择BPM区间"), "Click or drag to select a BPM range");
  assert.equal(render("查找加入版本"), "Find version");
  assert.equal(render("曲包：全部"), "Pack: All");
  assert.equal(render("定位 光与对立 路径"), "Go to path: 光与对立");
  assert.equal(render("原图 15%，超分版 85%"), "Original 15%, upscaled 85%");
  assert.equal(render("谱面定数最小值"), "Minimum chart constant");
  assert.equal(render("难度等级：1～5 ×"), "Level 1–5 ×");
  assert.equal(render("移除筛选：谱面定数 1.5～3.0"), "Remove filter: Chart constant 1.5–3.0");
  assert.equal(render("已切换到 雨云 线路。"), "Switched to RainYun.");
  assert.equal(labels["重试预览"], "Retry preview");
  assert.equal(keys["browse.related"], "Related items");
});

test("artist names stay literal while generated counts and image ordinals translate", () => {
  assert.equal(render("画师作品 · 水色 · 2 项"), "Art by this illustrator · 水色 · 2 items");
  assert.equal(render("跨游戏同曲 · $& · 2 款游戏"), "Same song in other games · $& · 2 games");
  assert.equal(render("曲师作品 · $& · 曲绘"), "Music by this artist · $& · 曲绘");
  assert.equal(render("原曲 · 曲师作品 · 1 项"), "原曲 · Music by this artist · 1 item");
  assert.equal(render("下载 · 图片 01"), "Download · Image 01");
  assert.equal(render("查看图片 01"), "View image 01");
  assert.equal(render("图片 01 · 原图 3"), "Image 01 · Original 3");
  assert.equal(render("图片 01"), "Image 01");
  assert.equal(render("18 张图片"), "18 images");
});
