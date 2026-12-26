import assert from "node:assert/strict";
import test from "node:test";
import { createLocalLibrary, FAVORITES_LIMIT, LIBRARY_KEY, matchesHistoryFilter, type LibraryEntry } from "../src/lib/local-library";
import { favoriteBackup, planFavoriteMerge, readFavoriteBackup } from "../src/lib/library-backup";
import { filterFavorites, historyCutoff, sameEntries } from "../src/lib/library-view";
import { archiveDate } from "../src/lib/format-date";
import { createDownloadHistory, DOWNLOAD_HISTORY_KEY, DOWNLOAD_HISTORY_LIMIT } from "../src/lib/download-history";
import { offlineFavorites } from "../src/lib/library-offline";

const now = Date.UTC(2026, 11, 20, 20, 0);
const entry = (n: number): LibraryEntry => ({
  id: String(n), title: "Title " + n, game: n % 2 ? "dynamix" : "arcaea",
  category: n % 2 ? "character-portrait" : "jacket", at: now - n,
});
const fixture = (favorites: LibraryEntry[] = []) => {
  let raw = JSON.stringify({ version: 1, history: [entry(3)], favorites });
  const storage = { getItem: () => raw, setItem: (key: string, value: string) => { assert.equal(key, LIBRARY_KEY); raw = value; } };
  return createLocalLibrary(() => storage, () => now);
};

test("download records keep only the last 100 file identities, tolerate blocked storage and clear independently", () => {
  const values = new Map([[LIBRARY_KEY, "unchanged"]]);
  const history = createDownloadHistory(() => ({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: key => { values.delete(key); },
  }));
  for (let round = 0; round < 6; round++) {
    history.record(Array.from({ length: 21 }, (_, i) => ({ ...entry(i + round * 21), url: "https://invalid.example/asset" })), true);
  }
  history.record([{ id: "../invalid", title: "unsafe" }, { id: "url", title: "https://invalid.example/" }, entry(500)], false);
  const entries = history.read()!;
  assert.equal(entries.length, DOWNLOAD_HISTORY_LIMIT);
  assert.deepEqual(entries.slice(0, 2).map(({ id, zip }) => [id, zip]), [["500", false], ["105", true]]);
  assert.doesNotMatch(values.get(DOWNLOAD_HISTORY_KEY)!, /https|unsafe|game|category/u);
  assert.equal(history.clear(), true);
  assert.equal(values.get(LIBRARY_KEY), "unchanged");
  assert.deepEqual(history.read(), []);
  values.set(DOWNLOAD_HISTORY_KEY, "[bad");
  assert.equal(history.read(), null);
  assert.equal(history.clear(), true);
  const blocked = createDownloadHistory(() => { throw new Error("blocked"); });
  assert.doesNotThrow(() => blocked.record([entry(1)], false));
  assert.equal(blocked.clear(), false);
});

test("offline export escapes labels, uses the public base path and omits images, queries and active content", () => {
  const root = "https://example.test/sub/r/";
  const title = '</bdi><img src="x"><script>unsafe()</script>';
  const html = offlineFavorites([{ ...entry(1), title, group: "A&B", variantId: "private-selection" }], root);
  assert.ok(html.includes('href="https://example.test/sub/r/1/"'));
  assert.match(html, /A&amp;B/u);
  assert.match(html, /&lt;script&gt;/u);
  assert.doesNotMatch(html, /private-selection|<(?:script|img|iframe|object|video|form|link)\b/iu);
  for (const root of ["javascript:alert(1)", "https://a:b@example.test/r/", "https://example.test/r/?q=x"]) {
    assert.throws(() => offlineFavorites([entry(1)], root));
  }
  assert.throws(() => offlineFavorites([{ ...entry(1), id: "../other" }], root));
});

test("history cutoff matches the displayed civil day across calendar and UTC boundaries", () => {
  const day = 86_400_000;
  for (let i = 0; i < 800; i++) {
    const time = now - i * day;
    const date = new Date(time + 8 * 3_600_000).toISOString().slice(0, 10);
    const before = historyCutoff(date);
    for (const at of [before - 1, before, time, before + day - 1]) {
      assert.equal(matchesHistoryFilter({ ...entry(1), at }, { before }), archiveDate.format(at) !== archiveDate.format(time));
    }
  }
  for (const value of ["2026-02-29", "2026-02-31", "2026-12-32", "12/12", "", " 2026-12-21"]) {
    assert.equal(matchesHistoryFilter(entry(1), { before: historyCutoff(value), game: "dynamix" }), false);
  }
});

test("favorites retain old entries, group names and chosen artwork without leaking browser history", () => {
  const lib = fixture([entry(1), { ...entry(2), variantId: "art-07" }]);
  assert.equal(lib.setFavoriteGroup("2", "常用曲绘"), "");
  const raw = favoriteBackup(lib.read().data.favorites, now);
  assert.equal(Object.hasOwn(JSON.parse(raw), "history"), false);
  const incoming = readFavoriteBackup(raw, now);
  assert.deepEqual(incoming, [entry(1), { ...entry(2), group: "常用曲绘", variantId: "art-07" }]);
  const target = fixture([{ ...entry(1), group: "原分组" }]);
  const plan = planFavoriteMerge(target.read().data.favorites, [...incoming, ...incoming]);
  assert.equal(plan.duplicates, 3);
  assert.equal(target.addFavorites(plan.additions), "");
  assert.deepEqual(target.read().data.history, [entry(3)]);
  assert.equal(target.read().data.favorites[0]?.group, "原分组");
  assert.equal(target.setFavoriteGroup("2", ""), "");
  assert.deepEqual(target.read().data.favorites[1], { ...entry(2), variantId: "art-07" });
  assert.ok(target.setFavoriteGroup("2", "未分组"));
  assert.ok(target.setFavoriteGroup("deleted", "常用"));
});

test("backup parsing rejects unknown fields, malformed paths, invalid types and unsupported versions atomically", () => {
  const base = JSON.parse(favoriteBackup([entry(1)], now));
  for (const value of ["{bad", "null", "[]", '{"__proto__":{}}', JSON.stringify({ ...base, version: 2 }),
    JSON.stringify({ ...base, history: [] }), JSON.stringify({ ...base, favorites: Array(501).fill(entry(2)) })]) {
    assert.throws(() => readFavoriteBackup(value, now));
  }
  for (const bad of [{ id: "../path" }, { game: "x/y" }, { category: "?" }, { title: "X".repeat(241) },
    { variantId: "../07" }, { group: " " }, { group: "\u202ehi" }, { group: "x".repeat(25) },
    { at: now + 1 }, { at: "today" }, { url: "https://invalid.example" }, { original: {} }]) {
    const raw = JSON.stringify({ ...base, favorites: [entry(1), { ...entry(2), ...bad }] });
    assert.throws(() => readFavoriteBackup(raw, now));
  }
});

test("concurrent favorites and oversized data never silently evict existing records", () => {
  const lib = fixture([entry(1)]);
  const { additions } = planFavoriteMerge(lib.read().data.favorites, [entry(2)]);
  assert.equal(lib.toggleFavorite({ ...entry(2), group: "保留" }), "");
  const previous = lib.read().data;
  assert.ok(lib.addFavorites(additions));
  assert.deepEqual(lib.read().data, previous);
  const huge = Array.from({ length: 470 }, (_, i) => ({ ...entry(i + 10), title: "\u0000".repeat(240) }));
  assert.ok(lib.addFavorites(huge));
  assert.deepEqual(lib.read().data, previous);
});

test("seeded merge fuzzing preserves order, groups, ID uniqueness and limits across overlap ratios", () => {
  for (let seed = 1; seed <= 4; seed++) {
    let state = seed;
    const random = (n: number) => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) % n;
    for (let run = 0; run < 50; run++) {
      const existing = Array.from({ length: random(501) }, (_, i) => ({ ...entry(i), group: String(random(12)) }));
      const incoming = Array.from({ length: random(501) }, () => entry(random(750)));
      const { additions, duplicates, overflow } = planFavoriteMerge(existing, incoming);
      const ids = [...new Set([...existing, ...incoming].map((item) => item.id))];
      assert.deepEqual([...existing, ...additions].map((item) => item.id), ids.slice(0, FAVORITES_LIMIT));
      assert.equal(duplicates, existing.length + incoming.length - ids.length);
      assert.equal(overflow, Math.max(0, ids.length - FAVORITES_LIMIT));
    }
  }
});

test("combined filters, an empty result and disabled criteria preserve the original order", () => {
  const records = [entry(1), { ...entry(2), group: "A" }, { ...entry(3), group: "A" }, entry(4)];
  for (const query of ["", "ＴＩＴＬＥ", "Title 3", "missing"]) for (const game of ["", "dynamix"])
    for (const category of ["", "jacket"]) for (const group of ["", "未分组", "A"]) {
      const expected = records.filter((item) => {
        if (query === "missing" || (query === "Title 3" && item.id !== "3")) return false;
        if (game && item.game !== game) return false;
        if (category && item.category !== category) return false;
        if (group && (item.group ?? "未分组") !== group) return false;
        return true;
      });
      assert.deepEqual(filterFavorites(records, { query, game, category, group }), expected);
    }
  assert.ok(sameEntries(records, structuredClone(records)));
  for (const key of ["group", "variantId", "category", "game", "title", "id"]) {
    const changed = records.map((item) => ({ ...item, [key]: "changed" }));
    assert.equal(sameEntries(records, changed), false);
  }
});
