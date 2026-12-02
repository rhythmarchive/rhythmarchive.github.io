import assert from "node:assert/strict";
import test from "node:test";
import { renderedListItems, setupListNavigation } from "../src/scripts/list-navigation";

function anchor(id: string, top: number, left: number, hidden = false, displayed = true) {
  const card = { dataset: { resourceId: id }, offsetTop: top, offsetLeft: left };
  return {
    href: `https://example.test/archive/r/${id}/?variant=cover&list=old`,
    closest: (selector: string) => selector === "[hidden]" ? hidden ? {} : null : card,
    getClientRects: () => displayed ? [{}] : [],
    // Hover shifts the visible rectangle; layout order must stay unchanged.
    getBoundingClientRect: () => ({ top: top - 2, left }),
  };
}

test("detail order follows rendered rows even when CSS columns differ from DOM order", () => {
  const anchors = [anchor("A", 0, 0), anchor("D", 200, 0), anchor("B", 0, 200), anchor("E", 200, 200), anchor("C", 0, 400), anchor("F", 200, 400)];
  const grid = { querySelectorAll: () => anchors } as unknown as HTMLElement;
  const items = renderedListItems(grid);
  assert.deepEqual(items.map((item) => item.id), ["A", "B", "C", "D", "E", "F"]);
  assert.equal(items[2]?.href, "/archive/r/C/?variant=cover");
  assert.equal(items[4]?.id, "E");
});

test("snapshot excludes hidden categories and contains only currently rendered items", () => {
  const grid = { querySelectorAll: () => [anchor("other-category", 0, 0, true), anchor("hidden-list", 0, 0, false, false), anchor("shown", 20, 20)] } as unknown as HTMLElement;
  assert.deepEqual(renderedListItems(grid).map((item) => item.id), ["shown"]);
  assert.deepEqual(renderedListItems({ querySelectorAll: () => [] } as unknown as HTMLElement), []);
});

test("rendering a return keeps the history entry's scroll and detail focus for another traversal", (t) => {
  const url = "https://example.test/arcaea/jacket/?chart=FTR&sort=title-desc";
  const position = { url: new URL(url).pathname + new URL(url).search, key: "browse", count: 96, scrollY: 5800, focusId: "target" };
  const location = new URL(url);
  type HistoryState = { index: number; resourceListPosition: { focusId?: string } };
  const history = {
    state: { index: 1, resourceListPosition: position } as HistoryState,
    replaceState(next: HistoryState) { this.state = next; },
  };
  const frames: FrameRequestCallback[] = [];
  const scrolls: number[] = [];
  let focused = 0;
  const grid = {
    addEventListener() {},
    isConnected: true,
    querySelectorAll: () => [{ dataset: { resourceId: "target" }, querySelector: () => ({ focus: () => focused++ }) }],
  } as unknown as HTMLElement;
  const viewport = { scrollY: 0, scrollTo: ({ top }: ScrollToOptions) => scrolls.push(top!) };
  const globals = {
    location, history, document: new EventTarget(),
    window: viewport,
    requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
  };
  for (const [name, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => { if (descriptor) Object.defineProperty(globalThis, name, descriptor); else Reflect.deleteProperty(globalThis, name); });
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }

  const navigation = setupListNavigation(grid, "browse");
  assert.equal(navigation.visibleCount(48), 96);
  navigation.remember(96);
  assert.deepEqual(history.state.resourceListPosition, position, "initial render at the top must not erase the saved position");
  assert.equal(history.state.index, 1, "Astro history fields stay intact");
  navigation.restore();
  frames.shift()!(0);
  assert.deepEqual(scrolls, [5800]);
  assert.equal(focused, 1);

  const again = setupListNavigation(grid, "browse");
  again.restore();
  viewport.scrollY = 6900;
  navigation.remember(144);
  assert.deepEqual(history.state.resourceListPosition, { ...position, count: 144, scrollY: 6900 });
  location.search = "?chart=PST";
  frames.shift()!(0);
  assert.deepEqual(scrolls, [5800], "a pending callback cannot restore a superseded URL");
  assert.equal(focused, 1);
  again.remember(48);
  assert.equal((history.state.resourceListPosition as typeof position).focusId, undefined, "a new filter entry does not inherit detail focus");
});
