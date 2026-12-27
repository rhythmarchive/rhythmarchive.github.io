import { histogramBins } from "../src/lib/range-histogram";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  BROWSE_GAMES,
  BROWSE_PAGE_SIZE,
  browseDifficultyHistogram,
  compareDisplayLevels,
  compareBrowseItems,
  getBrowseSortOptions,
  compareVersionStrings,
  defaultBrowseUrlState,
  displayBrowseItem,
  filterBrowseItems,
  groupBrowseFacetOptions,
  getBrowseFacetOptions,
  parseBrowseUrlState,
  searchRank,
  serializeBrowseUrlState,
  type ArcaeaBrowseUrlState,
  type ArcaeaFacetOptions,
  type BrowseArtwork,
  type BrowseGalleryItem,
  type BrowseResolvedResource,
  type InfalsusBrowseUrlState,
  type InfalsusFacetOptions,
  type PhigrosBrowseUrlState,
  type RizlineBrowseUrlState,
  type RizlineFacetOptions,
} from "../src/lib/browse-gallery";
import { getBrowseGalleryBuild, getSiteData, loadFormalBrowseProjections } from "../src/lib/site-data";
import { browseCardView } from "../src/lib/card-view-model";
import { formatArcaeaAddedVersion } from "../src/lib/public-display";
import { browserBrowseData } from "../src/lib/gallery-projection";
import { highestChartConstant } from "../src/lib/gallery-sort";
import { getCategoryBrowseConfig } from "../src/lib/category-browse";
import { compareNaturalText } from "../src/lib/search";
import { cardFavoriteCategory } from "../src/lib/batch";

const formalBrowse = getBrowseGalleryBuild();
const sourceBrowse = loadFormalBrowseProjections();
const publicIds = new Set(getSiteData().resources.map(resource => resource.resourceId));

test("favorites resolve each browse artwork to its own public gallery, including Phigros specials", () => {
  const byId = new Map(getSiteData().resources.map(resource => [resource.resourceId, resource.category]));
  for (const game of BROWSE_GAMES) {
    const gallery = formalBrowse[game];
    for (const item of gallery.items) {
      for (const resource of [item, ...item.artworks]) {
        assert.equal(cardFavoriteCategory(resource, gallery.category, true), byId.get(resource.resourceId), resource.resourceId);
      }
    }
  }
  assert.equal(cardFavoriteCategory({ resourceType: "phigros-april-fools" }, "jacket", true), "phigros-april-fools");
  assert.equal(cardFavoriteCategory({ resourceType: "story-texture" }, "story-cg", false), "story-cg");
  assert.equal(cardFavoriteCategory({ resourceType: "rizcard-layout" }, "rizcard", false), "rizcard");
  assert.equal(cardFavoriteCategory({ category: "story-cg" }, undefined, false), "story-cg");
});

test("all jacket menus share base options and verified Arcaea, Rizline and Rotaeno constants are sortable", () => {
  const expected = ["默认排序", "浏览量从多到少", "曲名 A-Z", "曲名 Z-A", "曲师 A-Z", "曲师 Z-A"];
  for (const game of BROWSE_GAMES) {
    assert.deepEqual(getBrowseSortOptions(formalBrowse[game]).slice(0, expected.length).map(option => option.label), expected);
  }
  const rotaeno = getSiteData().resources.filter(resource => resource.game === "rotaeno" && resource.category === "jacket");
  const options = getCategoryBrowseConfig("rotaeno", "jacket", rotaeno).sortOptions;
  assert.deepEqual(options.slice(0, expected.length).map(option => option.label), expected);
  assert.ok(options.some(option => option.value === "level-desc" && option.label === "最高定数高 → 低"));
  for (const game of ["arcaea", "rizline"] as const) {
    const items = formalBrowse[game].items;
    for (const sort of ["level-desc", "level-asc"] as const) {
      const state = parseBrowseUrlState(game, `sort=${sort}`, items);
      assert.equal(state.sort, sort);
      assert.equal(serializeBrowseUrlState(state).toString(), `sort=${sort}`);
      const sorted = filterBrowseItems(items, state).filter(item => !["archive-extra", "unresolved-extra"].includes(item.recordKind));
      const values = sorted.map(highestChartConstant);
      const firstMissing = values.indexOf(undefined);
      if (firstMissing >= 0) assert.ok(values.slice(firstMissing).every(value => value === undefined));
      const known = values.filter((value): value is number => value !== undefined);
      assert.ok(known.length > 0);
      assert.deepEqual(known, [...known].sort((a, b) => sort === "level-desc" ? b - a : a - b));
    }
  }
});

test("Browse uses the gallery natural title order and keeps missing artists and versions last", () => {
  const titles = ["白と黒のバケモノ", "大和撫子 -Wild Dances-", "Song 10", "Song 2"];
  const items = titles.map(displayTitle => makeArcaeaItem({ displayTitle }));
  assert.deepEqual([...items].sort((a, b) => compareBrowseItems(a, b, "title-asc")).map(item => item.displayTitle), [...titles].sort(compareNaturalText));
  const missing = makeArcaeaItem();
  delete missing.artist;
  delete missing.version;
  const known = makeArcaeaItem();
  for (const sort of ["artist-asc", "artist-desc", "version-asc", "version-desc"] as const) {
    assert.ok(compareBrowseItems(missing, known, sort) > 0, sort);
    assert.ok(compareBrowseItems(known, missing, sort) < 0, sort);
  }
});

test("Phigros Hydra uses its native title in Browse, detail and search while keeping separate credits", () => {
  const id = "01a00093-3e03-7b58-bed7-2139577cd83b";
  const data = getSiteData();
  const resource = data.resources.find((entry) => entry.resourceId === id);
  const item = formalBrowse.phigros.items.find((entry) => entry.resourceId === id);
  const search = data.searchIndex.find((entry) => entry.resourceId === id);
  assert.equal(sourceBrowse.phigros.tracks.find((track) => track.artwork?.resourceId === id)?.displayTitle, "Hydra");
  assert.equal(resource?.displayTitle, "Hydra");
  assert.equal(item?.displayTitle, "Hydra");
  assert.equal(search?.title, "Hydra");
  assert.equal(resource?.metadata.composer, "James Landino X Akira Complex");
  assert.equal(item?.artist, "James Landino X Akira Complex");
});

test("Browse card model keeps selected artwork identity and Phigros pack labels", () => {
  const phigros = formalBrowse.phigros.items.find((item) => item.pack);
  assert.ok(phigros);
  const view = browseCardView(phigros);
  assert.equal(view.resourceId, phigros.resourceId);
  assert.equal(view.route, phigros.route);
  assert.equal(view.context, phigros.pack);
  assert.ok(!view.labels.includes(phigros.pack!));
  assert.equal("original" in view || "upscaled" in view, false);
  const rizline = formalBrowse.rizline.items.find((item) => item.subtitle);
  assert.ok(rizline);
  assert.equal(browseCardView(rizline).subtitle, undefined);
});

test("Arcaea regular Songs are one card each and Undying Macula belongs to Liminal Eclipse", () => {
  const songs = formalBrowse.arcaea.items.filter((item) => item.recordKind === "song");
  const expectedSongIds = sourceBrowse.arcaea.songs.filter(song => song.artworks.some(art => art.resourceId && publicIds.has(art.resourceId))).map(song => song.songId);
  assert.deepEqual(new Set(songs.map(item => item.songId)), new Set(expectedSongIds));
  assert.equal(new Set(songs.map((item) => item.songId)).size, songs.length);
  assert.equal(songs.filter((item) => item.songId === "ignotus").length, 1);
  assert.ok(formalBrowse.diagnostics.arcaea.skipped.every(item => item.reason.length > 0));
  assert.ok(formalBrowse.diagnostics.arcaea.skipped.every((item) => item.recordKind === "song" && item.reason === "no-resolved-artwork-resource"));
  const macula = formalBrowse.arcaea.items.filter(item => item.resourceId === "01a00092-4360-705a-93ce-7b846e671fd1");
  assert.equal(macula.length, 1);
  assert.equal(macula[0]?.songId, "undyingmacula");
  assert.equal(macula[0]?.pack, "Liminal Eclipse");
  const sacrosanct = songs.find((item) => item.songId === "sacrosanct");
  assert.equal(sacrosanct?.displayTitle, "⊥⊬");
  assert.deepEqual(sacrosanct?.charts.filter((chart) => "displayLevel" in chart).map((chart) => [chart.difficultyClass, chart.displayLevel]), [["FTR", "10+"], ["PRS", "9"], ["PST", "6"]]);
});

test("Arcaea BYD artwork overrides only after a matching chart filter", () => {
  const item = makeArcaeaItem({
    resourceId: "default-resource",
    charts: [
      { difficultyClass: "FTR", displayLevel: "9" },
      { difficultyClass: "BYD", displayLevel: "10+" },
    ],
    artworks: [
      makeArtwork("default-resource", "default"),
      makeArtwork("byd-resource", "difficulty", "BYD"),
    ],
  });
  const state = arcaeaState({ chart: ["BYD"] });
  assert.deepEqual(filterBrowseItems([item], state).map((entry) => entry.resourceId), ["default-resource"]);
  assert.equal(displayBrowseItem(item, state.chart).resourceId, "byd-resource");
  assert.equal(displayBrowseItem(item, state.chart).selectedArtworkDifficulty, "BYD");
});

test("Arcaea keeps default artwork when a BYD chart has no BYD artwork", () => {
  const item = makeArcaeaItem({
    charts: [{ difficultyClass: "BYD", displayLevel: "10" }],
    artworks: [makeArtwork("default-resource", "default")],
  });
  assert.equal(filterBrowseItems([item], arcaeaState({ chart: ["BYD"] })).length, 1);
  assert.equal(displayBrowseItem(item, ["BYD"]).resourceId, "default-resource");
});

test("Arcaea constant ranges select only a matching chart's artwork", () => {
  const item = makeArcaeaItem({
    charts: [{ difficultyClass: "FTR", displayLevel: "9", constant: "9.2" }, { difficultyClass: "BYD", displayLevel: "10+", constant: "10.8" }],
    artworks: [makeArtwork("default-resource", "default"), makeArtwork("byd-resource", "difficulty", "BYD")],
  });
  const range = { min: 10.8, max: 10.8 };
  assert.equal(filterBrowseItems([item], arcaeaState({ chart: ["FTR"], difficulty: range })).length, 0);
  assert.equal(filterBrowseItems([item], arcaeaState({ difficulty: range })).length, 1);
  assert.equal(displayBrowseItem(item, [], range).resourceId, "byd-resource");
  assert.equal(displayBrowseItem(item, [], { min: 9, max: 11 }, ["9"]).resourceId, "default-resource");
  assert.equal(filterBrowseItems([makeArcaeaItem()], arcaeaState({ difficulty: { min: 8, max: 10 } })).length, 0, "display grades do not substitute for unknown constants");
});

test("all Browse games restore, normalize and clear the shared constant range", () => {
  for (const game of BROWSE_GAMES) {
    const data = formalBrowse[game];
    const range = getBrowseFacetOptions(data).difficultyRange;
    assert.ok(range, game);
    const min = range.min + 1, max = range.max - 1;
    const state = { ...defaultBrowseUrlState(game), difficulty: { min, max } };
    assert.deepEqual(parseBrowseUrlState(game, serializeBrowseUrlState(state), data.items), state);
    assert.deepEqual(parseBrowseUrlState(game, `difficulty-min=${max}&difficulty-max=${min}`, data.items).difficulty, { min, max });
    assert.equal(serializeBrowseUrlState(defaultBrowseUrlState(game)).has("difficulty-min"), false);
    const filtered = filterBrowseItems(data.items, state);
    assert.ok(filtered.length > 0);
    assert.ok(filtered.every((item) => item.charts.some((c) => c.constant && Number(c.constant) >= min && Number(c.constant) <= max)));
    const browser = browserBrowseData(data);
    assert.ok(browser.items.every((item) => item.charts.every((c) => !["notes", "noter", "combo", "sourceUrl", "fieldSources"].some((key) => key in c))));
  }
});

test("difficulty-linked Browse buckets count the same chart rows as the selected filters", () => {
  for (const game of BROWSE_GAMES) {
    const data = formalBrowse[game];
    const options = getBrowseFacetOptions(data);
    const range = options.difficultyRange!;
    for (const names of [[options.charts[0]!], [options.charts.at(-1)!], [options.charts[0]!, options.charts.at(-1)!]]) {
      const name = names.join(",");
      const histogram = browseDifficultyHistogram(data, range, names);
      assert.ok(histogram.min! >= range.min && histogram.max! <= range.max);
      const state = parseBrowseUrlState(game, new URLSearchParams({ chart: name }), data.items);
      for (const [index, { low: min, high: max, count }] of histogramBins(histogram).entries()) {
        assert.equal(count, filterBrowseItems(data.items, { ...state, difficulty: { min, max } }).length, `${game} ${name}: bucket ${index}`);
      }
    }
  }
});

test("a single constant has a selectable bin and unknown constants keep the fallback axis", () => {
  const data = { items: [makeArcaeaItem({ charts: [{ difficultyClass: "PST", displayLevel: "3", constant: "3.5" }, { difficultyClass: "FTR", displayLevel: "9" }] })] };
  const range = { min: 1, max: 12, step: .1 };
  const past = browseDifficultyHistogram(data, range, ["PST"]);
  const future = browseDifficultyHistogram(data, range, ["FTR"]);
  assert.equal(past.counts.reduce((sum, count) => sum + count, 0), 1);
  assert.ok(future.counts.every((count) => count === 0));
  assert.deepEqual([past.min, past.max], [1, 12]);
  assert.deepEqual([future.min, future.max], [1, 12]);
});

test("Arcaea exposes verified constants and preserves levels for pending World Extend charts", () => {
  const songs = formalBrowse.arcaea.items.filter((item) => item.recordKind === "song");
  // 7.3.10c, 2026-12-24. Template:ChartConstant.json lacks these three songs.
  // The APK supplies display levels only. Keep every other chart covered.
  const pending = new Map([
    ["bittertimes", ["3", "6", "8", "9+"]],
    ["dancingmoon", ["3", "6", "8", "9"]],
    ["macchitodoncho", ["4", "7+", "9", "10"]],
  ]);
  for (const song of songs) {
    const levels = song.songId && pending.get(song.songId);
    if (levels) assert.equal(song.charts.length, levels.length);
    for (const chart of song.charts) {
      const difficulty = "difficultyClass" in chart ? chart.difficultyClass : "";
      if (!levels) assert.ok(chart.constant, `${song.songId}:${difficulty}`);
      else {
        assert.ok("displayLevel" in chart);
        assert.equal(chart.displayLevel, levels[["PST", "PRS", "FTR", "ETR"].indexOf(difficulty ?? "")]);
      }
    }
  }
  const raiden = songs.find((song) => song.songId === "raiden")!;
  assert.equal(raiden.charts.find((c) => "difficultyClass" in c && c.difficultyClass === "ETR")?.constant, "10.4");
  const chateau = songs.find((song) => song.songId === "chateaudecartes")!;
  assert.equal(chateau.charts.find((c) => "difficultyClass" in c && c.difficultyClass === "PST")?.constant, "4.5");
  const range = getBrowseFacetOptions(formalBrowse.arcaea).difficultyRange!;
  assert.equal(range.min, 1);
  const low = filterBrowseItems(songs, arcaeaState({ chart: ["PST"], difficulty: { min: 3.5, max: 3.5 } }));
  assert.ok(low.some((song) => song.songId === "undefined"));
  assert.ok(low.every((song) => song.charts.some((c) => "difficultyClass" in c && c.difficultyClass === "PST" && c.constant === "3.5")));
  const un = songs.find((song) => song.songId === "un")!;
  assert.equal(un.charts.find((c) => "difficultyClass" in c && c.difficultyClass === "PRS")?.constant, "7.8");
});

test("legacy Browse level URLs cannot silently narrow results or override constant ranges", () => {
  for (const game of BROWSE_GAMES) {
    const data = formalBrowse[game];
    const range = getBrowseFacetOptions(data).difficultyRange!;
    const params = new URLSearchParams({ level: "14", "difficulty-min": String(range.max), "difficulty-max": String(range.max) });
    const state = parseBrowseUrlState(game, params, data.items);
    assert.deepEqual(state, { ...defaultBrowseUrlState(game), difficulty: { min: range.max, max: range.max } });
    assert.equal(serializeBrowseUrlState(state).has("level"), false);
    params.delete("difficulty-min");
    params.delete("difficulty-max");
    assert.equal(filterBrowseItems(data.items, parseBrowseUrlState(game, params, data.items)).length, data.items.length);
  }
});

test("Arcaea difficulty and level filters require the same Chart object", () => {
  const item = makeArcaeaItem({
    charts: [
      { difficultyClass: "FTR", displayLevel: "9" },
      { difficultyClass: "BYD", displayLevel: "10+" },
    ],
  });
  assert.equal(filterBrowseItems([item], arcaeaState({ chart: ["FTR"], level: ["10+"] })).length, 0);
  assert.equal(filterBrowseItems([item], arcaeaState({ chart: ["FTR"], level: ["9"] })).length, 1);
});

test("Arcaea rating-plus and component version comparisons are semantic", () => {
  assert.ok(compareDisplayLevels("9+", "9") > 0);
  assert.ok(compareDisplayLevels("10", "9+") > 0);
  assert.ok(compareVersionStrings("6.10", "6.9") > 0);
  assert.ok(compareVersionStrings("5.10", "5.9") > 0);
  assert.ok(compareVersionStrings("6.10", "6.1") > 0);
  assert.ok(compareVersionStrings("3.12.6", "3.5.3") > 0);
  assert.ok(compareVersionStrings("6.13.10", "6.3.3") > 0);
});

test("UNDERTALE and its append keep both layouts and selects the full cover by default", () => {
  for (const id of ["heartache", "deathbyglamour", "yourbestnightmare", "lastgoodbye", "megalovania", "spiderdance", "spearofjustice", "asgore"]) {
    const item = formalBrowse.arcaea.items.find(entry => entry.songId === id);
    assert.ok(item);
    const source = sourceBrowse.arcaea.songs.find(song => song.songId === id)!;
    assert.deepEqual(source.artworks.map(art => art.sourcePath?.split("/").pop()), ["1080_base.jpg", "1080_base_256.jpg"]);
    assert.equal(item.resourceId, source.artworks[0]?.resourceId);
    assert.equal(new Set(item.artworks.map(art => art.resourceId)).size, 2);
  }
});

test("Arcaea specials, extras, aliases, and same-title families remain discoverable", () => {
  const arcaeaKinds = countKinds(formalBrowse.arcaea.items);
  assert.deepEqual(new Set(Object.keys(arcaeaKinds)), new Set(["song", "special", "archive-extra"]));
  const extras = formalBrowse.arcaea.items.filter(item => item.recordKind === "archive-extra");
  assert.deepEqual(extras.map(item => item.displayTitle).sort(), ["新手教程", "随机选曲"]);
  const special = formalBrowse.arcaea.items.find((item) => item.displayTitle === "Ignotus Afterburn");
  assert.ok(special);
  assert.equal(special.version, "1.6.1");
  assert.equal(special.releaseDate, "2018-04-01");
  assert.equal(special.badge, "愚人节 2018");
  assert.equal(filterBrowseItems(formalBrowse.arcaea.items, arcaeaState({ q: "Ignotus Afterburn" })).some((item) => item.key === special.key), true);

  const specialTitles = [
    "Ignotus Afterburn",
    "Red and Blue and Green",
    "Singularity VVVIP",
    "overdead.",
    "Mistempered Malignance",
    "0xe0e1ccull",
    "HIVEMIND INTERLINKED",
    "Live Faster Die Younger",
    "UNUSED LEVELS",
  ];
  const specials = formalBrowse.arcaea.items.filter((item) => specialTitles.includes(item.displayTitle));
  assert.equal(specials.length, specialTitles.length);
  const descending = filterBrowseItems(formalBrowse.arcaea.items, arcaeaState({ sort: "version-desc" }));
  const ascending = filterBrowseItems(formalBrowse.arcaea.items, arcaeaState({ sort: "version-asc" }));
  const descendingPositions = specialTitles.map((title) => descending.findIndex((item) => item.displayTitle === title));
  const ascendingPositions = specialTitles.map((title) => ascending.findIndex((item) => item.displayTitle === title));
  assert.ok(descendingPositions.every((position, index) => index === 0 || position < descendingPositions[index - 1]!));
  assert.ok(ascendingPositions.every((position, index) => index === 0 || position > ascendingPositions[index - 1]!));
  assert.notEqual(descending[0]?.recordKind, "special");

  const family = [
    makeArcaeaItem({ key: "song:last", displayTitle: "Last", resourceId: "last" }),
    makeArcaeaItem({ key: "song:last-moment", displayTitle: "Last | Moment", resourceId: "last-moment" }),
    makeArcaeaItem({ key: "song:last-eternity", displayTitle: "Last | Eternity", resourceId: "last-eternity" }),
  ];
  const familyResults = filterBrowseItems(family, arcaeaState({ q: "Last" }));
  assert.deepEqual(familyResults.map((item) => item.displayTitle), ["Last", "Last | Eternity", "Last | Moment"]);
  assert.equal(new Set(familyResults.map((item) => item.key)).size, 3);
});

test("Arcaea archive and unresolved extras stay at the end under explicit sorting", () => {
  const sorted = filterBrowseItems(formalBrowse.arcaea.items, arcaeaState({ sort: "title-asc" }));
  const firstTail = sorted.findIndex((item) => item.recordKind === "archive-extra" || item.recordKind === "unresolved-extra");
  assert.ok(firstTail >= 0);
  assert.ok(sorted.slice(firstTail).every((item) => item.recordKind === "archive-extra" || item.recordKind === "unresolved-extra"));
});

test("Browse search ranking is deterministic and covers title, aliases, artist, and other terms", () => {
  const entries = [
    makeArcaeaItem({ resourceId: "other", displayTitle: "Other", searchTerms: ["target keyword"] }),
    makeArcaeaItem({ resourceId: "artist", displayTitle: "Artist Song", artist: "Target" }),
    makeArcaeaItem({ resourceId: "alias", displayTitle: "Alias Song", titleAliases: ["Target"] }),
    makeArcaeaItem({ resourceId: "contains", displayTitle: "A Target Song" }),
    makeArcaeaItem({ resourceId: "prefix", displayTitle: "Target Song" }),
    makeArcaeaItem({ resourceId: "exact", displayTitle: "Target" }),
  ];
  assert.deepEqual(filterBrowseItems(entries, arcaeaState({ q: "target" })).map((item) => item.resourceId), ["exact", "prefix", "contains", "alias", "artist", "other"]);
  assert.equal(searchRank(entries[0]!, "target"), 7);
});

test("Arcaea facets use projection metadata and level/version ordering", () => {
  const options = getBrowseFacetOptions(formalBrowse.arcaea) as ArcaeaFacetOptions;
  assert.deepEqual(options.charts, ["PST", "PRS", "FTR", "BYD", "ETR", "INSCRIBED"]);
  assert.ok(options.packs.includes("Absolute Reason"));
  assert.ok(!options.packs.includes("single"));
  assert.deepEqual(options.levels.slice(0, 6), ["1", "2", "3", "4", "5", "6"]);
  assert.ok(options.versions.indexOf("6.10") < options.versions.indexOf("6.9"));
  assert.deepEqual(groupBrowseFacetOptions(["6.13.10", "6.13", "3.12.6", "3.12"], formatArcaeaAddedVersion), [
    { label: "6.13", values: ["6.13.10", "6.13"] },
    { label: "3.12", values: ["3.12.6", "3.12"] },
  ]);
});

test("Arcaea 7.0 exposes exactly four Inscribed songs and keeps the filter shareable", () => {
  const expected = new Set(["dreadarea", "rivenpilgrim", "cataclysmcry", "deinosphainein"]);
  const inscribedSongs = formalBrowse.arcaea.items.filter((item) => item.recordKind === "song" && item.charts.some((chart) => "difficultyClass" in chart && chart.difficultyClass === "INSCRIBED"));
  assert.deepEqual(new Set(inscribedSongs.map((item) => item.songId)), expected);
  const filtered = filterBrowseItems(formalBrowse.arcaea.items, arcaeaState({ chart: ["INSCRIBED"] }));
  assert.deepEqual(new Set(filtered.map((item) => item.songId)), expected);
  const state = arcaeaState({ chart: ["INSCRIBED", "FTR"] });
  assert.equal(serializeBrowseUrlState(state).toString(), "chart=FTR%2CINSCRIBED");
  assert.deepEqual(parseBrowseUrlState("arcaea", "chart=INSCRIBED", formalBrowse.arcaea.items), arcaeaState({ chart: ["INSCRIBED"] }));
});

test("Browse URL state round-trips multi-select facets with stable encoding", () => {
  const state = arcaeaState({ pack: ["World Extend 4", "Absolute Reason"], chart: ["BYD", "FTR"], level: ["10+", "9"], version: ["6.9", "6.10"] });
  const serialized = serializeBrowseUrlState(state).toString();
  assert.match(serialized, /chart=FTR%2CBYD/u);
  assert.doesNotMatch(serialized, /ai=/u);
  assert.equal((parseBrowseUrlState("arcaea", "ai=1", formalBrowse.arcaea.items) as ArcaeaBrowseUrlState).ai, false);
  const parsed = parseBrowseUrlState("arcaea", serialized, formalBrowse.arcaea.items);
  assert.deepEqual(parsed, arcaeaState({ pack: ["Absolute Reason", "World Extend 4"], chart: ["FTR", "BYD"], version: ["6.10", "6.9"] }));
  assert.equal(serializeBrowseUrlState(parsed).toString(), serialized);

  const phigrosState = phigrosStateFor({ q: " After ", chart: ["AT", "EZ"], sort: "title-desc" });
  assert.equal(serializeBrowseUrlState(phigrosState).toString(), "q=After&sort=title-desc&chart=EZ%2CAT");
  assert.deepEqual(parseBrowseUrlState("phigros", serializeBrowseUrlState(phigrosState), formalBrowse.phigros.items), phigrosStateFor({ q: "After", chart: ["EZ", "AT"], sort: "title-desc" }));
});

test("Browse pagination starts at 48 and reset state is empty without changing selection identity", () => {
  assert.equal(BROWSE_PAGE_SIZE, 48);
  assert.deepEqual(defaultBrowseUrlState("arcaea"), arcaeaState());
  const item = makeArcaeaItem({
    artworks: [makeArtwork("default-resource", "default"), makeArtwork("byd-resource", "difficulty", "BYD")],
    charts: [{ difficultyClass: "BYD", displayLevel: "10", title: "BYD Title", artist: "BYD Artist" }],
  });
  const displayed = displayBrowseItem(item, ["BYD"]);
  assert.equal(displayed.resourceId, "byd-resource");
  assert.equal(displayed.route, "/r/byd-resource/");
  assert.equal(displayed.displayTitle, "BYD Title");
  assert.equal(displayed.artist, "BYD Artist");
  assert.notEqual(displayed.resourceId, item.artworks.find((artwork) => artwork.role === "default")?.resourceId);
});

test("Phigros projection keeps current, special, archive, and source-only boundaries", () => {
  const kinds = countKinds(formalBrowse.phigros.items);
  assert.deepEqual(new Set(Object.keys(kinds)), new Set(["track", "special", "archive-extra"]));
  const skippedTracks = formalBrowse.diagnostics.phigros.skipped.filter((item) => item.recordKind === "track");
  const skippedSpecials = formalBrowse.diagnostics.phigros.skipped.filter((item) => item.recordKind === "special");

  assert.ok(skippedTracks.every((item) => item.identity.includes("Random.SobremSilentroom")));

  assert.ok(skippedSpecials.every((item) => item.reason === "non-jacket-april-fools-artwork"));
  assert.ok(formalBrowse.phigros.items.filter((item) => item.recordKind === "special").every((item) => item.original?.width === 2048 && item.original?.height === 1080));
  assert.equal(formalBrowse.phigros.items.some((item) => item.sourceIdentityCandidate?.endsWith("Random.SobremSilentroom.1/")), false);
  assert.equal(formalBrowse.phigros.items.some((item) => item.sourceIdentityCandidate?.endsWith("Random.SobremSilentroom.6/")), false);
  assert.equal(formalBrowse.phigros.items.some((item) => item.displayTitle === "Random"), true);
  assert.equal(formalBrowse.phigros.items.some((item) => item.displayTitle === "INTRODUCTION"), true);
});

test("Phigros falls back to a reliable source artist while preserving source search terms", () => {
  const noDisplayArtist = formalBrowse.phigros.items.find((item) => item.sourceTitle === "000AinSophAur");
  assert.ok(noDisplayArtist);
  assert.equal(noDisplayArtist.artist, "Yumeji");
  assert.equal(noDisplayArtist.sourceArtist, "Yumeji");
  assert.equal(filterBrowseItems(formalBrowse.phigros.items, phigrosStateFor({ q: "000AinSophAur" })).some((item) => item.key === noDisplayArtist.key), true);
  assert.equal(filterBrowseItems(formalBrowse.phigros.items, phigrosStateFor({ q: "Yumeji" })).some((item) => item.key === noDisplayArtist.key), true);
});

test("Phigros primary difficulty facets use structural charts and exclude Legacy/Error", () => {
  const options = getBrowseFacetOptions(formalBrowse.phigros);
  assert.deepEqual(options.charts, ["EZ", "HD", "IN", "AT"]);
  assert.ok(!options.charts.includes("Legacy" as never));
  const legacy = formalBrowse.phigros.items.find((item) => item.charts.some((chart) => "structurallyPresent" in chart && chart.difficultyClass === "Legacy"));
  assert.ok(legacy);
  assert.equal(filterBrowseItems([legacy], phigrosStateFor({ chart: ["AT"] })).length, 0);
  const errorTrack = formalBrowse.phigros.items.find((item) => item.charts.some((chart) => "errorVariant" in chart && chart.errorVariant));
  assert.ok(errorTrack);
  assert.equal(options.charts.includes("Error" as never), false);
});


test("Phigros exposes APK-backed pack facets, URL state, and highest-level sorting", () => {
  const options = getBrowseFacetOptions(formalBrowse.phigros) as { packs: string[]; charts: string[]; levels: string[]; difficultyRange?: { min: number; max: number; step: number } };
  assert.ok(options.packs.includes("Single"));
  assert.ok(options.levels.includes("14"));
  assert.equal(options.difficultyRange?.step, 0.1);
  const single = filterBrowseItems(formalBrowse.phigros.items, phigrosStateFor({ pack: ["Single"] }));
  assert.ok(single.length > 0);
  assert.ok(single.every((item) => item.pack === "Single"));
  const state = phigrosStateFor({ pack: ["Single"], difficulty: { min: 14.4, max: 14.4 }, sort: "level-desc" });
  const serialized = serializeBrowseUrlState(state).toString();
  assert.equal(serialized, "sort=level-desc&pack=Single&difficulty-min=14.4&difficulty-max=14.4");
  assert.deepEqual(parseBrowseUrlState("phigros", serialized, formalBrowse.phigros.items), state);
  const levelFiltered = filterBrowseItems(formalBrowse.phigros.items, phigrosStateFor({ level: ["14"] }));
  assert.ok(levelFiltered.length > 0);
  assert.ok(levelFiltered.every((item) => item.charts.some((chart) => "level" in chart && Math.floor(Number(chart.level)) === 14)));
  const difficultyFiltered = filterBrowseItems(formalBrowse.phigros.items, phigrosStateFor({ difficulty: { min: 14.4, max: 14.4 } }));
  assert.ok(difficultyFiltered.length > 0);
  assert.ok(difficultyFiltered.every((item) => item.charts.some((chart) => chart.constant === "14.4")));
  const sorted = filterBrowseItems(formalBrowse.phigros.items.filter((item) => item.pack === "Single"), phigrosStateFor({ sort: "level-desc" }));
  const maxLevel = (item: BrowseGalleryItem): number => Math.max(...item.charts.filter((chart) => "structurallyPresent" in chart && chart.available !== false && chart.status !== "legacy" && !chart.errorVariant).map((chart) => Number("level" in chart ? chart.level : undefined)).filter(Number.isFinite));
  assert.ok(maxLevel(sorted[0]!) >= maxLevel(sorted.at(-1)!));
});

test("Phigros special and archive records stay separate even with repeated titles", () => {
  const matches = filterBrowseItems(formalBrowse.phigros.items, phigrosStateFor({ q: "After ZABANIYA" }));
  assert.equal(matches.length, 2);
  assert.deepEqual(new Set(matches.map((item) => item.recordKind)), new Set(["track", "special"]));
  assert.equal(new Set(matches.map((item) => item.resourceId)).size, 2);
  assert.equal(new Set(formalBrowse.phigros.items.map(item => item.key)).size, formalBrowse.phigros.items.length);
});

test("Phigros level sorting keeps records without a level at the end in both directions", () => {
  const dataLess = (item: BrowseGalleryItem): boolean => !item.charts.some((chart) => "structurallyPresent" in chart
    && chart.structurallyPresent
    && chart.available !== false
    && chart.status !== "legacy"
    && !chart.errorVariant
    && Number.isFinite(Number(chart.level)));
  const levels = (item: BrowseGalleryItem): number[] => item.charts
    .filter((chart) => "structurallyPresent" in chart && chart.structurallyPresent && chart.available !== false && chart.status !== "legacy" && !chart.errorVariant)
    .map((chart) => Number("level" in chart ? chart.level : undefined))
    .filter(Number.isFinite);

  // The April Fools specials and archive extras carry no level at all.
  assert.ok(formalBrowse.phigros.items.some(dataLess));

  for (const sort of ["level-desc", "level-asc"] as const) {
    const sorted = filterBrowseItems(formalBrowse.phigros.items, phigrosStateFor({ sort }));
    const firstDataLess = sorted.findIndex(dataLess);
    assert.ok(firstDataLess > 0, `${sort} must start with records that actually have a level`);
    assert.ok(sorted.slice(firstDataLess).every(dataLess), `${sort} must keep every data-less record at the tail`);

    const ordered = sorted.map((item) => Math.max(...levels(item))).filter(Number.isFinite);
    assert.deepEqual(ordered, [...ordered].sort((left, right) => sort === "level-desc" ? right - left : left - right));
  }
});

test("Infalsus level sorting stays monotonic because every Song publishes a level", () => {
  for (const sort of ["level-desc", "level-asc"] as const) {
    const sorted = filterBrowseItems(formalBrowse.infalsus.items, { game: "infalsus", q: "", sort, chart: [], level: [] } as InfalsusBrowseUrlState);
    const values = sorted.map((item) => Math.max(...item.charts.filter((chart) => "difficulty" in chart).map((chart) => Number(chart.level)).filter(Number.isFinite)));
    assert.ok(values.every(Number.isFinite), `${sort} must not contain records without a level`);
    assert.deepEqual(values, [...values].sort((left, right) => sort === "level-desc" ? right - left : left - right));
  }
});

test("In Falsus exposes chart difficulties and keeps the filter state shareable", () => {
  const options = getBrowseFacetOptions(formalBrowse.infalsus) as InfalsusFacetOptions;
  assert.deepEqual(options.charts, ["MIN", "EVO", "ULT", "FBD"]);
  assert.ok(options.levels.includes("1"));
  assert.ok(options.levels.includes("15"));
  const ultState: InfalsusBrowseUrlState = { game: "infalsus", q: "", sort: "default", chart: ["ULT"], level: [] };
  const filtered = filterBrowseItems(formalBrowse.infalsus.items, ultState);
  assert.equal(filtered.length, formalBrowse.infalsus.items.length);
  assert.ok(filtered.every((item) => item.charts.some((chart) => "difficulty" in chart && chart.difficulty === "ULT")));
  const serialized = serializeBrowseUrlState(ultState).toString();
  assert.equal(serialized, "chart=ULT");
  assert.deepEqual(parseBrowseUrlState("infalsus", serialized, formalBrowse.infalsus.items), ultState);
  const levelState: InfalsusBrowseUrlState = { game: "infalsus", q: "", sort: "level-desc", chart: [], level: ["15"] };
  assert.equal(serializeBrowseUrlState(levelState).toString(), "sort=level-desc");
  assert.deepEqual(parseBrowseUrlState("infalsus", "sort=level-desc&level=15", formalBrowse.infalsus.items), { ...levelState, level: [] });
  const levelFiltered = filterBrowseItems(formalBrowse.infalsus.items, levelState);
  assert.ok(levelFiltered.every((item) => item.charts.some((chart) => "difficulty" in chart && chart.level === "15")));
});

test("Rizline Browse groups one card per Song and preserves all artwork variants", () => {
  const songs = formalBrowse.rizline.items.filter((item) => item.recordKind === "song");
  assert.ok(songs.length > 0);
  assert.equal(new Set(songs.map((item) => item.songId)).size, songs.length);
  const expectedArtworkKeys = sourceBrowse.rizline.songs.flatMap(song => song.artworks.filter(art => art.resourceId && publicIds.has(art.resourceId)).map(art => song.songId + "/" + art.resourceId + "/" + art.variantId));
  const actualArtworkKeys = songs.flatMap(song => song.artworks.map(art => song.songId + "/" + art.resourceId + "/" + art.variantId));
  assert.deepEqual(new Set(actualArtworkKeys), new Set(expectedArtworkKeys));
  assert.ok(songs.some((item) => item.songId === "ヘーブンリースカイ.Jehezukiel.0" && item.displayTitle === "ヘーブンリー・スカイ"));
  assert.ok(songs.some((item) => item.songId === "直ST.TrinaLydia.0" && item.displayTitle === "直 -ST.-"));
  assert.ok(songs.every((item) => item.game === "rizline"));
  assert.ok(songs.every((item) => item.game !== "phigros"));
  assert.ok(songs.some((item) => item.artworks.length > 1));
  assert.ok(songs.some((item) => item.artworks.some((artwork) => artwork.variantKey === "cn")));
  assert.ok(formalBrowse.diagnostics.rizline.skipped.every(item => item.reason.length > 0));
  assert.deepEqual(defaultBrowseUrlState("rizline"), { game: "rizline", q: "", sort: "default", disc: [], series: [], chart: [] });
  const first = songs[0]!;
  const state = parseBrowseUrlState("rizline", "q=" + encodeURIComponent(first.displayTitle) + "&sort=title-desc", songs);
  assert.equal(state.game, "rizline");
  assert.ok(filterBrowseItems(songs, state).some(item => item.key === first.key));
  const facetOptions = getBrowseFacetOptions(formalBrowse.rizline) as RizlineFacetOptions;
  assert.deepEqual([...facetOptions.discs].sort(), [...new Set(songs.map(item => item.disc).filter(Boolean))].sort());
  assert.deepEqual([...facetOptions.trackSeries].sort(), [...new Set(songs.flatMap(item => item.trackSeries ?? []))].sort());
  const discState: RizlineBrowseUrlState = { game: "rizline", q: "", sort: "default", disc: ["Disc 1"], series: [], chart: [] };
  assert.ok(filterBrowseItems(songs, discState).every((item) => item.disc === "Disc 1"));
  const targetSeries = facetOptions.trackSeries.find((value) => value.includes("T.S. #1"))!;
  const seriesState: RizlineBrowseUrlState = { game: "rizline", q: "", sort: "default", disc: [], series: [targetSeries], chart: [] };
  assert.ok(filterBrowseItems(songs, seriesState).length > 0);
  assert.ok(filterBrowseItems(songs, seriesState).every((item) => item.trackSeries?.includes(targetSeries)));
  const serialized = serializeBrowseUrlState(seriesState).toString();
  assert.match(serialized, /series=/u);
  assert.deepEqual(parseBrowseUrlState("rizline", serialized, songs), seriesState);
});

test("jacket Gallery no longer filters by Resource Variant difficulty", () => {
  const browseScript = fs.readFileSync(path.join(process.cwd(), "apps", "site", "src", "scripts", "browse-gallery.ts"), "utf8");
  assert.doesNotMatch(browseScript, /variant\.difficulty/u);
});

test("Phigros chart selections are retained by the client state bridge", () => {
  const browseScript = fs.readFileSync(path.join(process.cwd(), "apps", "site", "src", "scripts", "browse-gallery.ts"), "utf8");
  assert.doesNotMatch(browseScript, /gameId === "phigros" \? \{\.\.\.parsed, chart: \[\] \}/u);
  assert.match(browseScript, /game === "phigros"/u);
  assert.match(browseScript, /selectedValues\(root, "chart"\)/u);
  assert.match(browseScript, /if \(data\.game === "phigros"\)/u);
  assert.match(browseScript, /if \(data\.game === "infalsus"\) setToggles\("chart"/u);
  assert.match(browseScript, /if \(data\.game === "rizline"\)/u);
});

test("Browse keeps constant ranges without level controls", () => {
  const browseComponent = fs.readFileSync(path.join(process.cwd(), "apps", "site", "src", "components", "BrowseGallery.astro"), "utf8");
  assert.match(browseComponent, /data-browse-range="difficulty"/u);
  assert.doesNotMatch(browseComponent, /data-browse-level|data-browse-filter-select="level"/u);
  assert.doesNotMatch(browseComponent, /data-browse-toggle-options="chart"[\s\S]*data-game="phigros"/u);
});

function makeResource(resourceId: string, hasUpscaled = false): BrowseResolvedResource {
  const preview = {
    small: { url: `https://cdn.test/${resourceId}-small.jpg`, width: 320, height: 320, mime: "image/jpeg" },
    medium: { url: `https://cdn.test/${resourceId}-medium.jpg`, width: 640, height: 640, mime: "image/jpeg" },
    large: { url: `https://cdn.test/${resourceId}-large.jpg`, width: 1280, height: 1280, mime: "image/jpeg" },
  };
  const original = { url: `https://cdn.test/${resourceId}.jpg`, downloadFilename: `${resourceId}.jpg`, mime: "image/jpeg", sizeBytes: 100 };
  return {
    resourceId,
    route: `/r/${resourceId}/`,
    resourceType: "jacket",
    preview,
    original,
    ...(hasUpscaled ? { upscaled: { ...original, url: `https://cdn.test/${resourceId}-upscaled.jpg` } } : {}),
    hasUpscaled,
  };
}

function makeArtwork(resourceId: string, role: string, difficultyClass?: "PST" | "PRS" | "FTR" | "BYD" | "ETR" | "INSCRIBED"): BrowseArtwork {
  return { ...makeResource(resourceId), role, ...(difficultyClass ? { difficultyClass } : {}) };
}

function makeArcaeaItem(overrides: Partial<BrowseGalleryItem> = {}): BrowseGalleryItem {
  const resource = makeResource("default-resource");
  return {
    ...resource,
    key: "song:test",
    game: "arcaea",
    recordKind: "song",
    displayTitle: "Song",
    artist: "Artist",
    searchTerms: ["Song", "Artist", "Pack"],
    titleAliases: [],
    artistAliases: [],
    charts: [{ difficultyClass: "FTR", displayLevel: "9" }],
    artworks: [makeArtwork("default-resource", "default")],
    artworkRole: "default",
    songId: "test",
    pack: "Pack",
    version: "6.10",
    date: null,
    orderHint: 0,
    sortIndex: 0,
    ...overrides,
  };
}

function arcaeaState(overrides: Partial<ArcaeaBrowseUrlState> = {}): ArcaeaBrowseUrlState {
  return { game: "arcaea", q: "", sort: "default", pack: [], chart: [], level: [], version: [], ai: false, ...overrides };
}

function phigrosStateFor(overrides: Partial<PhigrosBrowseUrlState> = {}): PhigrosBrowseUrlState {
  return { game: "phigros", q: "", sort: "default", pack: [], chart: [], level: [], ...overrides };
}

function countKinds(items: BrowseGalleryItem[]): Record<string, number> {
  return items.reduce<Record<string, number>>((counts, item) => {
    counts[item.recordKind] = (counts[item.recordKind] ?? 0) + 1;
    return counts;
  }, {});
}
