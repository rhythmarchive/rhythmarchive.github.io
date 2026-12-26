import assert from "node:assert/strict";
import test from "node:test";
import { compactSearchEntry, expandSearchEntry } from "../src/lib/search-projection";
import { alternativeTitles, matchesOriginalSize, readSearchIdentity } from "../src/lib/search-criteria";
import { clearSearches, recentSearches, rememberSearch } from "../src/lib/search-history";
import { matchesGalleryQuery, rankSearchEntries } from "../src/lib/search";
import { defaultBrowseUrlState, filterBrowseItems, type BrowseGalleryItem } from "../src/lib/browse-gallery";
import { getBrowseGalleryBuild, getSiteData } from "../src/lib/site-data";
import { creditPath, matchesCredit, parseCreditQuery, publicCredits, relatedCreditLinks, type CreditQuery } from "../src/lib/credits";
import { matchSearchSuggestions, publicSearchSuggestions } from "../src/lib/search-suggestions";
import type { PublicSearchCard, PublicSearchEntry } from "../src/lib/types";

const base: PublicSearchEntry = {
  resourceId: "sample", route: "/r/sample/", game: "arcaea", category: "jacket",
  categoryLabel: "曲绘", title: "Grievous Lady", artist: "Team Grimoire vs Laur", keywords: [],
};
const preview: PublicSearchCard = {
  resourceId: base.resourceId, game: base.game, categoryLabel: base.categoryLabel, resourceType: "jacket",
  image: { url: "/preview.webp", width: 300, height: 300 }, fallback: null,
};

test("credit links agree with exact public titles and complete signatures, including cross-game namesakes", () => {
  const data = getSiteData();
  const entries = publicCredits(data);
  const keys = new Set(["resourceId", "game", "category", "title", "artist", "songTitle", "illustrators"]);
  for (const entry of entries) assert.ok(Object.keys(entry).every(key => keys.has(key)));
  const selected = entries.filter(item => matchesCredit(item, { kind: "song", title: "Alexandrite", artist: "WAiKURO" }));
  assert.ok(selected.some(entry => entry.game === "arcaea"));
  assert.ok(selected.some(entry => entry.game === "paradigm-reboot"));
  assert.ok(selected.every(entry => entry.artist === "WAiKURO"));
  const chosen = selected[0]!;
  const links = relatedCreditLinks(data, chosen.resourceId);
  const same = links.find(link => link.path.includes("song="))!;
  assert.equal(same.count, new Set(selected.map(entry => entry.game)).size + " 款游戏");

  // Differential sample against the public projections, never the private catalog.
  for (let i = 0; i < entries.length; i += 79) {
    const entry = entries[i]!;
    const queries: Exclude<CreditQuery, { kind: "song" }>[] = [];
    if (entry.artist) queries.push({ kind: "artist", name: entry.artist });
    if (entry.illustrators?.[0]) queries.push({ kind: "illustrator", name: entry.illustrators[0] });
    for (const query of queries) {
      const actual = entries.filter(item => matchesCredit(item, query)).map(item => item.resourceId).sort();
      const expected = query.kind === "artist"
        ? data.searchIndex.filter(item => item.category === "jacket" && item.song?.artist?.trim().normalize("NFC") === query.name)
        : data.resources.filter(item => ["illustrator", "jacketIllustrator", "coverPainter"].some(key =>
          String(item.metadata[key] ?? "").trim().normalize("NFC") === query.name));
      assert.deepEqual(actual, expected.map(item => item.resourceId).sort());
    }
  }
});

test("credit URLs escape symbols without merging collaborators, titles, or roles", () => {
  const title = "X + Y";
  const entry = { ...base, title, artist: "A & B", illustrators: ["C"] };
  for (const name of ["A", "a & b", "A & B feat. C", "C", "A&B"]) {
    assert.equal(matchesCredit(entry, { kind: "artist", name }), false);
    assert.equal(matchesCredit(entry, { kind: "song", title, artist: name }), false);
  }
  assert.equal(matchesCredit(entry, { kind: "song", title: "XY", artist: "A & B" }), false);
  assert.equal(matchesCredit(entry, { kind: "illustrator", name: "A & B" }), false);
  for (const value of ["song=Same", "artist=", "artist=unknown", "song=&artist=A", "artist=A&artist=B", "artist=A&illustrator=A"]) {
    assert.equal(parseCreditQuery(new URLSearchParams(value)), undefined);
  }
  let seed = 4516;
  const letters = [..."符号 +&?=#/%･🎵„★"];
  for (let i = 0; i < 128; i++) {
    const name = "A" + Array.from({ length: 15 }, () => letters[(seed = seed * 16807 % 2147483647) % letters.length]).join("") + "B";
    const query: CreditQuery = { kind: "song", artist: name, title: name + " [FTR]" };
    assert.deepEqual(parseCreditQuery(new URL(creditPath(query), "https://example.invalid").searchParams), query);
  }
});

test("a chosen song disambiguates even two credits in one game, while Enter keeps related resources", () => {
  const { searchIndex, generatedAt } = getSiteData();
  const suggestions = matchSearchSuggestions(publicSearchSuggestions(searchIndex, generatedAt), "Alexandrite");
  const choices = suggestions.songs.filter(song => song.title === "Alexandrite" && song.game === "paradigm-reboot");
  assert.ok(new Set(choices.map(choice => choice.artist)).size > 1);
  const broad = rankSearchEntries(searchIndex, "Alexandrite");
  for (const song of choices) {
    const params = new URLSearchParams({ field: "song", q: song.title, songGame: song.game, credit: song.artist ?? "" });
    const selection = readSearchIdentity(new URLSearchParams(params.toString()));
    const exact = rankSearchEntries(searchIndex, song.title, selection);
    assert.ok(exact.length && exact.length < broad.length);
    assert.ok(exact.every(entry => entry.game === song.game && entry.song?.artist === song.artist && entry.category === "jacket"));
  }
  assert.equal(readSearchIdentity(new URLSearchParams("q=x&field=song&songGame=constructor&credit=x")), undefined);
  assert.deepEqual(readSearchIdentity(new URLSearchParams("q=void&field=artist")), { field: "artist" });
  assert.equal(readSearchIdentity(new URLSearchParams("field=artist")), undefined);
  const jackets = [0, 1].map(key => ({ ...base, resourceId: String(key),
    song: { key: String(key), title: "Duplicate", artist: "Composer" } }));
  const duplicate = publicSearchSuggestions(jackets, generatedAt);
  assert.equal(matchSearchSuggestions(duplicate, "Duplicate").songs.length, 1);
  assert.equal(rankSearchEntries(jackets, "Duplicate", { field: "song", credit: "Composer", songGame: "arcaea" }).length, 2);
});

test("grouped, ordinary and global galleries match compact names and split title/artist terms", () => {
  const gallery = getBrowseGalleryBuild().arcaea;
  for (const q of ["tpazolite", "tpazolite Tempestissimo", "Grievous Laur", "Laur Grievous", "World void"]) {
    const grouped = filterBrowseItems(gallery.items, { ...defaultBrowseUrlState("arcaea"), q });
    const global = rankSearchEntries(getSiteData().searchIndex, q, { game: "arcaea", category: "jacket" });
    assert.ok(grouped.length && global.length, q);
    assert.ok(grouped.some(item => global.some(entry => entry.title === item.displayTitle)), q);
  }
  for (const query of ["t-pazolite", "TPAZOLITE", "ナイト Ｔ＋ＰＡＺＯＬＩＴＥ", "ナイト rain"]) {
    assert.ok(matchesGalleryQuery(query, ["Rain", "ナイト", "t+pazolite"], []), query);
  }
  assert.equal(matchesGalleryQuery("101", [], ["10.1"]), false);
  assert.equal(matchesGalleryQuery("[]", ["X"], []), false);
});

test("an explicit sort is not overridden by the query's relevance buckets", () => {
  const gallery = getBrowseGalleryBuild().arcaea;
  const state = defaultBrowseUrlState("arcaea");
  assert.equal(state.game, "arcaea");
  for (const sort of ["title-asc", "artist-desc", "level-desc", "version-asc"] as const) {
    const filtered: BrowseGalleryItem[] = filterBrowseItems(gallery.items, { ...state, sort, q: "Laur" });
    const expected: BrowseGalleryItem[] = filterBrowseItems(gallery.items, { ...state, sort }).filter(item => filtered.includes(item));
    assert.ok(filtered.length > 1);
    assert.deepEqual(filtered.map(item => item.key), expected.map(item => item.key));
  }
});

test("original dimensions are optional; previews and video frames never qualify as originals", () => {
  const entry = expandSearchEntry(compactSearchEntry(base, preview, { width: 1920, height: 1080 }));
  assert.equal(entry.width, 300);
  assert.ok(matchesOriginalSize(entry, "16x9", 1920));
  assert.ok(!matchesOriginalSize(entry, "square", 0));
  assert.ok(!matchesOriginalSize(entry, "landscape", 1921));
  for (const compact of [compactSearchEntry(base, preview), compactSearchEntry(base, preview, { width: -2, height: 3 }),
    compactSearchEntry({ ...base, category: "video" }, preview, { width: 1920, height: 1080 })]) {
    const unknown = expandSearchEntry(compact);
    assert.equal(unknown.dims, undefined);
    assert.ok(matchesOriginalSize(unknown, "", 0));
    assert.ok(!matchesOriginalSize(unknown, "square", 0));
    assert.ok(!matchesOriginalSize(unknown, "", 1));
  }
  // Seeded width/height samples: orientation partitions the data, and swapping
  // sides inverts the aspect filter without changing the long-edge filter.
  let seed = 713;
  const next = () => (seed = seed * 16807 % 2147483647) % 4000 + 1;
  for (let i = 0; i < 500; i++) {
    const w = next(), h = i % 7 ? next() : w;
    const a = expandSearchEntry(compactSearchEntry(base, preview, { width: w, height: h }));
    const b = expandSearchEntry(compactSearchEntry(base, preview, { width: h, height: w }));
    assert.equal(["landscape", "portrait", "square"].filter(shape => matchesOriginalSize(a, shape, 0)).length, 1);
    assert.equal(matchesOriginalSize(a, "16x9", 1024), matchesOriginalSize(b, "9x16", 1024));
    assert.equal(matchesOriginalSize(a, "", 1920), Math.max(w, h) >= 1920);
  }
});

test("alternatives correct near misses, deduplicate and ignore short or oversized queries", () => {
  assert.deepEqual(alternativeTitles([{ ...base, title: "grievouslady", category: "background" }, base, base], "Grievious Lady"), ["Grievous Lady"]);
  assert.deepEqual(alternativeTitles([{ ...base, titleAliases: ["グリーヴァス"] }], "グリーヴス"), ["Grievous Lady"]);
  for (const query of ["", "[X]", "a".repeat(5000), "disjoint"]) assert.deepEqual(alternativeTitles([base], query), []);
});

test("query history is bounded, recoverable, and optional when storage is blocked", t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  t.after(() => { if (original) Object.defineProperty(globalThis, "sessionStorage", original); else Reflect.deleteProperty(globalThis, "sessionStorage"); });
  let stored: string | null = "{";
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: () => stored, setItem: (_key: string, value: string) => { stored = value; }, removeItem: () => { stored = null; },
  } });
  assert.deepEqual(recentSearches(), []);
  for (const q of ["a", "b", "c", "d", "e", "f", "g", " c ", "", "x".repeat(121)]) rememberSearch(q);
  assert.deepEqual(recentSearches(), ["c", "g", "f", "e", "d", "b"]);
  clearSearches();
  assert.deepEqual(recentSearches(), []);
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, get() { throw new Error("blocked"); } });
  rememberSearch("new");
  assert.deepEqual(recentSearches(), []);
  clearSearches();
});
