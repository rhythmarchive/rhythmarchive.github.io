import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";
import { chartDataVersionIssues, projectCatalog, selectPreviewRendition } from "../src/lib/catalog-projection.js";
import { formatPublicApkBytes, parsePublicArcaeaApkManifest } from "../src/lib/apk.js";
import { uniqueZipFilename } from "../src/lib/batch.js";
import { selectCardPreview } from "../src/lib/card-preview.js";
import { galleryCardView, publicResourceCardView } from "../src/lib/card-view-model.js";
import { galleryCard } from "../src/lib/gallery-projection.js";
import { displayDifficultyLabel, displayFilterDifficultyLabel, displayVariantLabel, GAME_CONFIG, primaryCategorySlug, type GameId } from "../src/lib/game-config.js";
import { formatImageDimensions } from "../src/lib/format.js";
import { formatContentVersion, formatGameUpdatedAt, isRecentlyUpdated, publicContentVersion, sortPublicGames } from "../src/lib/game-index.js";
import { rankRelatedResources } from "../src/lib/related.js";
import { isBrowseGame } from "../src/lib/browse-gallery.js";
import { getCategoryBrowseConfig } from "../src/lib/category-browse.js";
import { chartDifficultyHistogram, matchesChartFilters } from "../src/lib/chart-filters.js";
import { buildRangeHistogram, histogramBins, numericIntervals } from "../src/lib/range-histogram.js";
import { numericRange, parseRangeValue, snapRangeValue, rangeTicks } from "../src/lib/numeric-range.js";
import { R2_DOWNLOADS_ENABLED, GISCUS_CONFIG, GITHUB_DISCUSSIONS_URL, GITHUB_RELEASES_URL, GITHUB_REPOSITORY_URL } from "../src/lib/site-config.js";
import { compareNaturalText, rankSearchEntries } from "../src/lib/search.js";
import { createUrlHelpers, sitePath } from "../src/lib/url.js";
import { getBrowseGalleryBuild, getPublicNavigationGames, getSiteData, loadCategoryBrowseProjections, loadFormalBrowseProjections, loadFormalCatalog } from "../src/lib/site-data.js";
import { formatArcaeaAddedVersion } from "../src/lib/public-display.js";
import type { PublicResource, PublicSearchEntry } from "../src/lib/types.js";

const catalog = loadFormalCatalog();
const GAMES = Object.keys(GAME_CONFIG) as GameId[];
const rosBaseUrl = "https://rhythm-assets.cn-nb1.rains3.com";
const siteRoot = path.resolve(process.cwd(), "apps", "site");

test('every Catalog video has matching R2 and ROS download sources', () => {
  const copies = JSON.parse(fs.readFileSync(path.resolve('catalog/r2-downloads.json'), 'utf8')) as Record<string, number>;
  const keys = new Set<string>();
  for (const resource of getSiteData().resources.filter(resource => resource.resourceType === 'video')) {
    for (const variant of resource.variants) {
      const original = variant.original!;
      const url = new URL(original.url);
      const key = url.pathname.slice(1);
      assert.equal(url.origin, 'https://dl.rhythmarchive.top');
      assert.equal(original.fallbackUrl, `${rosBaseUrl}/${key}`);
      assert.equal(copies[key], original.sizeBytes);
      keys.add(key);
    }
  }
  assert.ok(keys.size > 0);
  assert.deepEqual(keys, new Set(Object.keys(copies).filter(key => key.endsWith('/mp4'))));
});

test('verified media and previews share the same origin policy across games', () => {
  const copies=JSON.parse(fs.readFileSync(path.resolve('catalog/r2-downloads.json'),'utf8')) as Record<string,number>;
  let previews=0;
  for(const resource of getSiteData().resources)for(const variant of resource.variants){
    for(const asset of [...Object.values(variant.preview),...variant.originals??[],variant.upscaled]){
      if(!asset?.url)continue;
      const url=new URL(asset.url),key=url.pathname.slice(1);
      const mirrored = (asset.mime === 'video/mp4' || R2_DOWNLOADS_ENABLED && ['arcaea','phigros'].includes(resource.game)) && Object.hasOwn(copies,key);
      assert.equal(url.origin,mirrored?'https://dl.rhythmarchive.top':rosBaseUrl);
      if(mirrored && key.endsWith('/webp'))previews++;
    }
  }
  if(R2_DOWNLOADS_ENABLED)assert.ok(previews>0);
});

test("Arcaea added-version labels keep only major and minor components", () => {
  assert.equal(formatArcaeaAddedVersion("6.13.10"), "6.13");
  assert.equal(formatArcaeaAddedVersion("3.5.3"), "3.5");
  assert.equal(formatArcaeaAddedVersion("6.13"), "6.13");
});

test("generic gallery chart filters keep difficulty, level, and constant on one chart", () => {
  const resource = testResource({
    charts: [
      { difficulty: "I", level: "3", constant: "3.0" },
      { difficulty: "IV", level: "13", constant: "13.2" },
    ],
  });
  assert.equal(matchesChartFilters(resource, { difficulties: ["I"], constantRange: { min: 12, max: 14 } }), false);
  assert.equal(matchesChartFilters(resource, { difficulties: ["IV"], levels: ["13"], constantRange: { min: 12, max: 14 } }), true);
});

test("game updates invalidate old chart metadata even with unchanged display grades", () => {
  const source = catalog.resources.find((r) => r.game === "rotaeno" && r.resourceType === "jacket" && r.lifecycle.status === "published")!;
  const resource = { ...source, metadata: { ...source.metadata, chartDataVersion: "2.27.0" } };
  assert.deepEqual(chartDataVersionIssues([resource], { rotaeno: "2.27.0" }), []);
  assert.match(chartDataVersionIssues([resource], { rotaeno: "2.28.0" })[0]!, /need chart metadata review/u);
  assert.equal(chartDataVersionIssues([{ ...resource, metadata: { ...resource.metadata, chartDataVersion: undefined } }], { rotaeno: "2.27.0" }).length, 1);
  const updated = getSiteData().resources.find((r) => r.game === "rotaeno" && r.displayTitle === "Beat Rise");
  assert.equal(updated?.charts?.find((c) => c.difficulty === "IV")?.level, "12+");
  assert.equal(updated?.charts?.find((c) => c.difficulty === "IV")?.constant, undefined);
  const resolved = getSiteData().resources.find((r) => r.resourceId === "fed833e2-2e77-7067-a6fe-06497db769d2");
  assert.deepEqual(resolved?.charts?.filter((c) => ["I", "II", "III"].includes(c.difficulty)).map((c) => c.constant), ["3.0", "6.0", "11.7"]);
});

test("every published resource is public, except the kinds the site deliberately hides", () => {
  const visible = new Set(getSiteData().resources.map((resource) => resource.resourceId));
  const hidden = (resource: (typeof catalog.resources)[number]): boolean => resource.resourceType === "rizcard"
    || (resource.resourceType === "startup" && resource.game !== "rotaeno")
    || (resource.resourceType === "story-texture" && resource.metadata.storyVisualKind !== "vn-cg");
  const published = catalog.resources.filter((resource) => resource.lifecycle.status === "published");
  assert.deepEqual(published.filter((resource) => visible.has(resource.id) === hidden(resource)).map((resource) => `${resource.game} ${resource.resourceType} ${resource.id}`), []);
  assert.equal(visible.size, published.filter((resource) => !hidden(resource)).length);
  assert.equal(getSiteData().games.reduce((total, game) => total + game.categories.reduce((sum, category) => sum + category.count, 0), 0), visible.size);
});

test("jacket galleries keep constant histograms and only verified integer-only games use level ranges", () => {
  const data = getSiteData();
  for (const game of GAMES) {
    const config = getCategoryBrowseConfig(game, "jacket", data.galleries[`${game}/jacket`] ?? []);
    assert.ok(!config.facets.some((f) => f.key === "level" && !f.range), `${game}: level dropdown remains`);
    const constant = config.facets.find((f) => f.key === "constant");
    if (game === "dynamix") {
      assert.equal(constant, undefined, "integer fallback must not fabricate Catalog constants");
      const integer = config.facets.find((f) => f.key === "level");
      assert.ok(integer?.range && integer.histogram);
      assert.equal(integer.label, "难度等级");
      assert.deepEqual(integer.range, { min: 1, max: 15, step: 1 });
      assert.equal(integer.histogram.binSteps, 1, "each integer level gets its own bar");
    }
    else {
      // A game without verified constants must not show the filter at all.
      const known = data.resources.some((resource) => resource.game === game && resource.charts?.some((chart) => chart.constant));
      assert.equal(Boolean(constant?.range && constant.histogram), known, `${game}: constant histogram`);
      if (!known) assert.equal(constant, undefined, game);
    }
  }
  assert.ok(!getCategoryBrowseConfig("arcaea", "character", data.galleries["arcaea/character"] ?? []).facets.some((f) => f.key === "constant"));
  assert.equal(matchesChartFilters({ charts: [{ difficulty: "HARD", level: "12" }] }, { levelRange: { min: 12, max: 12 } }), true);
  assert.equal(matchesChartFilters({ charts: [{ difficulty: "HARD", level: "12" }] }, { constantRange: { min: 0, max: 15 } }), false);
  assert.equal(matchesChartFilters({ charts: [{ difficulty: "HARD", constant: "12.5", available: false }] }, { constantRange: { min: 0, max: 15 } }), false);
});

test("the exact last value keeps a visible bin and each result counts once", () => {
  const axis = { min: 1, max: 12, step: .1 };
  const histogram = buildRangeHistogram([[[11.9, 11.9], [12, 12]], [[12, 12]], [[12.9, 12.9]]], axis, true);
  const bins = histogramBins(histogram);
  assert.equal(bins[0]?.left, 0);
  assert.deepEqual(bins.at(-1), { count: 2, low: 12, high: 12, left: bins.at(-1)!.left, right: 100 });
  assert.ok(bins.at(-1)!.left < 100);
  for (let i = 1; i < bins.length; i++) assert.ok(Math.abs(bins[i]!.left - bins[i - 1]!.right) < 1e-9);
});

test("numeric axes retain fractional BPM extremes, handle invalid input and skip singleton domains", () => {
  const intervals = numericIntervals(["7.03125", "60~343", "-1", "oops 99", "0", ""]);
  assert.deepEqual(intervals, [[7.03125, 7.03125], [60, 343]]);
  const range = numericRange(intervals)!;
  assert.equal(range.min, 7.03125);
  assert.equal(range.max, 343);
  assert.equal(snapRangeValue(7, range), range.min);
  assert.equal(snapRangeValue(999, range), range.max);
  assert.equal(snapRangeValue(range.min + range.step, range), 7.03126);
  assert.equal(parseRangeValue("", 7.03125), 7.03125);
  assert.equal(parseRangeValue("Infinity", 7.03125), 7.03125);
  assert.equal(rangeTicks(range).at(-1), 343);
  assert.equal(numericRange([[12, 12]]), undefined);
});

test("generic difficulty histograms match selected chart rows for decimal and integer games", () => {
  const data = getSiteData();
  for (const game of GAMES.filter((slug) => !isBrowseGame(slug))) {
    const resources = data.galleries[`${game}/jacket`]!;
    const config = getCategoryBrowseConfig(game, "jacket", resources);
    const key = game === "dynamix" ? "level" : "constant";
    const range = config.facets.find((facet) => facet.key === key)?.range;
    if (!range) continue;
    const names = config.facets.find((facet) => facet.key === "chart")!.options;
    for (const { value: name } of names) {
      const histogram = chartDifficultyHistogram(resources, range, key, [name]);
      for (const [index, { low: min, high: max, count }] of histogramBins(histogram).entries()) {
        const criteria = { difficulties: [name], ...(key === "level" ? { levelRange: { min, max } } : { constantRange: { min, max } }) };
        assert.equal(count, resources.filter((resource) => matchesChartFilters(resource, criteria)).length, `${game} ${name}: bucket ${index}`);
      }
    }
  }
  const missing = chartDifficultyHistogram([{ charts: [{ difficulty: "HARD", level: "13" }] }], { min: 1, max: 15, step: .1 }, "constant", ["HARD"])!;
  assert.ok(missing.counts.every((count) => count === 0), "unknown constants never become displayed levels");
});

test("missing constants in other games never inherit the Dynamix level fallback", () => {
  for (const game of GAMES.filter((slug) => slug !== "dynamix")) {
    const resources = getSiteData().galleries[`${game}/jacket`]!.map((r) => ({ ...r, facets: { ...r.facets, constant: [] }, charts: [], specialCharts: [] }));
    const config = getCategoryBrowseConfig(game, "jacket", resources);
    assert.ok(!config.facets.some((f) => f.key === "level" || f.key === "constant"), game);
  }
});

test("Arcaea jacket charts follow independent difficulty artwork and shared fallback", () => {
  const resources = getSiteData().resources;
  const chartsFor = (resourceId: string) => resources.find((resource) => resource.resourceId === resourceId)?.charts?.map((chart) => [chart.difficulty, chart.level]);
  assert.deepEqual(chartsFor("01a00090-376c-79c6-8715-613b459b6f7c"), [["PST", "4"]]);
  assert.deepEqual(chartsFor("01a00090-388e-71ec-93e8-4c7433481491"), [["PRS", "8"]]);
  assert.deepEqual(chartsFor("01a00090-39b8-7c9a-9f6e-daa351b4f56d"), [["FTR", "9+"]]);
  assert.deepEqual(chartsFor("01a00091-7f10-7b3c-9977-8aaa7baef3f9"), [["BYD", "9+"]]);
  assert.deepEqual(chartsFor("01a00091-8036-71fb-a250-a48656c9d12f"), [["FTR", "9"], ["PRS", "7"], ["PST", "4"]]);
  assert.deepEqual(chartsFor("01a00091-2f1b-73ed-b138-02fd0bbd8de7"), [["FTR", "11"], ["PRS", "9"], ["PST", "6"]]);
  const browse = loadFormalBrowseProjections();
  for (const song of browse.arcaea.songs) {
    for (const artwork of song.artworks.filter((artwork) => artwork.resourceId && artwork.difficultyClass)) {
      const resource = resources.find((resource) => resource.resourceId === artwork.resourceId);
      assert.ok(resource?.charts?.length, `${song.songId}: independent jacket retains its chart`);
      assert.ok(resource.charts.every((chart) => chart.difficulty === artwork.difficultyClass), song.songId);
    }
  }
  // Song-level Browse still filters and switches artwork using the full chart list.
  assert.deepEqual(browse.arcaea.songs.find((song) => song.songId === "tothefurthestdream")?.charts.map((chart) => chart.difficultyClass), ["FTR", "PRS", "PST"]);
});

test("jacket details expose the unified chart field and user-facing identity metadata", () => {
  assert.equal(GAME_CONFIG.rizline.metadataLabels.songId, undefined);
  assert.equal(GAME_CONFIG.rizline.metadataLabels.gameVersion, undefined);
  assert.equal(GAME_CONFIG.rizline.metadataLabels.specialArtId, undefined);
  assert.equal(GAME_CONFIG.rotaeno.metadataLabels.metadataStatus, undefined);
  assert.equal(GAME_CONFIG.rotaeno.metadataLabels.gameVersion, undefined);
  assert.equal(GAME_CONFIG["paradigm-reboot"].metadataLabels.songId, undefined);
  assert.equal(GAME_CONFIG["paradigm-reboot"].metadataLabels.gameVersion, undefined);
  assert.equal(GAME_CONFIG.orzmic.metadataLabels.musicId, undefined);
  assert.equal(GAME_CONFIG.orzmic.metadataLabels.fileName, undefined);
  assert.equal(GAME_CONFIG.infalsus.metadataLabels.gameVersion, "加入版本");
  const siteData = getSiteData();
  for (const game of GAMES) {
    const jackets = siteData.resources.filter((resource) => resource.game === game && resource.resourceType === "jacket");
    assert.ok(jackets.every((resource) => Array.isArray(resource.charts)));
  }
  const infalsusJacket = siteData.resources.find((resource) => resource.game === "infalsus" && resource.resourceType === "jacket" && resource.metadata.songId === "2");
  assert.equal(infalsusJacket?.metadata.gameVersion, "1.0.3");
  assert.deepEqual(infalsusJacket?.charts?.map((chart) => [chart.difficulty, chart.level]), [["MIN", "1"], ["EVO", "5"], ["ULT", "9"], ["FBD", "11"]]);
  const phigrosJacket = siteData.resources.find((resource) => resource.game === "phigros" && resource.resourceType === "jacket" && resource.metadata.songName === "000 -Ain Soph Aur-");
  assert.deepEqual(phigrosJacket?.charts?.map((chart) => [chart.difficulty, chart.level, chart.constant, chart.noter]), [["EZ", "2", "2.5", "Magazet"], ["HD", "8", "8.4", "Magazet"], ["IN", "14", "14.4", "啊0哒0咔0哟 & Dilated"]]);
  const mainStory9Song = siteData.resources.find((resource) => resource.game === "phigros" && resource.resourceType === "jacket" && resource.metadata.songName === "Entrance to the Chaos");
  assert.equal(mainStory9Song?.metadata.pack, "Chapter 9");
  assert.deepEqual(mainStory9Song?.charts?.map((chart) => [chart.difficulty, chart.level, chart.constant]), [["EZ", "8", "8.8"], ["HD", "13", "13.7"], ["IN", "16", "16.8"], ["AT", "17", "17.6"]]);
  const unavailableAtSong = siteData.resources.find((resource) => resource.game === "phigros" && resource.resourceType === "jacket" && resource.metadata.songName === "About The Universe");
  assert.equal(unavailableAtSong?.metadata.pack, "Chapter 9");
  assert.deepEqual(unavailableAtSong?.charts?.map((chart) => [chart.difficulty, chart.level]), [["EZ", "4"], ["HD", "9"], ["IN", "14"]]);
  const rotaenoJacket = siteData.resources.find((resource) => resource.game === "rotaeno" && resource.resourceType === "jacket" && resource.metadata.songId === "abstruse-dilemma");
  assert.deepEqual(rotaenoJacket?.charts?.map((chart) => [chart.difficulty, chart.level, chart.constant]), [["I", "3", "3.0"], ["II", "7", "7.0"], ["III", "12", "12.3"], ["IV", "14", "14.0"]]);
  assert.equal(rotaenoJacket?.charts?.find((chart) => chart.difficulty === "I")?.noter, "AxEradaS");
  assert.ok(rotaenoJacket?.charts?.every((chart) => chart.status === "available"));
  const orzmicJacket = siteData.resources.find((resource) => resource.game === "orzmic" && resource.resourceType === "jacket" && resource.metadata.musicId === 0);
  assert.equal(orzmicJacket?.displayTitle, "雨霖铃");
  assert.equal(orzmicJacket?.artist, "Alan Mackin");
  assert.equal(orzmicJacket?.metadata.coverPainter, "镜璃");
  assert.deepEqual(orzmicJacket?.charts?.map((chart) => [chart.difficulty, chart.constant, chart.notes, chart.noter]), [["EASY", "1.0", 113, "尘云星白"], ["NORMAL", "4.5", 277, "尘云星白"], ["HARD", "7.8", 569, "尘云星白"]]);
  assert.deepEqual(orzmicJacket?.charts?.map((chart) => chart.level), ["1", "4", "7"]);
  const orzmicFacets = getCategoryBrowseConfig("orzmic", "jacket", siteData.galleries["orzmic/jacket"] ?? []);
  const constants = siteData.galleries["orzmic/jacket"]!.flatMap(resource => resource.charts?.map(chart => Number(chart.constant)) ?? []).filter(Number.isFinite);
  assert.deepEqual(orzmicFacets.facets.find((facet) => facet.key === "constant")?.range, { min: Math.min(...constants), max: Math.max(...constants), step: 0.1 });
  assert.ok(orzmicFacets.sortOptions.some((option) => option.value === "level-desc"));
  assert.deepEqual(orzmicFacets.facets.find((facet) => facet.key === "chart")?.options.map((option) => option.value), ["EASY", "NORMAL", "HARD", "SPECIAL"]);
  assert.ok(orzmicFacets.facets.some((facet) => facet.key === "bpm" && facet.range));
  assert.equal(displayDifficultyLabel("INSCRIBED", "arcaea"), "Inscribed");
  assert.equal(displayFilterDifficultyLabel("INSCRIBED", "arcaea"), "INS");
  const inscribed = siteData.resources
    .filter((resource) => resource.game === "arcaea" && resource.resourceType === "jacket")
    .flatMap((resource) => (resource.charts ?? []).filter((chart) => chart.difficulty === "INSCRIBED").map(() => resource.metadata.songId));
  assert.deepEqual(new Set(inscribed), new Set(["dreadarea", "rivenpilgrim", "cataclysmcry", "deinosphainein"]));
  const rotaenoFacets = getCategoryBrowseConfig("rotaeno", "jacket", siteData.galleries["rotaeno/jacket"] ?? []).facets;
  assert.deepEqual(rotaenoFacets.slice(0, 2).map((facet) => facet.label), ["谱面难度", "曲包"]);
  assert.ok(rotaenoFacets.findIndex((facet) => facet.key === "pack") < rotaenoFacets.findIndex((facet) => facet.key === "constant"));
  assert.ok(rotaenoFacets.findIndex((facet) => facet.key === "version") < rotaenoFacets.findIndex((facet) => facet.key === "constant"));
  assert.ok(rotaenoFacets.some((facet) => facet.key === "pack"));
  assert.ok(rotaenoFacets.some((facet) => facet.key === "bpm" && facet.range));
  assert.ok(rotaenoFacets.some((facet) => facet.key === "version"));
  assert.equal(rotaenoFacets.find((facet) => facet.key === "chart")?.options.find((option) => option.value === "IV_Alpha")?.label, "Ⅳ-α");
  const rotaenoConstantFacet = rotaenoFacets.find((facet) => facet.key === "constant");
  assert.ok(rotaenoConstantFacet?.options.some((option) => option.value === "12.3"));
  assert.deepEqual(rotaenoConstantFacet?.range, { min: 1, max: 14.6, step: 0.1 });
  const rotaenoWithoutCharts = siteData.resources.find((resource) => resource.game === "rotaeno" && resource.resourceType === "jacket" && resource.chartDataStatus === "unavailable");
  assert.ok(rotaenoWithoutCharts);
  const rizlineJacket = siteData.resources.find((resource) => resource.game === "rizline" && resource.resourceType === "jacket");
  assert.equal(rizlineJacket?.chartDataStatus, "available");
  assert.ok(rizlineJacket?.charts?.every((chart) => chart.constant && chart.noter && chart.notes && chart.combo));
  assert.ok(rizlineJacket?.charts?.some((chart) => chart.notes !== chart.combo));
  assert.equal(typeof rizlineJacket?.metadata.songId, "string");
  assert.equal(typeof rizlineJacket?.metadata.gameVersion, "string");
});

test("Rotaeno cover ownership follows native references instead of misleading filenames", () => {
  const data = getSiteData();
  const byId = new Map(data.resources.map((r) => [r.resourceId, r]));
  const charts = (id: string) => byId.get(id)!.charts?.map((c) => c.difficulty);
  assert.deepEqual(charts("71982ff4-5564-7e7d-b820-fc0e1521c896"), ["I", "II", "III"]);
  assert.deepEqual(charts("da2dc38b-ff66-71cc-9992-c2ffbf54affd"), ["IV"]);
  assert.deepEqual(charts("602048e0-917b-7754-9b38-5d058fa8dfa1"), ["I", "II", "III", "IV"]);
  assert.deepEqual(charts("67a818a8-6135-76f7-9541-ddab39e1e988"), []);
  const regular = byId.get("71982ff4-5564-7e7d-b820-fc0e1521c896")!;
  assert.equal(matchesChartFilters(regular, { difficulties: ["IV"], constantRange: { min: 12, max: 13 } }), false);
  const unresolved = catalog.resources.filter((r) => r.game === "rotaeno" && r.metadata.chartArtworkStatus === "unresolved");
  assert.equal(unresolved.length, 9);
  for (const r of unresolved) {
    assert.deepEqual(charts(r.id), []);
    assert.ok(byId.get(r.id)?.variants.length, "unknown chart ownership must not remove the artwork");
  }
});

test("Paradigm updates publish song Resources with client chart metadata and image-only public downloads", () => {
  const paradigmResources = catalog.resources.filter((resource) => resource.game === "paradigm-reboot" && resource.lifecycle.status === "published");

  assert.equal(new Set(paradigmResources.map((resource) => resource.metadata.songId)).size, paradigmResources.length);
  const resourceIds = new Set(paradigmResources.map((resource) => resource.id));
  const paradigmVariants = catalog.variants.filter((variant) => resourceIds.has(variant.resourceId));
  const paradigmRenditions = catalog.renditions.filter((rendition) => paradigmVariants.some((variant) => variant.id === rendition.variantId));
  assert.ok(paradigmVariants.length >= paradigmResources.length);
  assert.equal(paradigmRenditions.filter((rendition) => rendition.renditionType === "original").length, paradigmVariants.length);
  assert.equal(paradigmRenditions.filter((rendition) => rendition.renditionType === "thumbnail-320").length, paradigmVariants.length);
  assert.equal(paradigmRenditions.filter((rendition) => rendition.renditionType === "thumbnail-640").length, paradigmVariants.length);
  assert.equal(paradigmRenditions.filter((rendition) => rendition.renditionType === "thumbnail-1280").length, paradigmVariants.length);
  const paradigmObjects = new Set(paradigmRenditions.map((rendition) => rendition.objectId));
  // Private music/chart additions must not require editing public image-site tests.
  assert.ok([...paradigmObjects].some((objectId) => catalog.objects.find((object) => object.id === objectId)?.mime === "audio/ogg"));
  assert.ok([...paradigmObjects].some((objectId) => catalog.objects.find((object) => object.id === objectId)?.mime === "application/octet-stream"));

  const siteData = getSiteData();
  const projected = siteData.resources.filter((resource) => resource.game === "paradigm-reboot");
  assert.deepEqual(new Set(projected.map(resource => resource.resourceId)), resourceIds);
  assert.ok(projected.every((resource) => resource.resourceType === "jacket"));
  const chartRenditionCount = (resource: (typeof projected)[number]) => paradigmRenditions.filter((rendition) => rendition.variantId === resource.variants.find((variant) => variant.preferred)?.variantId && rendition.renditionType === "chart").length;
  assert.ok(projected.every(resource => (resource.charts?.length ?? 0) >= chartRenditionCount(resource)));
  assert.ok(projected.every(resource => new Set(resource.charts?.map(chart => chart.difficulty)).size === resource.charts?.length));
  const phasebreak = projected.find((resource) => resource.metadata.songId === "phasebreak");
  assert.equal(phasebreak?.displayTitle, "PHASEBREAK");
  assert.equal(phasebreak?.artist, "Zekk");
  assert.ok(projected.some((resource) => resource.charts?.some((chart) => chart.level === "17")));
  assert.ok(projected.every((resource) => !resource.charts?.some((chart) => chart.level === "17+")));
  assert.deepEqual(phasebreak?.charts?.map((chart) => [chart.difficulty, chart.level, chart.constant, chart.noter]), [
    ["DET", "5", "5.0", "SCREWCAT"],
    ["IVD", "10", "10.5", "SCREWCAT"],
    ["MSV", "15+", "15.8", "SCREWCAT"],
  ]);
  assert.ok(phasebreak?.searchTerms?.includes("SCREWCAT"));
  assert.equal(phasebreak?.charts?.length, 3);
  assert.ok(projected.every((resource) => resource.variants.every((variant) => !("attachments" in variant))));
  const innernorm = projected.find((resource) => resource.metadata.songId === "innernorm");
  const lynn = projected.find((resource) => resource.metadata.songId === "lynn");
  assert.ok(innernorm?.variants.some((variant) => variant.label === "CHAOTIC 封面"));
  assert.ok(lynn?.variants.some((variant) => variant.label === "Override 封面"));
  assert.equal(innernorm?.charts?.length, 4);
  const config = getCategoryBrowseConfig("paradigm-reboot", "jacket", siteData.galleries["paradigm-reboot/jacket"] ?? []);
  assert.deepEqual(config.facets.find((facet) => facet.key === "chart")?.options.map((option) => option.value), ["DET", "IVD", "MSV", "RBT", "CTC"]);
  assert.ok(config.facets.some((facet) => facet.key === "pack" && facet.options.length > 0));
  assert.ok(config.facets.some((facet) => facet.key === "bpm" && facet.range));
  assert.ok(config.facets.some((facet) => facet.key === "version" && facet.options.length > 0));
  assert.ok(config.facets.some((facet) => facet.key === "constant" && facet.range));
  assert.deepEqual(config.facets.filter((facet) => !facet.range).map((facet) => facet.key), ["chart", "pack", "version"]);
  assert.deepEqual(config.facets.filter((facet) => facet.range).map((facet) => facet.key), ["constant", "bpm"]);
  const versionFacet = config.facets.find((facet) => facet.key === "version");
  assert.ok(versionFacet?.options.every((option) => /^\d+(?:\.\d+)?$/u.test(option.value)));
  assert.ok(versionFacet?.options.every((option) => !option.value.includes(",")));
  const multiVersion = projected.find((resource) => typeof resource.metadata.updateVersion === "string" && resource.metadata.updateVersion.includes(","));
  assert.ok(multiVersion);
  assert.ok((multiVersion?.facets?.version ?? []).length > 1);
  assert.ok((multiVersion?.facets?.version ?? []).every((value) => /^\d+(?:\.\d+)?$/u.test(value)));
  assert.ok(config.sortOptions.some((option) => option.value === "updated-desc"));
  assert.ok(config.sortOptions.some((option) => option.value === "bpm-desc"));
  assert.ok(config.sortOptions.some((option) => option.value === "artist-desc" && option.label === "曲师 Z-A"));
  assert.ok(siteData.searchIndex.some((entry) => entry.game === "paradigm-reboot" && entry.keywords.includes("SCREWCAT")));
  // The search index is built from the final Resources, so everything the card and detail
  // surfaces display stays searchable for every entry of every game.
  const resourcesById = new Map(siteData.resources.map((resource) => [resource.resourceId, resource]));
  assert.ok(siteData.searchIndex.every((entry) => {
    const resource = resourcesById.get(entry.resourceId);
    return !!resource
      && entry.keywords.includes(resource.displayTitle)
      && (!resource.artist || entry.keywords.includes(resource.artist));
  }));
});

test("search carries every public Browse title and artist name but no internal file names", () => {
  const data = getSiteData();
  const resourceById = new Map(data.resources.map((resource) => [resource.resourceId, resource]));
  const findable = (resource: { resourceId: string; game: string }, query: string): boolean =>
    rankSearchEntries(data.searchIndex, query, { game: resource.game }).some((hit) => hit.resourceId === resource.resourceId);

  let checked = 0;
  for (const song of loadFormalBrowseProjections().arcaea.songs) {
    for (const name of [...song.titleAliases, ...song.artistAliases]) {
      if (name.length < 2) continue;
      for (const artwork of song.artworks) {
        const resource = artwork.resourceId ? resourceById.get(artwork.resourceId) : undefined;
        if (!resource) continue;
        checked += 1;
        assert.ok(findable(resource, name), `public Browse name not searchable: ${name}`);
      }
    }
  }
  assert.ok(checked > 1000, `expected the Arcaea Browse aliases to be sizable, saw ${checked}`);

  // An internal provenance file name must never become a search keyword.
  const sourceFilename = catalog.resources.flatMap((resource) => resource.provenance ?? []).map((entry) => entry.sourceFilename).find((name) => name && name.endsWith(".jpg"));
  assert.ok(sourceFilename);
  for (const entry of data.searchIndex) assert.ok(!entry.keywords.includes(sourceFilename), "internal source file name leaked into search");
});

test("public projection excludes local paths, credentials, and internal provenance", () => {
  const projection = projectCatalog(catalog, rosBaseUrl);
  const serialized = JSON.stringify(projection);
  assert.doesNotMatch(serialized, /[A-Z]:\\/iu);
  assert.doesNotMatch(serialized, /ROS_(?:ACCESS|SECRET)_KEY/iu);
  assert.doesNotMatch(serialized, /(?:provenance|sourceRelativePath|sourceSha256|objectId|objectKey|catalogSchemaVersion)/iu);
  assert.doesNotMatch(serialized, /attachments/iu);
  const hiddenCount = catalog.resources.filter((resource) => resource.lifecycle.status !== "published" || (resource.resourceType === "story-texture" && resource.metadata.storyVisualKind !== "vn-cg") || resource.resourceType === "rizcard" || (resource.resourceType === "startup" && resource.game !== "rotaeno")).length;
  assert.equal(projection.resources.length, catalog.resources.length - hiddenCount);
});

test("all Resources have unique stable detail routes", () => {
  const projection = projectCatalog(catalog, rosBaseUrl);
  const routes = projection.resources.map((resource) => resource.route);
  assert.equal(new Set(routes).size, projection.resources.length);
  assert.ok(routes.every((route) => /^\/r\/[0-9a-f-]+\/$/iu.test(route)));
});

test("preview selection never falls back to original or upscaled", () => {
  const original = { renditionType: "original" } as never;
  const upscaled = { renditionType: "upscaled" } as never;
  assert.equal(selectPreviewRendition([original, upscaled], "large"), undefined);
});

test("every catalog Resource shares one preview set across original and optional upscale", () => {
  const projection = projectCatalog(catalog, rosBaseUrl);
  const upscaled = projection.resources.filter((resource) => resource.upscaled);
  const upscaleVariantIds = new Set(catalog.renditions.filter(rendition => rendition.renditionType === "upscaled" && rendition.publishable).map(rendition => rendition.variantId));
  const expectedUpscaledIds = projection.resources.filter(resource => {
    const activeVariant = resource.variants.find(variant => variant.preferred) ?? resource.variants[0];
    return activeVariant && upscaleVariantIds.has(activeVariant.variantId);
  }).map(resource => resource.resourceId);
  assert.deepEqual(new Set(upscaled.map(resource => resource.resourceId)), new Set(expectedUpscaledIds));
  const sourceById = new Map(catalog.resources.map(resource => [resource.id, resource]));
  const arcaea70Upscaled = projection.resources.filter((resource) =>
    resource.game === "arcaea" &&
    resource.resourceType === "jacket" &&
    resource.metadata.gameVersion === "7.0.0c" &&
    Boolean(resource.upscaled),
  );
  assert.deepEqual(new Set(arcaea70Upscaled.map(resource => resource.resourceId)), new Set(expectedUpscaledIds.filter(id => { const resource = sourceById.get(id)!; return resource.game === "arcaea" && resource.resourceType === "jacket" && resource.metadata.gameVersion === "7.0.0c"; })));
  assert.ok(arcaea70Upscaled.every((resource) => resource.upscaled?.width === 3072 && resource.upscaled?.height === 3072));
  const arcaea7255Upscaled = projection.resources.filter((resource) =>
    resource.game === "arcaea" &&
    resource.resourceType === "jacket" &&
    resource.metadata.gameVersion === "7.0.255c" &&
    Boolean(resource.upscaled),
  );
  assert.deepEqual(new Set(arcaea7255Upscaled.map(resource => resource.resourceId)), new Set(expectedUpscaledIds.filter(id => { const resource = sourceById.get(id)!; return resource.game === "arcaea" && resource.resourceType === "jacket" && resource.metadata.gameVersion === "7.0.255c"; })));
  assert.equal(arcaea7255Upscaled[0]?.resourceId, "a0a4d486-1216-78d9-a3c6-ad6ff049b46a");
  assert.equal(arcaea7255Upscaled[0]?.upscaled?.width, 3072);
  assert.equal(arcaea7255Upscaled[0]?.upscaled?.height, 3072);
  assert.ok(upscaled.every((resource) => ["arcaea", "paradigm-reboot"].includes(resource.game) && resource.resourceType === "jacket"));
  assert.ok(upscaled.every((resource) => resource.variants.every((variant) => Boolean(variant.preview.small) && Boolean(variant.preview.medium) && Boolean(variant.preview.large))));
  const paradigmUpscaled = upscaled.filter((resource) => resource.game === "paradigm-reboot");
  assert.ok(paradigmUpscaled.every(r => r.variants.some(v => Boolean(v.upscaled))));
  assert.ok(paradigmUpscaled.every((resource) => resource.upscaled?.width === (resource.original?.width ?? 0) * 4 && resource.upscaled?.height === (resource.original?.height ?? 0) * 4));
  assert.ok(paradigmUpscaled.every((resource) => resource.variants.every((variant) => Boolean(variant.upscaled))));
});

test("Arcaea public titles use the real title segment and keep extraction markers out of SEO/search text", () => {
  const projection = projectCatalog(catalog, rosBaseUrl);
  const arcaeaResources = projection.resources.filter((resource) => resource.game === "arcaea");
  assert.ok(arcaeaResources.every((resource) => !/(?:_IDX|_BPM|_SIDE|\.(?:jpe?g|png|webp)|_optimization)/iu.test(resource.displayTitle)));
  const sample = projection.resources.find((resource) => resource.resourceId === "01a00090-2a2d-70ad-8998-bf48655bc664");
  assert.equal(sample?.displayTitle, "［筏］は云う。幾ら漂流すれど不撓の心さえ有れば軈て行到ると。");
  assert.equal(sample?.artist, "庭師");
});

test("upscaled resources expose the optional upscale download and non-upscaled resources do not", () => {
  const projection = projectCatalog(catalog, rosBaseUrl);
  assert.ok(projection.resources.filter((resource) => !resource.upscaled).every((resource) => !resource.variants.some((variant) => variant.upscaled)));
  assert.ok(projection.resources.filter((resource) => resource.game === "phigros").every((resource) => !resource.upscaled));
});

test("formal Giscus config is centralized and has a public Discussions fallback URL", () => {
  assert.equal(GISCUS_CONFIG.repo, "rhythmarchive/rhythmarchive.github.io");
  assert.equal(GISCUS_CONFIG.repoId, "R_kgDOT4hyIQ");
  assert.equal(GISCUS_CONFIG.categoryId, "DIC_kwDOT4hyIc4DDbnK");
  assert.equal(GITHUB_REPOSITORY_URL, "https://github.com/rhythmarchive/rhythmarchive.github.io");
  assert.equal(GITHUB_RELEASES_URL, "https://github.com/rhythmarchive/rhythmarchive.github.io/releases");
  assert.match(GITHUB_DISCUSSIONS_URL, /github\.com\/rhythmarchive\/rhythmarchive\.github\.io\/discussions/u);
});

test("unresolved variants never render as a difficulty", () => {
  assert.equal(displayVariantLabel({ variantKey: "default", semanticStatus: "unresolved" }), "其他版本");
  assert.equal(displayVariantLabel({ variantKey: "_256", semanticStatus: "resolved" }), "其他版本");
  assert.equal(displayVariantLabel({ variantKey: "default", semanticStatus: "resolved" }), "默认");
});

test("Phigros difficulty artwork keeps both EZ editions with distinct previews and downloads", () => {
  const resource = getSiteData().resources.find((resource) => resource.game === "phigros" && resource.displayTitle === "What do you want more than a Happy ending?");
  assert.ok(resource);
  const variants = resource.variants;
  assert.deepEqual(variants.map((variant) => variant.label).sort(), ["AT", "EZ · 4.0.1", "EZ · 4.2.0", "HD", "IN"]);
  assert.equal(new Set(variants.map((variant) => variant.preview.small?.url)).size, variants.length);
  assert.equal(new Set(variants.map((variant) => variant.original?.url)).size, variants.length);
  for (const variant of variants) {
    assert.ok(variant.preview.small);
    assert.ok(variant.original?.downloadFilename.endsWith(` - ${variant.label}.png`));
    assert.equal(displayVariantLabel({ variantKey: variant.label, semanticStatus: "unresolved" }), "其他版本");
  }
  assert.equal(resource.variants.find((variant) => variant.preferred)?.label, "AT");
});

test("download filenames are preserved from Catalog Renditions", () => {
  const projection = projectCatalog(catalog, rosBaseUrl);
  const source = catalog.renditions.find((rendition) => rendition.renditionType === "original");
  const resource = projection.resources.find((item) => item.original?.downloadFilename === source?.downloadFilename);
  assert.ok(resource);
  assert.equal(resource.original?.downloadFilename, source?.downloadFilename);
});

test("search ranks exact title before prefix, substring, artist, and keywords", () => {
  const entries: PublicSearchEntry[] = [
    { resourceId: "1", route: "/r/1/", title: "Test", game: "arcaea", category: "jacket", categoryLabel: "曲绘", keywords: [] },
    { resourceId: "2", route: "/r/2/", title: "Test Song", game: "arcaea", category: "jacket", categoryLabel: "曲绘", keywords: [] },
    { resourceId: "3", route: "/r/3/", title: "A Song", game: "arcaea", category: "jacket", categoryLabel: "曲绘", artist: "Test", keywords: [] },
  ];
  assert.deepEqual(rankSearchEntries(entries, "Test").map((entry) => entry.resourceId), ["1", "2", "3"]);
  assert.deepEqual(rankSearchEntries(entries, "").length, 0);
});

test("base path and object URL helpers support Organization Pages and project paths", () => {
  const urls = createUrlHelpers({ basePath: "/", origin: "https://rhythmarchive.github.io", rosBaseUrl });
  assert.equal(urls.sitePath("/arcaea/"), "/arcaea/");
  assert.equal(urls.absoluteUrl("/"), "https://rhythmarchive.github.io/");
  assert.equal(urls.objectUrl("objects/abc/image.jpg"), `${rosBaseUrl}/objects/abc/image.jpg`);
  const projectUrls = createUrlHelpers({ basePath: "/archive/", origin: "https://example.test", rosBaseUrl });
  assert.equal(projectUrls.sitePath("/r/id/"), "/archive/r/id/");
  assert.equal(projectUrls.sitePath("/"), "/archive/");
  assert.equal(projectUrls.absoluteUrl("/r/id/"), "https://example.test/archive/r/id/");
  assert.equal(sitePath("search/", "archive///"), "/archive/search/");
  assert.equal(projectUrls.objectUrl("objects/曲 绘/image #1.png"), `${rosBaseUrl}/objects/%E6%9B%B2%20%E7%BB%98/image%20%231.png`);
});

test("ZIP duplicate naming uses human-safe numbered suffixes", () => {
  const used = new Set<string>();
  const names = ["name.jpg", "name.jpg", "name.jpg", "name (2).jpg", "bad/name.jpg"].map((name) => uniqueZipFilename(used, name));
  assert.deepEqual(names, ["name.jpg", "name (2).jpg", "name (3).jpg", "name (2) (2).jpg", "bad_name.jpg"]);
});

test("homepage APK parser accepts GitHub/official downloads and rejects unsafe URLs", () => {
  const entry = (version: string) => ({
    version,
    versionCode: null,
    fileName: `Arcaea_${version}.apk`,
    fileSize: 1234,
    sha256: "a".repeat(64),
    publishedAt: "2026-08-15T00:00:00Z",
    downloads: {
      github: `https://github.com/rhythmarchive/rhythmarchive.github.io/releases/download/arcaea-apk-${version}/Arcaea_${version}.apk`,
      official: `https://arcaea-static.lowiro-cdn.net/download?filename=arcaea_${version}.apk`,
    },
  });
  assert.equal(parsePublicArcaeaApkManifest(undefined), null);
  const parsed = parsePublicArcaeaApkManifest({ schemaVersion: 2, game: "arcaea", generatedAt: "2026-08-15T00:00:00Z", latest: entry("6.17.1"), previous: { ...entry("6.17.0"), downloads: { ...entry("6.17.0").downloads, official: null } } });
  assert.equal(parsed?.latest.version, "6.17.1");
  assert.equal(parsed?.previous?.version, "6.17.0");
  assert.equal(parsed?.previous?.downloads.official, null);
  const missingPreviousOfficial = { schemaVersion: 2, game: "arcaea", generatedAt: "now", latest: entry("6.17.1"), previous: { ...entry("6.17.0"), downloads: { github: entry("6.17.0").downloads.github } } };
  assert.equal(parsePublicArcaeaApkManifest(missingPreviousOfficial)?.previous?.downloads.official, null);
  assert.equal(parsePublicArcaeaApkManifest({ schemaVersion: 1, game: "arcaea", generatedAt: "now", latest: entry("6.17.1"), previous: null }), null);
  assert.equal(parsePublicArcaeaApkManifest({ schemaVersion: 2, game: "arcaea", generatedAt: "now", latest: { ...entry("6.17.1"), downloads: { ...entry("6.17.1").downloads, github: "https://evil.example/releases/download/arcaea-apk-6.17.1/Arcaea_6.17.1.apk" } }, previous: null }), null);
  assert.equal(parsePublicArcaeaApkManifest({ schemaVersion: 2, game: "arcaea", generatedAt: "now", latest: { ...entry("6.17.1"), downloads: { ...entry("6.17.1").downloads, official: "http://arcaea-static.lowiro-cdn.net/arcaea.apk" } }, previous: null }), null);
  assert.equal(parsePublicArcaeaApkManifest({ schemaVersion: 2, game: "arcaea", generatedAt: "now", latest: entry("9007199254740993.0.0"), previous: null }), null);
  assert.equal(formatPublicApkBytes(1234), "1.21 KiB");
});

test("public game index projects activity only from final public resources", () => {
  const fixtureVersions: Record<string, string> = { arcaea: "test-arcaea-version", phigros: "test-phigros-version", rizline: "test-rizline-version" };
  const activityCatalog = {
    ...catalog,
    resources: catalog.resources.map((resource) => ({
      ...resource,
      provenance: resource.provenance.map((provenance) => ({ ...provenance, gameVersion: fixtureVersions[resource.game] ?? provenance.gameVersion })),
    })),
  };
  const projection = projectCatalog(activityCatalog, rosBaseUrl);
  const arcaea = projection.games.find((game) => game.slug === "arcaea");
  const phigros = projection.games.find((game) => game.slug === "phigros");
  const rizline = projection.games.find((game) => game.slug === "rizline");
  assert.equal(arcaea?.contentVersion, fixtureVersions.arcaea);
  const arcaeaUpdatedAt = catalog.resources
    .filter((resource) => resource.game === "arcaea" && resource.lifecycle.status === "published")
    .map((resource) => resource.lifecycle.updatedAt)
    .sort()
    .at(-1);
  assert.equal(arcaea?.lastUpdatedAt, arcaeaUpdatedAt);
  assert.equal(rizline?.contentVersion, fixtureVersions.rizline);
  const rizlineUpdatedAt = catalog.resources
    .filter((resource) => resource.game === "rizline" && resource.lifecycle.status === "published")
    .map((resource) => resource.lifecycle.updatedAt)
    .sort()
    .at(-1);
  assert.equal(rizline?.lastUpdatedAt, rizlineUpdatedAt);
  assert.equal(phigros?.contentVersion, fixtureVersions.phigros);
  const phigrosUpdatedAt = catalog.resources
    .filter((resource) => resource.game === "phigros" && resource.lifecycle.status === "published")
    .map((resource) => resource.lifecycle.updatedAt)
    .sort()
    .at(-1);
  assert.equal(phigros?.lastUpdatedAt, phigrosUpdatedAt);
  assert.deepEqual(projection.games.map((game) => game.slug), sortPublicGames(projection.games).map((game) => game.slug));

  const mutated = structuredClone(activityCatalog);
  const draft = structuredClone(mutated.resources[0]);
  const hidden = structuredClone(mutated.resources[0]);
  assert.ok(draft && hidden);
  draft.id = "019f0000-0000-7000-8000-000000000001";
  draft.lifecycle = { ...draft.lifecycle, status: "draft", updatedAt: "2099-01-01T00:00:00.000Z" };
  hidden.id = "019f0000-0000-7000-8000-000000000002";
  hidden.resourceType = "story-texture";
  hidden.lifecycle = { ...hidden.lifecycle, status: "published", updatedAt: "2099-01-02T00:00:00.000Z" };
  mutated.resources.push(draft, hidden);
  const mutatedArcaea = projectCatalog(mutated, rosBaseUrl).games.find((game) => game.slug === "arcaea");
  assert.deepEqual(mutatedArcaea && { contentVersion: mutatedArcaea.contentVersion, lastUpdatedAt: mutatedArcaea.lastUpdatedAt }, arcaea && { contentVersion: arcaea.contentVersion, lastUpdatedAt: arcaea.lastUpdatedAt });
});

test("game index formatting and recent labels degrade safely when version or date is missing", () => {
  assert.equal(formatContentVersion("6.16.0"), "v6.16.0");
  assert.equal(formatContentVersion("In Falsus Demo"), "In Falsus Demo");
  assert.equal(formatContentVersion(undefined), "");
  assert.equal(publicContentVersion("v141_2_7_1_3c13bbff2bP"), "");
  assert.equal(publicContentVersion(" 2.7.1 "), "2.7.1");
  assert.equal(formatGameUpdatedAt("2026-08-26T00:00:00Z"), "08/26 更新");
  const now = Date.parse("2026-08-26T00:00:00Z");
  assert.equal(isRecentlyUpdated("2026-08-20T00:00:00Z", now), true);
  assert.equal(isRecentlyUpdated("2026-08-17T00:00:00Z", now), false);
  assert.equal(isRecentlyUpdated(undefined, now), false);
});

test("public update surfaces filter internal content versions consistently", () => {
  const card = fs.readFileSync(path.join(siteRoot, "src", "components", "UpdateCard.astro"), "utf8");
  const timeline = fs.readFileSync(path.join(siteRoot, "src", "pages", "updates", "index.astro"), "utf8");
  const detail = fs.readFileSync(path.join(siteRoot, "src", "pages", "updates", "[id]", "index.astro"), "utf8");
  const client = fs.readFileSync(path.join(siteRoot, "src", "scripts", "updates-page.ts"), "utf8");
  const renderer = fs.readFileSync(path.join(siteRoot, "src", "lib", "render-update-card.ts"), "utf8");
  assert.match(card, /renderUpdateCard\(update,/u);
  assert.match(timeline, /renderTimelineCards\(updates,/u);
  assert.match(client, /renderTimelineCards\(filtered,/u);
  assert.match(renderer, /publicContentVersion\(update\.contentVersion\)/u);
  assert.match(detail, /publicContentVersion\(update\.contentVersion\)/u);
  assert.doesNotMatch(renderer, /update\.contentVersion \?/u);
  assert.doesNotMatch(detail, /update\.contentVersion \?/u);
});

test("homepage keeps search, lists all games first, and has a stable social image", () => {
  const source = fs.readFileSync(path.join(siteRoot, "src", "pages", "index.astro"), "utf8");
  assert.doesNotMatch(source, /找到下一张|想保存的曲绘/u);
  assert.match(source, /<h1 id="home-heading" data-ui-key="home.heading">音游图片下载站<\/h1>/u);
  assert.match(source, /<p class="home-hero-lead" data-ui-key="home.intro">\s*\S[^<]*<\/p>/u);
  assert.match(source, /<SearchBox label="搜索音游图片资源" placeholder="[^"]+" \/>/u);
  assert.match(source, /class="home-hero-stage" aria-hidden="true"/u);
  assert.match(source, /const stageGames = games\.slice\(0, 10\)/u);
  assert.match(source, /games\.map\(\(game\) => <GameCard game=\{game\} \/>\)/u);
  assert.doesNotMatch(source, /formatCount\((?:games\.length|resourceCount)\)/u);
  assert.match(source, /data-arcaea-apk-card/u);
  assert.match(source, /以本站已校验的安装包为准/u);
  assert.match(source, /game-card-grid/u);
  assert.doesNotMatch(source, /home-categories|featuredCategories|games\.map\(\(game\) => game\.displayName\)\.join/u);
  // Games and recent activity lead the page; the shortcut reaches the APK card.
  assert.ok(source.indexOf("home-games") < source.indexOf("<RecentUpdates />"));
  assert.ok(source.indexOf("home-games") < source.indexOf("class=\"page-container home-apk\""));
  assert.ok(source.indexOf("<RecentUpdates />") < source.indexOf("<ResourceRanking compact"));
  assert.ok(source.indexOf("<ResourceRanking compact") < source.indexOf("class=\"page-container home-apk\""));
  assert.ok(source.indexOf("class=\"page-container home-apk\"") < source.indexOf("class=\"page-container home-stats\""));
  assert.match(source, /class="home-apk-entry" href="#arcaea-apk"/u);
  assert.match(source, /ogImage=\{homeOgImage\}/u);
  assert.match(source, /\/og\/home\.png/u);
  assert.equal(fs.existsSync(path.join(siteRoot, "public", "og", "home.png")), true);
});

test("games library covers every public game with shared cards and two sort modes", () => {
  const source = fs.readFileSync(path.join(siteRoot, "src", "pages", "games", "index.astro"), "utf8");
  const card = fs.readFileSync(path.join(siteRoot, "src", "components", "GameCard.astro"), "utf8");
  const games = getPublicNavigationGames();
  assert.ok(games.length > 0);
  assert.match(source, /getPublicNavigationGames\(\)/u);
  assert.match(source, /games\.map\(\(game\) =>/u);
  assert.match(source, /<GameCard game=\{game\} /u);
  assert.match(source, /data-game-card data-game-name=\{game\.displayName\}/u);
  assert.match(source, /canonicalPath="\/games\/"/u);
  assert.match(source, /data-games-sort="updated"/u);
  assert.match(source, /data-games-sort="name"/u);
  assert.match(source, /data-games-grid/u);
  assert.match(card, /data-game-updated-at=\{game\.lastUpdatedAt \?\? ""\}/u);
  assert.match(card, /formatContentVersion/u);
  assert.match(card, /formatGameUpdatedAt/u);
});

test("header uses a centered three-column primary nav and retains the extensible game-library entry", () => {
  const header = fs.readFileSync(path.join(siteRoot, "src", "components", "SiteHeader.astro"), "utf8");
  const styles = fs.readFileSync(path.join(siteRoot, "src", "styles", "global.css"), "utf8");
  assert.match(header, /<div class="site-header-brand">[\s\S]*<BrandMark \/>/u);
  assert.match(header, /<nav class="site-nav"/u);
  assert.match(header, /<div class="site-header-actions">/u);
  assert.match(header, />首页<\/a>/u);
  assert.match(header, /nav-game-library/u);
  assert.match(header, /getPublicNavigationGames\(\)/u);
  assert.match(header, /查看全部游戏/u);
  assert.match(header, /urls\.sitePath\("\/games\/"\)/u);
  assert.match(header, />资源库<\/a>/u);
  assert.match(header, />反馈<\/a>/u);
  assert.match(header, /Astro\.url\.pathname/u);
  assert.match(header, /isGameLibrary/u);
  assert.match(header, /aria-current=/u);
  assert.match(header, /<noscript>[\s\S]*site-noscript-nav[\s\S]*urls\.sitePath\("\/games\/"\)/u);
  assert.doesNotMatch(header, /GAME_CONFIG|Object\.values\(GAME_CONFIG\)/u);
  assert.match(styles, /\.nav-library-popover/u);
  assert.match(styles, /\.nav-game-list/u);
  assert.match(styles, /\.site-header-inner \{ display: grid; grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\);/u);
  assert.match(styles, /\.site-header-actions/u);
  assert.match(styles, /\.has-js \.site-menu-toggle \{ display: grid; \}/u);
  assert.match(styles, /\.site-nav > a\.is-active/u);
  assert.doesNotMatch(styles, /site-nav > a:not\(\.nav-search\)/u);
});

test("footer keeps first-level links and accessible external social/copyright regions", () => {
  const footer = fs.readFileSync(path.join(siteRoot, "src", "components", "Footer.astro"), "utf8");
  const styles = fs.readFileSync(path.join(siteRoot, "src", "styles", "global.css"), "utf8");
  assert.match(footer, /Rhythm Archive/u);
  assert.match(footer, />音游档案馆<\/span>/u);
  assert.match(footer, />首页<\/a>/u);
  assert.match(footer, />游戏库<\/a>/u);
  assert.match(footer, />资源库<\/a>/u);
  assert.match(footer, />反馈<\/a>/u);
  assert.match(footer, /GITHUB_REPOSITORY_URL/u);
  assert.match(footer, /BILIBILI_URL/u);
  assert.match(footer, /<summary>收藏本站<\/summary>/u);
  assert.equal((footer.match(/href=\{GITHUB_REPOSITORY_URL\}/gu) ?? []).length, 1);
  assert.match(footer, /social-icon-bilibili/u);
  assert.match(footer, /aria-label="GitHub Star（新标签页）"/u);
  assert.match(footer, /aria-label="Bilibili 主页"/u);
  assert.equal((footer.match(/target="_blank" rel="noopener noreferrer"/gu) ?? []).length, 2);
  assert.match(footer, /new Date\(\)\.getFullYear\(\)/u);
  assert.match(footer, /© \{currentYear\} Rhythm Archive/u);
  assert.match(footer, /献给喜欢音游的你/u);
  assert.doesNotMatch(footer, /getPublicNavigationGames|primaryCategorySlug|B站主页/u);
  assert.match(styles, /\.site-footer-inner \{ display: grid; grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\);/u);
  assert.match(styles, /@media \(max-width: 760px\) \{[\s\S]*\.site-footer-links \{ justify-content: flex-start;/u);
  assert.match(styles, /\.site-footer-links a \{[^}]*min-width: 44px; min-height: 44px;/u);
  assert.match(styles, /\.site-footer-social-link \{ width: 44px; height: 44px; \}/u);
  assert.match(styles, /\.site-footer-meta/u);
});

test("shared visual tokens keep rounded cards, restrained shadows, and theme-safe background", () => {
  const styles = fs.readFileSync(path.join(siteRoot, "src", "styles", "global.css"), "utf8");
  assert.match(styles, /--radius-sm: 9px;/u);
  assert.match(styles, /--radius-md: 14px;/u);
  assert.match(styles, /--radius-lg: 20px;/u);
  assert.match(styles, /--shadow: 0 8px 24px rgba\(42, 93, 137, 0\.055\);/u);
  assert.match(styles, /--shadow-hover: 0 14px 34px rgba\(42, 93, 137, 0\.10\);/u);
  assert.match(styles, /background: radial-gradient\(ellipse 72% 32rem at 50% -10%/u);
  assert.doesNotMatch(styles, /^body::before/mu);
  assert.match(styles, /\.resource-card \{[\s\S]*border-radius: var\(--radius-md\);[\s\S]*box-shadow: var\(--shadow\)/u);
  assert.match(styles, /\.resource-card:hover[\s\S]*translateY\(-2px\)/u);
  assert.match(styles, /\.nav-library-popover \{[\s\S]*border-radius: var\(--radius-lg\);[\s\S]*box-shadow: var\(--shadow-hover\)/u);
  assert.match(styles, /\.site-header-brand \.brand-wordmark \{ display: none; \}/u);
});

test("Story Atlas UX contract keeps authored maps, direct dialog reading and player-facing copy", () => {
  const component = fs.readFileSync(path.join(siteRoot, "src", "components", "ArcaeaStoryAtlas.astro"), "utf8");
  const script = fs.readFileSync(path.join(siteRoot, "src", "scripts", "arcaea-story-atlas.ts"), "utf8");
  const styles = fs.readFileSync(path.join(siteRoot, "src", "styles", "story-atlas.css"), "utf8");
  assert.match(component, /data-story-link-path-ids/u);
  assert.match(component, /data-story-subworld-panel="final-verdict"/u);
  assert.match(component, /data-story-subworld-node/u);
  assert.match(component, /x1=\{line\.x1\}.*x2=\{line\.x2\}/u);
  assert.match(component, /data-story-node-variant/u);
  assert.match(component, /aria-label="Arcaea 剧情图谱"/u);
  assert.match(component, /transform\.labelMode === "overlay"/u);
  assert.doesNotMatch(component, /story-atlas-hero|Story Atlas|按游戏中的剧情路径浏览/u);
  assert.match(component, /model\.unassignedResources/u);
  assert.match(component, /story-detail-dialog/u);
  assert.doesNotMatch(component, /story-map-avatar-ring/u);
  assert.doesNotMatch(component, /story-atlas-overview|story-continuation-node|story-reader/u);
  assert.doesNotMatch(component, /story-map-node-face/u);
  assert.match(script, /event\.detail > 0 && target\.closest\("\[data-story-map-viewport\]"\) && Date\.now\(\) < suppressClickUntil/u);
  assert.match(script, /DRAG_THRESHOLD = 5/u);
  assert.match(script, /function renderStoryFlow/u);
  assert.match(script, /暂无剧情正文。/u);
  assert.match(script, /Object\.values\(payload\.resources\)\.find/u);
  assert.match(script, /inlineIds\.has\(id\)/u);
  assert.match(script, /button\[data-story-detail-close\]/u);
  assert.match(script, /story-dialog-inline-visual/u);
  assert.match(script, /zh-Hans.*zh-Hant.*en.*ja.*ko/u);
  assert.match(script, /activeSubworldId/u);
  assert.match(script, /story-subworld/u);
  assert.match(script, /lockBody/u);
  assert.match(script, /story-modal-open/u);
  assert.match(script, /"story-path": undefined, "story-entry": undefined/u);
  assert.doesNotMatch(script, /story-reader|story-open-reader|Read full story/u);
  assert.doesNotMatch(script, /renderMoreInfo/u);
  assert.match(styles, /\.story-map-path-cluster[^}]*pointer-events: none/u);
  assert.match(styles, /\.story-map-path-title[^}]*pointer-events: auto/u);
  assert.match(styles, /\.story-map-node-image/u);
  assert.match(styles, /--story-avatar-width/u);
  assert.match(styles, /--story-label-font-size/u);
  assert.doesNotMatch(styles, /story-atlas-hero/u);
  assert.match(styles, /\.story-detail-dialog/u);
  assert.match(styles, /\.story-dialog-story-flow/u);
  assert.match(styles, /overscroll-behavior: contain/u);
  assert.match(styles, /\.story-map-link\.is-external[^}]*opacity: \.2/u);
});

test("category semantic browse data keeps player-facing names and conservative unresolved labels", () => {
  const semantic = loadCategoryBrowseProjections();
  const siteData = getSiteData();
  const pragmatismOrdinary = siteData.resources.find((resource) => resource.metadata.songId === "pragmatism" && !resource.metadata.difficulty);
  const pragmatismByd = siteData.resources.find((resource) => resource.metadata.songId === "pragmatism" && resource.metadata.difficulty === "BYD");
  const singularityByd = siteData.resources.find((resource) => resource.metadata.songId === "singularity" && resource.metadata.difficulty === "BYD");
  const ignotusByd = siteData.resources.find((resource) => resource.metadata.songId === "ignotus" && resource.metadata.difficulty === "BYD");
  assert.equal(pragmatismOrdinary?.displayTitle, "PRAGMATISM");
  assert.equal(pragmatismByd?.displayTitle, "PRAGMATISM -RESURRECTION-");
  assert.equal(singularityByd?.displayTitle, "Singularity VVVIP");
  assert.equal(ignotusByd?.displayTitle, "Ignotus Afterburn");
  const portraits = siteData.galleries["arcaea/character-portrait"] ?? [];
  const namedPortraits = portraits.filter((resource) => resource.displayTitle !== "未归类角色立绘");
  assert.equal(namedPortraits.length, portraits.length);
  assert.ok(namedPortraits.some((resource) => resource.displayTitle === "光"));
  assert.ok(namedPortraits.some((resource) => resource.displayTitle === "識眼"));
  const insightPortrait = portraits.find((resource) => resource.metadata.characterEnglishName === "insight_konzetsu");
  assert.equal(insightPortrait?.displayTitle, "識眼");
  assert.equal((insightPortrait?.badges ?? []).includes("待确认"), false);
  assert.equal(portraits.some((resource) => ["01a00095-0eb3-7060-be48-589b7905401c", "01a00095-0ec9-7e52-b8dc-057960e46e7d", "01a00095-0ede-7ae8-b242-2fa2ad4fb746", "01a00095-0ef4-7f39-b876-efc6b75cf55a"].includes(resource.resourceId)), false);
  assert.ok(portraits.every((resource) => !/^\d+_(?:angry|cut|twisted)/u.test(resource.displayTitle)));
  for (const resourceType of ["character-portrait", "character-avatar", "linkplay-preview"] as const) {
    const saya = (siteData.galleries[`arcaea/${resourceType}`] ?? []).find((resource) => resource.metadata.characterEnglishName === "saya_konzetsu");
    assert.ok(saya, `7.0 Saya ${resourceType} resource should be mapped from characters.json`);
    assert.equal(saya?.displayTitle, "咲弥");
    assert.equal(saya?.metadata.characterVersionFrom, "7.0.0");
    assert.ok(!(saya?.badges ?? []).includes("待确认"));
    assert.ok((saya?.searchTerms ?? []).includes("さやあぶそりゅーしょん"));
  }

  const story = siteData.galleries["arcaea/story-cg"] ?? [];
  const knownCg = story.find((resource) => resource.searchTerms?.includes("0-3"));
  assert.equal(knownCg?.displayTitle, "Arcaea");
  assert.equal(knownCg?.subtitle, "Main Story · Act I · Part I · 剧情 0-3");
  assert.ok((knownCg?.searchTerms ?? []).includes("Shades of Light in a Transcendent Realm"));
  const storyProjection = semantic.arcaea.resources.filter((resource) => resource.resourceType === "story-cg");
  const vnProjection = semantic.arcaea.resources.filter((resource) => resource.metadata.storyVisualKind === "VN CG");
  assert.ok(storyProjection.length > 0 && vnProjection.length > 0);
  assert.equal(story.length, storyProjection.length + vnProjection.length);
  const divineCgs = story.filter((resource) => resource.resourceType === "story-cg" && resource.searchTerms?.some((term) => term.startsWith("C-")));
  assert.ok(divineCgs.every((resource) => resource.displayTitle === "Divine Oblivion（神圣毁灭）"));
  assert.ok(divineCgs.every((resource) => resource.searchTerms?.includes("Divine Oblivion")));
  assert.ok(divineCgs.every((resource) => resource.metadata.storyPathId === 33));
  assert.ok(divineCgs.every((resource) => resource.metadata.storySection === "Act II · Part II"));
  assert.equal(divineCgs.filter((resource) => resource.metadata.storyNode === "C-10").length, 4);
  assert.ok(divineCgs.some((resource) => resource.subtitle?.includes("剧情 C-2") && (resource.badges ?? []).includes("关联：Balor")));
  assert.ok(divineCgs.some((resource) => resource.subtitle?.includes("剧情 C-7") && (resource.badges ?? []).includes("关联：DEINOS PHAINEIN")));
  const allVnCgs = story.filter((resource) => resource.metadata.storyVisualKind === "VN CG");
  const sourceAnnotations = new Map(semantic.arcaea.resources.map(resource => [resource.resourceId, resource.searchTerms]));
  const hasSource = (resource: PublicResource, suffix: string) => sourceAnnotations.get(resource.resourceId)?.some(term => term.endsWith(`/${suffix}`));
  const divineVnCgs = allVnCgs.filter((resource) => resource.metadata.storyPathId === 33);
  assert.ok(divineVnCgs.every((resource) => resource.displayTitle === "Divine Oblivion（神圣毁灭）" && resource.category === "story-cg" && resource.resourceType === "story-texture"));
  assert.ok(divineVnCgs.every((resource) => resource.searchTerms?.includes("Divine Oblivion")));
  assert.ok(divineVnCgs.some((resource) => hasSource(resource, "story/vn/res/catastrophe/cat_8_1.jpg") && resource.metadata.storyNode === "C-8"));
  assert.ok(divineVnCgs.some((resource) => hasSource(resource, "story/vn/res/catastrophe/D-O_CG_4.jpg") && resource.metadata.storyPathId === 33));
  const firstDivineEndingCg = divineVnCgs.find((resource) => hasSource(resource, "story/vn/res/catastrophe/D-O_CG_0.jpg"));
  assert.equal(firstDivineEndingCg?.subtitle, "Main Story · Act II · Part II");
  assert.ok(allVnCgs.every(resource => !/\.(?:png|jpg|webp)\b/iu.test(resource.subtitle ?? "")));
  assert.equal(story.filter((resource) => resource.resourceType === "story-texture").length, vnProjection.length);
  const liminalLast = story.findIndex((resource) => resource.searchTerms?.includes("23-8"));
  const divineFirst = story.findIndex((resource) => hasSource(resource, "C-2-1.jpg"));
  assert.ok(liminalLast >= 0 && divineFirst > liminalLast);
  const storyFacets = getCategoryBrowseConfig("arcaea", "story-cg", story).facets;
  assert.deepEqual(storyFacets.map((facet) => facet.key), ["type", "section", "path", "chapter"]);
  assert.deepEqual(storyFacets.find((facet) => facet.key === "type")?.options.map((option) => option.value).slice(0, 3), ["Main Story", "Side Story", "Archive Story"]);
  assert.ok(storyFacets.find((facet) => facet.key === "section")?.options.some((option) => option.value === "Act II · Part II"));
  const resolvedExtraCg = story.find((resource) => resource.metadata.storyNode === "11-8" && hasSource(resource, "story/cg/11-8-2.jpg"));
  assert.equal(resolvedExtraCg?.displayTitle, "Colorful Dream");
  assert.equal(resolvedExtraCg?.metadata.storyRelationKind, "node");
  assert.equal((resolvedExtraCg?.badges ?? []).includes("待确认"), false);
  assert.equal((siteData.galleries["arcaea/story-texture"] ?? []).length, 0);
  assert.equal((siteData.galleries["arcaea/startup"] ?? []).length, 0);
  assert.ok((siteData.galleries["rotaeno/startup"] ?? []).length > 0);
  const phigrosKinds = getCategoryBrowseConfig("phigros", "pack-cover", siteData.galleries["phigros/pack-cover"] ?? []).facets[0]?.options.map((option) => option.label) ?? [];
  assert.ok(phigrosKinds.includes("主线") && phigrosKinds.includes("支线") && phigrosKinds.includes("单曲") && phigrosKinds.includes("其他曲包"));
});

test("category facet options use natural numeric and semantic ordering", () => {
  const siteData = getSiteData();
  const rotaeno = getCategoryBrowseConfig("rotaeno", "jacket", siteData.galleries["rotaeno/jacket"] ?? []);
  const facetValues = (config: ReturnType<typeof getCategoryBrowseConfig>, key: string): string[] => config.facets.find((facet) => facet.key === key)?.options.map((option) => option.value) ?? [];
  assert.deepEqual(facetValues(rotaeno, "chart"), ["I", "II", "III", "IV", "IV_Alpha", "特殊", "Meow"]);
  assert.deepEqual(facetValues(rotaeno, "level"), []);
  const constants = facetValues(rotaeno, "constant");
  assert.equal(constants[0], "1.0");
  assert.equal(constants.at(-1), "14.6");
  assert.deepEqual(constants.map(Number), [...constants].map(Number).sort((left, right) => left - right));

  const arcaeaStory = getCategoryBrowseConfig("arcaea", "story-cg", siteData.galleries["arcaea/story-cg"] ?? []);
  assert.deepEqual(facetValues(arcaeaStory, "chapter"), [
    "Chapter 0", "Chapter 1", "Chapter 2", "Chapter 3", "Chapter 4", "Chapter 5", "Chapter 7", "Chapter 9", "Chapter 10", "Chapter 11", "Chapter 12", "Chapter 15", "Chapter 16", "Chapter 17", "Chapter 19", "Chapter 20", "Chapter 21", "Chapter 22", "Chapter 23", "Chapter 99", "Chapter 101", "Chapter 102",
  ]);

  const phigrosPack = getCategoryBrowseConfig("phigros", "pack-cover", siteData.galleries["phigros/pack-cover"] ?? []);
  assert.deepEqual(facetValues(phigrosPack, "kind"), ["主线", "支线", "单曲", "全部曲目", "其他曲包"]);
});

test("natural text comparison keeps numeric ordering without folding accents", () => {
  assert.ok(compareNaturalText("Chapter 2", "Chapter 10") < 0);
  assert.ok(compareNaturalText("T.S. #2", "T.S. #10", "en") < 0);
  assert.notEqual(compareNaturalText("café", "cafe"), 0);
});

test("homepage navigation uses the generated jacket browse counts", () => {
  const games = getPublicNavigationGames();
  const browse = getBrowseGalleryBuild();
  for (const game of ["arcaea", "phigros", "rizline"] as const) {
    assert.ok(browse[game].items.length > 0);
    assert.equal(games.find((entry) => entry.slug === game)?.categories.find((category) => category.slug === "jacket")?.count, browse[game].items.length);
  }
  const rizline = games.find((game) => game.slug === "rizline");
  assert.equal(rizline?.categories.find((category) => category.slug === "rizcard")?.count, getSiteData().galleries["rizline/rizcard"]?.length);
  assert.equal(rizline?.categories.some((category) => category.slug === "rizcard-layout"), false);
  assert.deepEqual(rizline?.featuredCategories.map((category) => category.slug), ["jacket", "special-art", "track-series", "rizcard", "character-avatar"]);
});

test("game routes reuse public navigation counts for shared category navigation", () => {
  const gamePage = fs.readFileSync(path.join(siteRoot, "src", "pages", "[game]", "index.astro"), "utf8");
  const categoryPage = fs.readFileSync(path.join(siteRoot, "src", "pages", "[game]", "[category]", "index.astro"), "utf8");
  assert.match(gamePage, /getPublicNavigationGames\(\)\.map/u);
  assert.match(categoryPage, /const navigationGames = getPublicNavigationGames\(\)/u);
  assert.match(categoryPage, /return navigationGames\.flatMap/u);
});

test("game roots redirect to primary category pages while category navigation keeps its type label", () => {
  const gamePage = fs.readFileSync(path.join(siteRoot, "src", "pages", "[game]", "index.astro"), "utf8");
  const categoryPage = fs.readFileSync(path.join(siteRoot, "src", "pages", "[game]", "[category]", "index.astro"), "utf8");
  assert.match(gamePage, /return Astro\.redirect/u);
  assert.match(gamePage, /primaryCategorySlug\(game\.slug\)/u);
  const heading = fs.readFileSync(path.join(siteRoot, "src", "components", "GalleryHeading.astro"), "utf8");
  assert.match(categoryPage, /<GalleryHeading/u);
  assert.match(heading, /<span class="category-nav-label">资源类型<\/span>/u);
  assert.doesNotMatch(categoryPage, /category-nav-all|>全部 <span>/u);
});

test("internal game entries link directly to each game's primary category", () => {
  const sources = [
    fs.readFileSync(path.join(siteRoot, "src", "components", "GameCard.astro"), "utf8"),
    fs.readFileSync(path.join(siteRoot, "src", "pages", "[game]", "[category]", "index.astro"), "utf8"),
    fs.readFileSync(path.join(siteRoot, "src", "pages", "r", "[id]", "index.astro"), "utf8"),
  ];
  const footer = fs.readFileSync(path.join(siteRoot, "src", "components", "Footer.astro"), "utf8");
  assert.ok(sources[0]!.includes("primaryCategorySlug"));
  assert.ok(sources[1]!.includes("GalleryHeading"));
  assert.match(sources[2]!, /resource\.category/u);
  assert.match(footer, /urls\.sitePath\("\/games\/"\)/u);
  assert.doesNotMatch(footer, /getPublicNavigationGames|primaryCategorySlug/u);
  assert.ok(sources.every((source) => !/sitePath\(`\/\$\{(?:game\.slug|resource\.game)\}\/`\)/u.test(source)));
  assert.equal(primaryCategorySlug("arcaea"), "jacket");
  assert.equal(primaryCategorySlug("paradigm-reboot"), "jacket");
});

test("Rizline Catalog and public projections preserve approved boundaries", () => {
  const rizlineResources = catalog.resources.filter((resource) => resource.game === "rizline");
  const published = rizlineResources.filter((resource) => resource.lifecycle.status === "published");
  const resourceIds = new Set(rizlineResources.map(resource => resource.id));
  const variants = catalog.variants.filter(variant => resourceIds.has(variant.resourceId));
  const variantIds = new Set(variants.map(variant => variant.id));
  const objectIds = new Set(catalog.objects.map(object => object.id));
  const renditions = catalog.renditions.filter(rendition => variantIds.has(rendition.variantId));
  assert.ok(variants.every(variant => resourceIds.has(variant.resourceId)));
  assert.ok(renditions.every(rendition => objectIds.has(rendition.objectId)));
  const siteData = getSiteData();
  const publicRizline = siteData.resources.filter(resource => resource.game === "rizline");
  const expectedIds = new Set(published.filter(resource => !["rizcard", "startup"].includes(resource.resourceType)).map(resource => resource.id));
  assert.deepEqual(new Set(publicRizline.map(resource => resource.resourceId)), expectedIds);
  assert.ok(publicRizline.every(resource => resource.resourceType !== "rizcard"));
  const stickers = publicRizline.filter(resource => resource.resourceType === "sticker");
  assert.ok(stickers.length >= 24);
  assert.ok(stickers.every(item => item.category === "sticker" && item.categoryLabel === "贴纸" && item.preview.small && item.original));
  assert.ok(publicRizline.filter((resource) => resource.resourceType === "rizcard-layout").every((resource) => resource.category === "rizcard" && resource.categoryLabel === "Rizcard" && resource.metadata.layoutId));
});

test("Rizline v141 jackets keep semantic order and rendition linkage", () => {
  const expected = new Map([
    ["直ST.TrinaLydia.0", { title: "直 -ST.-", artist: "Trina Lydia", illustrator: "Transendium" }],
    ["ヘーブンリースカイ.Jehezukiel.0", { title: "ヘーブンリー・スカイ", artist: "Jehezukiel", illustrator: "群青kurara" }],
  ]);
  const resources = catalog.resources.filter((resource) => expected.has(String(resource.metadata.songId)));
  assert.equal(resources.length, 2);
  const semantics = loadCategoryBrowseProjections().rizline.resources.filter((resource) => resources.some((candidate) => candidate.id === resource.resourceId));
  assert.deepEqual(semantics.map((resource) => resource.sortOrder), [143, 144]);
  for (const resource of resources) {
    const songId = String(resource.metadata.songId);
    const details = expected.get(songId)!;
    assert.equal(resource.title, details.title);
    assert.equal(resource.metadata.musicArtist, details.artist);
    assert.equal(resource.metadata.illustrator, details.illustrator);
    assert.equal(resource.metadata.disc, "EX - Single");
    const variant = catalog.variants.find((candidate) => candidate.resourceId === resource.id);
    assert.ok(variant);
    assert.equal(variant.variantKey, "default");
    assert.equal(variant.preferred, true);
    const renditions = catalog.renditions.filter((rendition) => rendition.variantId === variant.id);
    assert.equal(renditions.filter((rendition) => rendition.renditionType === "original" && rendition.publishable).length, 1);
    assert.equal(renditions.filter((rendition) => rendition.renditionType.startsWith("thumbnail-")).length, 3);
    assert.ok(renditions.every((rendition) => catalog.objects.some((object) => object.id === rendition.objectId)));
  }
  const timeline = JSON.parse(fs.readFileSync(path.join(process.cwd(), "catalog", "updates", "index.json"), "utf8")) as { records: Array<{ id: string; game: string; contentVersion: string; items: Array<{ resourceId: string }> }> };
  const record = timeline.records.find((candidate) => candidate.game === "rizline" && candidate.contentVersion === "v141_2_7_1_3c13bbff2bP");
  assert.ok(record);
  assert.deepEqual(new Set(record.items.map((item) => item.resourceId)), new Set(resources.map((resource) => resource.id)));
});

test("site brand marks keep the accent rhythm line inside the mark", () => {
  const brandMark = fs.readFileSync(path.join(siteRoot, "public", "brand-mark.svg"), "utf8");
  const favicon = fs.readFileSync(path.join(siteRoot, "public", "favicon.svg"), "utf8");
  const styles = fs.readFileSync(path.join(siteRoot, "src", "styles", "global.css"), "utf8");
  assert.match(brandMark, /viewBox="0 0 40 32"/u);
  assert.match(favicon, /viewBox="0 0 32 32"/u);
  assert.match(brandMark, /<path d="M3 1h31l5 5v20l-5 5H3l-2-2V3Z"/u);
  assert.match(favicon, /<path d="M3 1h25l3 4v22l-3 4H3l-2-2V3Z"/u);
  assert.match(brandMark, /<path d="M7 25\.5h5/u);
  assert.match(favicon, /<path d="M7 25h4/u);
  assert.match(styles, /\.brand-mark img \{ width: 40px; height: 32px; \}/u);
});

test("game icon art keeps its per-game framing", () => {
  const styles = fs.readFileSync(path.join(siteRoot, "src", "styles", "global.css"), "utf8");
  assert.match(styles, /\.game-card-media > \.game-icon \{ position: absolute; inset: 0;/u);
  assert.match(styles, /\.game-card-media \.game-icon-image \{ inset: 0; width: 100%; height: 100%;[^}]*background: var\(--surface-muted\);/u);
  assert.match(styles, /\.game-icon-paradigm-reboot \.game-icon-image,\s*\.game-icon-rizline \.game-icon-image \{[^}]*object-fit: cover[^}]*padding: 0[^}]*object-position: center/u);
  assert.match(styles, /\.game-card-media > \.game-icon\.game-icon-paradigm-reboot::before,\s*\.game-card-media > \.game-icon\.game-icon-rizline::before \{ display: none; \}/u);
  assert.match(styles, /\.game-icon-paradigm-reboot \.game-icon-image \{ background: #fff; \}/u);
  assert.match(styles, /\.game-icon-rizline \.game-icon-image \{ background: #d6ffff; \}/u);
});

test("Paradigm game icon keeps the APK app-icon square geometry", async () => {
  const icon = await sharp(path.join(siteRoot, "public", "game-icons", "paradigm-reboot.png")).metadata();
  assert.equal(icon.format, "png");
  assert.equal(icon.width, 192);
  assert.equal(icon.height, 192);
});

test("Orzmic game icon keeps the APK app-icon square geometry and bytes", async () => {
  const iconPath = path.join(siteRoot, "public", "game-icons", "orzmic.png");
  const icon = await sharp(iconPath).metadata();
  assert.equal(icon.format, "png");
  assert.equal(icon.width, 192);
  assert.equal(icon.height, 192);
  assert.equal(createHash("sha256").update(fs.readFileSync(iconPath)).digest("hex"), "fa6c4a2330b3f7c30a2f0347b16880d7065b124769529f761bda4d5cbe065454");
});

test("Arcaea icon does not retain an extracted blank black/white edge", async () => {
  const icon = await sharp(path.join(siteRoot, "public", "game-icons", "arcaea.png")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(icon.info.width, 192);
  assert.equal(icon.info.height, 192);
  for (const [x, y] of [[0, 0], [icon.info.width - 1, 0], [0, icon.info.height - 1], [icon.info.width - 1, icon.info.height - 1]] as Array<[number, number]>) {
    const offset = (y * icon.info.width + x) * icon.info.channels;
    const red = icon.data[offset] ?? 0;
    const green = icon.data[offset + 1] ?? 0;
    const blue = icon.data[offset + 2] ?? 0;
    const alpha = icon.data[offset + 3] ?? 0;
    assert.ok(alpha >= 200, "Arcaea icon corners should remain opaque after transparent-boundary cropping");
    assert.ok(Math.max(red, green, blue) > 24 && Math.min(red, green, blue) < 240, "Arcaea icon corners should not be a blank black/white border");
  }
  const bottomCenterOffset = ((icon.info.height - 1) * icon.info.width + Math.floor(icon.info.width / 2)) * icon.info.channels;
  assert.ok((icon.data[bottomCenterOffset + 3] ?? 0) >= 200, "Arcaea icon should not retain a transparent drop-shadow strip at the bottom");
});

function testResource(overrides: Partial<PublicResource> = {}): PublicResource {
  return {
    resourceId: "resource-id",
    route: "/r/resource-id/",
    game: "arcaea",
    resourceType: "jacket",
    category: "jacket",
    categoryLabel: "曲绘",
    displayTitle: "Resource",
    metadata: {},
    variants: [],
    preview: { small: null, medium: null, large: null },
    ...overrides,
  };
}

test("related ranking is deterministic and prioritizes shared artist", () => {
  const current = testResource({ artist: "Same Artist", displayTitle: "Current" });
  const ordinary = testResource({ resourceId: "ordinary", route: "/r/ordinary/", displayTitle: "A ordinary" });
  const sameArtist = testResource({ resourceId: "same-artist", route: "/r/same-artist/", displayTitle: "Z same artist", artist: "Same Artist", resourceType: "pack-cover", category: "pack-cover", categoryLabel: "曲包封面" });
  const candidates = [ordinary, sameArtist];
  assert.deepEqual(rankRelatedResources(current, candidates).map((resource) => resource.resourceId), ["same-artist", "ordinary"]);
  assert.deepEqual(rankRelatedResources(current, [...candidates].reverse()).map((resource) => resource.resourceId), ["same-artist", "ordinary"]);
});

test("detail lightbox opens only an existing preview rendition", () => {
  const panel = fs.readFileSync(path.join(siteRoot, "src", "components", "VariantPanel.astro"), "utf8");
  const page = fs.readFileSync(path.join(siteRoot, "src", "pages", "r", "[id]", "index.astro"), "utf8");
  const script = fs.readFileSync(path.join(siteRoot, "src", "scripts", "detail.ts"), "utf8");
  const styles = fs.readFileSync(path.join(siteRoot, "src", "styles", "global.css"), "utf8");
  assert.match(panel, /data-detail-source-select="original"/u);
  assert.match(panel, /data-detail-source-select="upscaled"/u);
  assert.match(panel, /data-lightbox-preview-url=\{variant\.original!\.url\}/u);
  assert.match(panel, /data-upscale-src=\{variant\.upscaled!\.url\}/u);
  assert.match(script, /dataset\.lightboxPreviewUrl =/u);
  assert.match(script, /Escape/u);
  assert.match(script, /event\.key !== "Tab"/u);
  assert.match(script, /data-detail-source-select/u);
  assert.match(script, /detail-lightbox-open/u);
  assert.match(styles, /\.detail-lightbox\[hidden\] \{ display: none; \}/u);
  assert.match(panel, /const useOriginalSource = sourceToggle && Boolean\(variant\.original\)/u);
  assert.match(page, /sourceToggle=\{resource\.resourceType === "jacket" &&/u);
  assert.match(page, /aria-controls=\{`variant-panel-\$\{variant\.variantId\}`\}/u);
});

test("card previews stay separate from download renditions", () => {
  const resource = getSiteData().galleries["arcaea/jacket"]?.[0];
  assert.ok(resource);
  const selected = selectCardPreview(resource.preview);
  const card = galleryCard(resource);
  assert.equal(selected.primary?.url, resource.preview.small?.url);
  assert.equal(selected.fallback?.url, resource.preview.medium?.url);
  assert.doesNotMatch(selected.srcset, /undefinedw/u);
  assert.equal("original" in card, false);
  assert.equal("upscaled" in card, false);
  assert.equal("variants" in card, false);
  assert.equal("sizeBytes" in card, false);
  assert.equal(card.hasUpscaled, Boolean(resource.upscaled));
  const dynamicView = galleryCardView(card);
  const initialView = publicResourceCardView(resource);
  assert.equal(dynamicView.preview.primary?.url, selected.primary?.url);
  assert.deepEqual(dynamicView.labels, initialView.labels);
  assert.equal("original" in dynamicView || "upscaled" in dynamicView, false);
  const nativeJacket = getSiteData().galleries["vividstasis/jacket"]?.find((item) => item.displayTitle === "Acolyte");
  assert.ok(nativeJacket?.original);
  const nativePreview = selectCardPreview(nativeJacket.preview);
  assert.equal(nativePreview.primary?.width, 100);
  assert.notEqual(nativePreview.primary?.url, nativeJacket.original.url);
  assert.equal(nativePreview.fallback, null);
  assert.equal(nativePreview.srcset, "");
  const astroCard = fs.readFileSync(path.join(siteRoot, "src", "components", "CardShell.astro"), "utf8");
  const dynamicCard = fs.readFileSync(path.join(siteRoot, "src", "scripts", "render-resource-card.ts"), "utf8");
  assert.doesNotMatch(astroCard, /set:html/u);
  assert.doesNotMatch(dynamicCard, /innerHTML|insertAdjacentHTML/u);
});
test("detail downloads show per-file dimensions and sizes with backup only for mirrors", () => {
  const page = fs.readFileSync(path.join(siteRoot, "src", "pages", "r", "[id]", "index.astro"), "utf8");
  const component = fs.readFileSync(path.join(siteRoot, "src", "components", "DownloadActions.astro"), "utf8");
  const styles = fs.readFileSync(path.join(siteRoot, "src", "styles", "global.css"), "utf8");
  assert.equal(formatImageDimensions(500, 500), "500 × 500");
  assert.equal(formatImageDimensions(undefined, 500), undefined);
  assert.match(component, /formatImageDimensions\(download\.width, download\.height\)/u);
  assert.match(component, /formatBytes\(download\.sizeBytes\)/u);
  assert.match(component, /download\.fallbackUrl && <button[^>]*data-download-kind="backup"/u);
  assert.doesNotMatch(component, /推荐|download-recommend/u);
  assert.doesNotMatch(component, /attachments|music|preview|chart/u);
  assert.doesNotMatch(page, /来源：|APK \+ Wiki|元数据状态|文件格式|歌曲 ID|游戏版本|Wiki BPM/u);
  assert.doesNotMatch(page, /chartSourceLabel|chart\.source(?!Url)/u);
  assert.match(page, /chart\.sourceUrl/u);
  assert.doesNotMatch(styles, /\.download-recommend/u);
});

test("ROS preconnect is derived from the configured base URL", () => {
  const source = fs.readFileSync(path.join(siteRoot, "src", "layouts", "BaseLayout.astro"), "utf8");
  assert.match(source, /rel="preconnect"/u);
  assert.match(source, /rel="dns-prefetch"/u);
  assert.match(source, /new URL\(ROS_BASE_URL\)\.origin/u);
});

test("APK card omits digest and previous-version disclosures while preserving primary actions", () => {
  const source = fs.readFileSync(path.join(siteRoot, "src", "scripts", "apk-card.ts"), "utf8");
  const styles = fs.readFileSync(path.join(siteRoot, "src", "styles", "global.css"), "utf8");
  assert.match(source, /renderManifest\(cardElement, stateElement, manifest\.latest\)/u);
  assert.doesNotMatch(source, /GITHUB_RELEASES_URL|releases\/download/u);
  assert.match(source, /apkDownloadLinks\(latest\)/u);
  assert.doesNotMatch(source, /校验信息|上一版本|createDigest|createPreviousVersion|manifest\.previous|apk-digest|apk-previous/u);
  assert.doesNotMatch(styles, /apk-digest|apk-previous|text-button/u);
  assert.doesNotMatch(source, /官方下载链接|前往Releases|GitHub 下载/u);
  assert.match(source, /重新获取版本/u);
  assert.doesNotMatch(source, /sha256\.slice\(/u);
  assert.doesNotMatch(source, /previousRow\.className/u);
});

test('Milthm reuses game routes, previews, search and native chart metadata', () => {
  const data = getSiteData();
  const game = data.games.find(game => game.slug === 'milthm')!;
  assert.deepEqual(game.categories.map(category => category.slug), ['jacket']);
  const jackets = data.galleries['milthm/jacket']!;
  assert.equal(game.count, jackets.length);
  const ids = new Set(jackets.map(resource => resource.resourceId));
  assert.equal(jackets.flatMap(resource => resource.variants).length, catalog.variants.filter(variant => ids.has(variant.resourceId)).length);
  assert.ok(jackets.some(resource => resource.variants.length > 1));
  assert.ok(jackets.every(resource => resource.preview?.small && resource.original && !resource.upscaled));
  const lost = jackets.find(resource => resource.displayTitle === 'Lost Civilization')!;
  assert.equal(lost.artist, 'Laur vs CK');
  assert.equal(lost.metadata.jacketIllustrator, '水沐汐');
  assert.deepEqual(lost.charts?.map(chart => [chart.difficulty, chart.level, chart.constant]), [
    ['Drizzle', '2.0', '2.0'], ['Sprinkle', '4.2', '4.2'], ['Cloudburst', '11.3', '11.3'], ['Clear', '4.25*', undefined],
  ]);
  const facets = getCategoryBrowseConfig('milthm', 'jacket', jackets);
  assert.deepEqual(facets.facets.find(facet => facet.key === 'chart')?.options.map(option => option.value), [
    'Drizzle', 'Sprinkle', 'Cloudburst', 'Clear', 'Special',
  ]);
  assert.ok(facets.facets.find(facet => facet.key === 'constant')?.histogram);
  assert.ok(facets.facets.find(facet => facet.key === 'pack')?.options.length);
  assert.ok(data.searchIndex.some(entry => entry.game === 'milthm' && entry.keywords.includes('Hoshifuru Yoruni')));
  assert.ok(fs.existsSync('apps/site/public/game-icons/milthm.webp'));
});


test('Milthm retains source story charts and their artwork while projecting only visible charts', () => {
  const isStory = (chart: unknown) => chart !== null && typeof chart === 'object' && 'difficulty' in chart
    && ['Drizzle_Story', 'Sprinkle_Story', 'Cloudburst_Story'].includes(String(chart.difficulty));
  const milthm = catalog.resources.filter(resource => resource.game === 'milthm');
  const storySong = milthm.find(resource => Array.isArray(resource.metadata.charts) && resource.metadata.charts.some(isStory))!;
  const charts = storySong.metadata.charts as unknown[];
  const projected = getSiteData().galleries['milthm/jacket']!.find(resource => resource.resourceId === storySong.id)!;
  assert.equal(charts.filter(isStory).length, 3);
  assert.ok(projected.charts?.length);
  assert.ok(![...(projected.charts ?? []), ...(projected.specialCharts ?? [])].some(isStory));
  assert.ok(!projected.searchTerms?.some(term => term.endsWith('_Story')));
  const storyOnly = { ...storySong, metadata: { ...storySong.metadata, charts: charts.filter(isStory) } };
  const fixture = { ...catalog, resources: [storyOnly] } as typeof catalog;
  const storyProjection = projectCatalog(fixture, rosBaseUrl).resources.find(resource => resource.resourceId === storySong.id)!;
  assert.deepEqual(storyProjection.variants, projected.variants);
  assert.equal(storyProjection.chartDataStatus, 'unavailable');
  assert.equal(storyProjection.facets?.chart, undefined);
  const facets = getCategoryBrowseConfig('milthm', 'jacket', [storyProjection]).facets;
  assert.ok(!facets.some(facet => facet.key === 'chart' || facet.key === 'constant'));
});

test('Berry Melody preserves native Header art, chart grades and precise constants', () => {
  const data = getSiteData();
  const jackets = data.galleries['berrymelody/jacket']!;
  const source = catalog.resources.filter(r => r.game === 'berrymelody' && r.lifecycle.status === 'published');
  const sourceCharts = source.flatMap(r => r.metadata.charts as { difficulty: string; constant?: string }[]);
  const charts = jackets.flatMap(r => r.charts ?? []);
  // Totals grow with every game update. What must hold is that the projection loses nothing.
  assert.ok(source.length > 0 && sourceCharts.length > source.length);
  assert.equal(jackets.length, source.length);
  assert.equal(charts.length, sourceCharts.length);
  assert.ok(jackets.every(r => r.preview?.small && r.original && !r.upscaled));
  const beta = jackets.find(r => r.displayTitle === 'βehexeη-δ')!;
  assert.equal(beta.artist, 'GRAPEWiLD');
  assert.equal(beta.metadata.jacketIllustrator, 'Co2');
  assert.ok(charts.some(c => c.level?.endsWith('+') && Number(c.constant) % 1 > 0));
  const isSpecial = (c: { difficulty: string }) => ['DREAMY', 'FOOL'].includes(c.difficulty);
  const special = charts.filter(isSpecial);
  assert.ok(special.length > 0);
  assert.equal(special.length, sourceCharts.filter(isSpecial).length);
  assert.ok(special.every(c => c.constant === undefined));
  assert.ok(special.some(c => c.level === '-45'));
  const voids = (list: { difficulty: string; constant?: string | undefined }[]) => list.filter(c => c.difficulty === 'VOID').map(c => Number(c.constant));
  assert.ok(voids(charts).length > 0 && voids(charts).every(Number.isFinite));
  assert.deepEqual(voids(charts), voids(sourceCharts), 'VOID keeps its native constant');
  const config = getCategoryBrowseConfig('berrymelody', 'jacket', jackets);
  assert.ok(config.facets.find(f => f.key === 'constant')?.histogram);
  assert.equal(config.facets.find(f => f.key === 'level'), undefined);
  assert.deepEqual(new Set(config.facets.find(f => f.key === 'pack')?.options.map(o => o.value)), new Set(source.map(r => r.metadata.pack)));
  assert.equal(data.games.find(game => game.slug === 'berrymelody')?.categories.find(category => category.slug === 'jacket')?.count, source.length);
  assert.ok(data.searchIndex.some(e => e.game === 'berrymelody' && e.keywords.includes('bexehendelta')));
  assert.ok(fs.existsSync('apps/site/public/game-icons/berrymelody.webp'));
});
