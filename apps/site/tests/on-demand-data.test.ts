import assert from "node:assert/strict";
import test from "node:test";
import { rankSearchEntries } from "../src/lib/search";
import { compactSearchEntry, expandSearchEntry } from "../src/lib/search-projection";
import { storyDetailFile } from "../src/lib/story-detail";
import type { PublicSearchCard, PublicSearchEntry } from "../src/lib/types";
import { createSearchCardStore } from "../src/scripts/search-card-store";
import { beginGalleryLoad } from "../src/scripts/gallery-load-error";

const entry: PublicSearchEntry = {
  resourceId: "a", route: "/r/a/", title: "Title", game: "arcaea", category: "jacket", categoryLabel: "曲绘",
  artist: "Artist", titleAliases: ["名称"], artistAliases: ["别名"], song: { key: "a", title: "Title", artist: "Artist" },
  keywords: ["Title", "Artist", "名称", "别名", "10.1", "700", "曲包"],
};
const card: PublicSearchCard = {
  resourceId: "a", game: "arcaea", resourceType: "jacket", categoryLabel: "曲绘",
  image: null, fallback: { url: "/thumb.webp", width: 320, height: 220 }, upscaled: true,
};

test("compact index preserves alias, numeric, composer and distinct route semantics", () => {
  const original = [entry, {
    ...entry, resourceId: "b", route: "/elsewhere/", song: { key: "a", title: "Other", artist: "Composer" },
  }];
  const compact = original.map((item) => expandSearchEntry(compactSearchEntry(item, card)));
  assert.equal(compact[0]?.route, "/r/a/");
  assert.equal(compact[1]?.route, "/elsewhere/");
  assert.equal(compact[0]?.width, 320);
  assert.equal(compact[0]?.height, 220);
  assert.equal(compact[0]?.upscaled, true);
  for (const query of ["Title", "名称", "Artist", "别名", "Composer", "10.1", "700", "曲包"]) {
    for (const scope of [{}, { field: "artist" as const }]) {
      const ids = (items: PublicSearchEntry[]) => rankSearchEntries(items, query, scope).map((item) => item.resourceId);
      assert.deepEqual(ids(compact), ids(original));
    }
  }
});

test("card shards deduplicate pending reads, retry failures and never return a partial page", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    return calls.length === 1 ? new Response(null, { status: 503 }) : Response.json([card]);
  });
  const store = createSearchCardStore("/base/", new AbortController().signal);
  assert.equal(store.ensure([]), undefined);
  await assert.rejects(store.ensure([entry])!, /503/);
  await Promise.all([store.ensure([entry, entry]), store.ensure([entry])]);
  assert.deepEqual(calls, ["/base/arcaea/jacket.json", "/base/arcaea/jacket.json"]);
  assert.equal(store.ensure([entry]), undefined);
  assert.deepEqual(store.cards.get("a"), card);
  await assert.rejects(store.ensure([{ ...entry, resourceId: "b", game: "phigros" }])!, /Incomplete/);
  assert.equal(calls.at(-1), "/base/phigros/jacket.json");
});

test("gallery startup leaves default links live but guards filters and restored lists", (t) => {
  for (const name of ["location", "history"]) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => { if (original) Object.defineProperty(globalThis, name, original); else Reflect.deleteProperty(globalThis, name); });
  }
  for (const [search, position] of [["", false], ["?q=abc", false], ["", true]] as const) {
    Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
    Object.defineProperty(globalThis, "history", { configurable: true, value: { state: { resourceListPosition: position } } });
    const control = { inert: false };
    const root = { inert: false, hasAttribute: () => false, setAttribute() {}, querySelectorAll: () => [control] };
    const grid = { querySelectorAll: () => [] };
    const enable = beginGalleryLoad(root as unknown as HTMLElement, grid as unknown as HTMLElement);
    assert.equal(root.inert, Boolean(search || position));
    assert.equal(control.inert, true);
    enable();
    assert.equal(control.inert, false);
  }
});

test("story filenames safely preserve punctuation in node keys", () => {
  assert.match(storyDetailFile("12-?"), /^entry-[0-9a-f]+\.json$/);
  assert.notEqual(storyDetailFile("12-?"), storyDetailFile("12-3"));
});
