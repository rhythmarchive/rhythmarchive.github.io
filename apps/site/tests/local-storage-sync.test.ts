import assert from "node:assert/strict";
import test from "node:test";
import { createFollowedGames } from "../src/lib/followed-games";
import { createDownloadHistory, DOWNLOAD_HISTORY_KEY } from "../src/lib/download-history";
import { setupDownloadHistory } from "../src/scripts/library-downloads";

const games = ["A", "B", "C", "D"];

test("consecutive failed saves keep local additions and removals until a successful retry", () => {
  let saved = ["C"], full = true;
  const page = createFollowedGames(games, () => ({
    getItem: () => JSON.stringify(saved),
    setItem(_, value) {
      if (full) throw new DOMException("quota", "QuotaExceededError");
      saved = JSON.parse(value);
    },
  }));
  page.edit("A", true);
  page.edit("C", false);
  assert.equal(page.save(), false);
  page.edit("B", true);
  assert.equal(page.save(), false);
  assert.deepEqual(games.filter(page.follows), ["A", "B"]);
  page.edit("A", false);
  page.discard();
  assert.deepEqual(games.filter(page.checked), ["A", "B"]);
  saved.push("D");
  full = false;
  assert.ok(page.save());
  assert.deepEqual(saved, ["A", "B", "D"]);
  saved = [];
  page.sync();
  assert.deepEqual(games.filter(page.follows), []);
});

test("a matching cross-tab update does not cancel an edit, but undoing it releases the checkbox", () => {
  let saved = ["C"];
  const page = createFollowedGames(games, () => ({
    getItem: () => JSON.stringify(saved),
    setItem: (_, value) => { saved = JSON.parse(value); },
  }));
  page.edit("A", true);
  page.edit("B", true);
  page.edit("B", false);
  page.edit("C", false);
  saved = ["A"];
  page.sync();
  saved = ["B", "C"];
  page.sync();
  assert.deepEqual(games.filter(page.checked), ["A", "B"]);
  assert.deepEqual(games.filter(page.follows), ["B", "C"]);
  saved.push("D"); // Save may run before the storage event arrives.
  assert.ok(page.save());
  assert.deepEqual(saved, ["A", "B", "D"]);
});

test("an open history dialog follows delayed ZIP completion and cross-tab clearing", async t => {
  const root = new EventTarget(), open = new EventTarget(), otherTabs = new EventTarget();
  const items: unknown[] = [];
  const list = { replaceChildren: () => { items.length = 0; }, append: (item: unknown) => items.push(item) };
  const dialog = {
    open: false, showModal() { this.open = true; },
    querySelector: (selector: string) => selector === "ol" ? list : new EventTarget(),
  };
  const shell = Object.assign(root, {
    querySelector: (selector: string) => selector === "[data-download-history]" ? dialog : open,
  });
  const storage = new Map<string, string>();
  const globals = {
    window: otherTabs, document: { createElement: () => ({ append() {} }) },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  setupDownloadHistory(shell as unknown as HTMLElement, "/");
  const history = createDownloadHistory();
  root.dispatchEvent(new Event("batch:busy-change"));
  const finished = Promise.resolve().then(() => {
    history.record([{ id: "A", title: "One" }], true);
    root.dispatchEvent(new Event("batch:busy-change"));
  });
  open.dispatchEvent(new Event("click"));
  assert.equal(items.length, 0);
  await finished;
  assert.equal(items.length, 1);
  assert.equal(dialog.open, true);
  history.clear();
  otherTabs.dispatchEvent(Object.assign(new Event("storage"), { key: DOWNLOAD_HISTORY_KEY }));
  assert.equal(items.length, 0);
});
