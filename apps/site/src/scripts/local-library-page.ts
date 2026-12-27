import { archiveDate as activityDate, archiveTime as activityTime } from "../lib/format-date";
import { loadStaticData } from "./static-data";
import { onPageLoad, pageSignal } from "./page-lifecycle";
import { createLocalLibrary, LIBRARY_KEY, matchesHistoryFilter, type HistoryFilter, type LibraryEntry, type LibraryTab } from "../lib/local-library";
import { historyCutoff, sameEntries, type FavoriteFilters } from "../lib/library-view";
import { setupFavoriteTools } from "./library-favorites";
import { setupDownloadHistory } from "./library-downloads";
import { confirmLibraryChange } from "./library-confirm";
import { galleryCardView } from "../lib/card-view-model";
import type { GalleryCard } from "../lib/gallery-projection";
import { GAME_CONFIG, CATEGORY_LABELS, type GameId, type ResourceTypeId } from "../lib/game-config";
import { sitePath } from "../lib/url";
import { focusAppendedCard, renderResourceCard } from "./render-resource-card";
import { createBatchTray, downloadSelectedBatchFromManifest } from "./batch-tray";
import { setupListNavigation } from "./list-navigation";
import { revealContent, setSurfaceVisible } from "./motion";

onPageLoad(() => {
  const root = document.querySelector<HTMLElement>("[data-library-root]");
  if (root) initialize(root);
});

type LibrarySnapshot = {
  selected: string[];
  filters: FavoriteFilters;
  historyOrder?: [string, number][];
};

function initialize(root: HTMLElement): void {
  const signal = pageSignal();
  const grid = root.querySelector<HTMLElement>("[data-library-grid]")!;
  const loading = root.querySelector<HTMLElement>("[data-library-loading]");
  const count = root.querySelector<HTMLElement>("[data-library-count]")!;
  const warning = root.querySelector<HTMLElement>("[data-library-warning]")!;
  const empty = root.querySelector<HTMLElement>("[data-library-empty]")!;
  const more = root.querySelector<HTMLButtonElement>("[data-library-more]")!;
  const retry = root.querySelector<HTMLButtonElement>("[data-library-retry]")!;
  const clear = root.querySelector<HTMLButtonElement>("[data-clear-history]")!;
  const toolsToggle = root.querySelector<HTMLButtonElement>("[data-history-tools-toggle]")!;
  const tools = root.querySelector<HTMLFormElement>("[data-history-tools]")!;
  const before = root.querySelector<HTMLInputElement>("[data-history-before]")!;
  const game = root.querySelector<HTMLSelectElement>("[data-history-game]")!;
  const match = root.querySelector<HTMLElement>("[data-history-match]")!;
  const deleteHistory = root.querySelector<HTMLButtonElement>("[data-history-delete]")!;
  const panel = root.querySelector<HTMLElement>('[role="tabpanel"]')!;
  const retention = root.querySelector<HTMLElement>("[data-history-retention]")!;
  const viewHistory = root.querySelector<HTMLButtonElement>("[data-library-view-history]")!;
  const emptyGames = root.querySelector<HTMLAnchorElement>("[data-library-empty-games]")!;
  const tabs = [...root.querySelectorAll<HTMLButtonElement>("[data-library-tab]")];
  const categories = new Set<string>(JSON.parse(root.dataset.categories ?? "[]"));
  const library = createLocalLibrary();
  const base = document.documentElement.dataset.basePath ?? "/";
  setupDownloadHistory(root, base);
  let tab: LibraryTab = new URL(location.href).searchParams.get("tab") === "history" ? "history" : "favorites";
  let historyOrder = new Map<string, number>();
  const navigation = setupListNavigation(grid, "local-library", undefined,
    () => grid.querySelectorAll(".library-entry").length,
    (): LibrarySnapshot => ({
      selected: tray.selectedIds(),
      filters: favorites.snapshot(),
      ...(tab === "history" ? { historyOrder: [...historyOrder] } : {}),
    }));
  const snapshot = navigation.returnPosition?.snapshot as LibrarySnapshot | undefined;
  let returningId = navigation.returnPosition?.focusId;
  if (tab === "history") {
    const order = Array.isArray(snapshot) ? snapshot : snapshot?.historyOrder;
    if (Array.isArray(order)) historyOrder = new Map(order);
  }
  let restoreSelection = Array.isArray(snapshot?.selected) ? snapshot.selected : [];
  const favorites = setupFavoriteTools(root, library, snapshot?.filters,
    (message, focusGroup) => { void refresh(message, undefined, undefined, focusGroup); },
    () => { if (!busy && tab === "favorites") { visibleCount = 48; void refresh(); } });
  let visibleCount = Math.min(500, navigation.visibleCount(48));
  let data = library.read().data;
  let reusable: { data: typeof data; count: number } | undefined;
  const cards = new Map<string, GalleryCard>();
  const loaded = new Set<string>();
  const pending = new Map<string, Promise<void>>();
  let runToken = 0;
  let busy = false;
  let writable = true;
  let reloadPending = false;
  const categoryKey = (entry: LibraryEntry) => `${entry.game}/${entry.category}`;
  const tray = createBatchTray({
    root, grid,
    onDetailLink: navigation.captureLink,
    getResource: (id) => cards.get(id),
    onDownload: async (preference, selectedIds, setStatus, taskSignal) => {
      const keys = new Set<string>();
      for (const id of selectedIds) {
        const entry = data[tab].find((item) => item.id === id);
        if (!entry || !categories.has(categoryKey(entry)) || !cards.has(id)) {
          setStatus("所选资源已变化，请重新选择。");
          return;
        }
        keys.add(categoryKey(entry));
      }
      const manifestUrl = [...keys].map((key) => sitePath(`/data/batch/${key}.json`, base));
      await downloadSelectedBatchFromManifest({ selectedIds, manifestUrl, getResource: (id) => cards.get(id), ...preference, filename: "rhythm-archive-collection.zip", setStatus, ...(taskSignal ? { signal: taskSignal } : {}) });
    },
  });

  // Fetch only categories needed by the visible slice. Retain only saved cards,
  // never the category arrays or download manifests, and retry failed requests.
  async function loadCategory(key: string): Promise<void> {
    if (loaded.has(key) || !categories.has(key)) return;
    let request = pending.get(key);
    if (!request) {
      request = (async () => {
        const resources = await loadStaticData<GalleryCard[]>(sitePath(`/data/galleries/${key}.json`, base));
        if (signal.aborted) return;
        if (!Array.isArray(resources)) throw new Error("Invalid gallery data");
        const wanted = new Set([...data.favorites, ...data.history].filter((entry) => categoryKey(entry) === key).map((entry) => entry.id));
        for (const resource of resources) if (wanted.has(resource.resourceId)) cards.set(resource.resourceId, resource);
        loaded.add(key);
      })().finally(() => pending.delete(key));
      pending.set(key, request);
    }
    await request;
  }

  async function refresh(message = "", focusAfterRemove?: { origin: HTMLButtonElement; id?: string }, loadMore?: { offset: number; keyboard: boolean }, focusGroup?: string): Promise<void> {
    if (signal.aborted) return;
    const token = ++runToken;
    const state = library.read();
    // Cached categories only contain cards that were saved at the time.
    // Re-read just the category with a new entry, and only when it is visible.
    const previous = new Set([...data.favorites, ...data.history].map((entry) => categoryKey(entry) + "/" + entry.id));
    data = state.data;
    writable = state.writable;
    for (const entry of [...data.favorites, ...data.history]) {
      if (!previous.has(categoryKey(entry) + "/" + entry.id)) loaded.delete(categoryKey(entry));
    }
    const retained = new Set(data[tab].map((entry) => entry.id));
    const selected = tray.selectedIds();
    if (!busy && selected.some((id) => !retained.has(id))) tray.replaceSelection(selected.filter((id) => retained.has(id)));
    warning.textContent = message || state.warning;
    let entries = favorites.update(data[tab], tab);
    if (tab === "history") {
      const byId = new Map(entries.map((entry) => [entry.id, entry]));
      const previous: LibraryEntry[] = [];
      for (const [id, at] of historyOrder) {
        const entry = byId.get(id);
        if (!entry || !Number.isSafeInteger(at) || at < 1 || at > Date.now() || activityDate.format(entry.at) !== activityDate.format(at)) continue;
        // Only the detail we just came back from keeps its old position on revisit.
        if (entry.at !== at && id !== returningId) continue;
        previous.push(entry);
        byId.delete(id);
      }
      returningId = undefined;
      // New visits lead their Beijing day, even when the first page is full.
      const days = new Map<string, LibraryEntry[]>();
      for (const entry of entries) days.set(activityDate.format(entry.at), []);
      for (const entry of [...byId.values(), ...previous]) days.get(activityDate.format(entry.at))!.push(entry);
      entries = [...days.values()].flat();
      historyOrder = new Map(entries.map(({ id, at }) => [id, at]));
    }
    for (const button of tabs) {
      const active = button.dataset.libraryTab === tab;
      const key = button.dataset.libraryTab as LibraryTab;
      button.querySelector<HTMLElement>("[data-library-tab-count]")!.textContent = state.writable ? String(data[key].length) : "—";
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    }
    panel.setAttribute("aria-labelledby", `${tab}-tab`);
    const active = document.activeElement;
    if (tab === "history" && !entries.length && (active === clear || active === toolsToggle || tools.contains(active))) {
      tabs.find((button) => button.dataset.libraryTab === tab)?.focus();
    }
    retention.hidden = tab !== "history";
    panel.dataset.libraryView = tab;
    clear.hidden = tab !== "history" || !entries.length;
    toolsToggle.hidden = clear.hidden;
    if (clear.hidden) toggleHistoryTools(false, false);
    const selectedGame = game.value;
    const games = new Set(data.history.map((entry) => entry.game));
    if (selectedGame) games.add(selectedGame);
    game.replaceChildren(new Option("全部游戏", ""), ...[...games].map((id) => new Option(GAME_CONFIG[id as GameId]?.displayName ?? id, id)));
    game.value = selectedGame;
    empty.hidden = entries.length > 0;
    const filtered = data[tab].length !== entries.length;
    const hasRecent = tab === "favorites" && data.history.length > 0;
    viewHistory.hidden = filtered || !hasRecent;
    emptyGames.hidden = filtered || hasRecent;
    root.querySelector<HTMLElement>("[data-library-empty-copy]")!.textContent = filtered
      ? "没有符合条件的收藏，请调整或清除筛选。"
      : tab === "favorites"
      ? hasRecent ? "暂无收藏。可以从最近浏览中打开资源详情并收藏。" : "暂无收藏。在资源详情页点击“收藏”即可添加。"
      : "暂无最近浏览。打开资源详情后会自动记录。";
    retry.hidden = true;
    count.textContent = entries.length ? "加载中…" : "0 项资源";
    const visible = entries.slice(0, visibleCount);
    if (loading) loading.hidden = !visible.length || grid.childElementCount > 0;
    grid.setAttribute("aria-busy", "true");
    const restoring = data[tab].filter((entry) => restoreSelection.includes(entry.id));
    const keys = [...new Set([...visible, ...restoring].map(categoryKey))];
    const failed = new Set<string>();
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(3, keys.length) }, async () => {
      while (!signal.aborted && next < keys.length && token === runToken) {
        const key = keys[next++]!;
        try { await loadCategory(key); } catch { failed.add(key); }
      }
    }));
    if (signal.aborted || token !== runToken) return;
    if (loading) loading.hidden = true;
    grid.removeAttribute("aria-busy");
    const restoreRemoveFocus = focusAfterRemove && document.activeElement === focusAfterRemove.origin;
    if (restoreSelection.length) {
      tray.replaceSelection(restoreSelection.filter((id) => retained.has(id) && cards.has(id)));
      restoreSelection = [];
    }
    const restoreGroupFocus = focusGroup && document.activeElement instanceof HTMLElement &&
      document.activeElement.dataset.librarySetGroup === focusGroup;
    // Reuse only a complete, unfiltered favorites prefix from the same saved
    // library. A storage event may still be queued when "more" is clicked.
    const filters = favorites.snapshot();
    const complete = tab === "favorites" && !failed.size && !state.warning && !restoring.length
      && !filters.query && !filters.game && !filters.category && !filters.group
      && visible.every((entry) => cards.has(entry.id));
    if (loadMore && complete && reusable && reusable.count === loadMore.offset
      && grid.childElementCount === loadMore.offset && visible.length > loadMore.offset
      && sameEntries(reusable.data.favorites, data.favorites) && sameEntries(reusable.data.history, data.history)) {
      grid.append(...visible.slice(loadMore.offset).map((entry, index) => renderEntry(entry, loadMore.offset + index, false)));
    } else {
      renderEntries(visible, failed);
    }
    reusable = complete ? { data, count: visible.length } : undefined;
    if (restoreGroupFocus) {
      const groupButton = [...grid.querySelectorAll<HTMLButtonElement>("[data-library-set-group]")].find((button) => button.dataset.librarySetGroup === focusGroup);
      (groupButton ?? root.querySelector<HTMLElement>("[data-library-query]"))?.focus({ preventScroll: true });
    }
    if (restoreRemoveFocus) {
      const next = [...grid.querySelectorAll<HTMLButtonElement>("[data-library-remove]")]
        .find((button) => button.dataset.libraryRemove === focusAfterRemove.id);
      (next ?? tabs.find((button) => button.dataset.libraryTab === tab))?.focus();
    }
    navigation.remember(visibleCount);
    revealContent(grid);
    count.textContent = filtered ? `匹配 ${entries.length} / ${data[tab].length} 项` : `${entries.length} 项资源`;
    retry.hidden = failed.size === 0;
    if (failed.size) warning.textContent = [warning.textContent, "部分资源加载失败，请重试。"].filter(Boolean).join(" ");
    more.hidden = visible.length >= entries.length;
    tray.syncCards();
    setControls();
    navigation.restore();
    if (loadMore?.keyboard) focusAppendedCard(grid, loadMore.offset, more, ".library-entry");
  }

  function renderEntries(entries: LibraryEntry[], failed: ReadonlySet<string>): void {
    const fragment = document.createDocumentFragment();
    const render = (entry: LibraryEntry, index: number) => renderEntry(entry, index, failed.has(categoryKey(entry)));
    grid.classList.toggle("gallery-grid", tab === "favorites");
    if (tab === "favorites") {
      grid.dataset.cardFrame = "square";
      fragment.append(...entries.map(render));
    } else {
      delete grid.dataset.cardFrame;
      let previousDate = "";
      let dayGrid: HTMLElement;
      entries.forEach((entry, index) => {
        const date = activityDate.format(entry.at);
        if (date !== previousDate) {
          previousDate = date;
          const section = document.createElement("section");
          section.className = "library-day";
          const heading = document.createElement("h2");
          heading.textContent = date;
          dayGrid = document.createElement("div");
          dayGrid.className = "resource-grid library-day-grid";
          dayGrid.dataset.cardFrame = "square";
          section.append(heading, dayGrid);
          fragment.append(section);
        }
        dayGrid.append(render(entry, index));
      });
    }
    grid.replaceChildren(fragment);
  }

  function renderEntry(entry: LibraryEntry, index: number, failed: boolean): HTMLElement {
    const row = document.createElement("div");
    row.className = "library-entry";
    const resource = cards.get(entry.id);
    if (resource) {
      const view = galleryCardView(resource);
      delete view.subtitle;
      if (entry.variantId) view.route += "?variant=" + encodeURIComponent(entry.variantId);
      view.context = `${GAME_CONFIG[entry.game as GameId]?.displayName ?? entry.game} · ${CATEGORY_LABELS[entry.category as ResourceTypeId] ?? entry.category}`;
      row.append(renderResourceCard(view, {
        basePath: base, index, isSelected: tray.isSelected(entry.id), showViews: false,
        ...(tab === "history" ? { sizes: "(min-width: 1060px) 96px, (min-width: 900px) 80px, (min-width: 760px) 64px, 52px" } : {}),
      }));
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "library-unavailable";
      const title = document.createElement("h3");
      title.textContent = entry.title || "资源";
      const note = document.createElement("p");
      note.textContent = failed ? "加载失败，请重试" : "资源暂不可用，仍保留此记录。";
      placeholder.append(title, note);
      row.append(placeholder);
    }
    const footer = document.createElement("div");
    footer.className = "library-entry-footer";
    const time = document.createElement("time");
    time.dateTime = new Date(entry.at).toISOString();
    if (tab === "history") {
      time.className = "library-entry-time";
      time.textContent = activityTime.format(entry.at);
    } else {
      time.textContent = activityDate.format(entry.at);
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "text-link";
      edit.dataset.librarySetGroup = entry.id;
      edit.textContent = entry.group || "设置分组";
      edit.dataset.uiKey = entry.group ? "-" : "library.setGroup";
      edit.setAttribute("aria-label", `设置分组 ${entry.title}${entry.group ? "，当前为" + entry.group : ""}`);
      edit.setAttribute("aria-haspopup", "dialog");
      footer.append(edit);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "text-link";
    remove.dataset.libraryRemove = entry.id;
    remove.textContent = tab === "favorites" ? "取消收藏" : "删除记录";
    remove.setAttribute("aria-label", `${remove.textContent} ${entry.title}`);
    footer.append(time, remove);
    row.append(footer);
    return row;
  }
  function setControls(): void {
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-library-tab], [data-library-remove], [data-clear-history], [data-history-tools-toggle], [data-library-more], [data-library-retry], [data-select-resource]")) button.disabled = busy;
    favorites.setBusy(busy, writable);
    before.disabled = game.disabled = busy || !writable;
    updateHistoryMatch();
    if (!writable) {
      clear.disabled = toolsToggle.disabled = true;
      for (const button of root.querySelectorAll<HTMLButtonElement>("[data-library-remove]")) button.disabled = true;
    }
  }
  function historyFilter(): HistoryFilter {
    const cutoff = before.value ? historyCutoff(before.value) : undefined;
    return { ...(game.value ? { game: game.value } : {}), ...(cutoff === undefined ? {} : { before: cutoff }) };
  }
  function updateHistoryMatch(): LibraryEntry[] {
    const filter = historyFilter();
    const matches = data.history.filter((entry) => matchesHistoryFilter(entry, filter));
    const total = matches.length;
    match.textContent = !filter.game && filter.before === undefined ? "请选择日期或游戏。" : `匹配 ${total} 条浏览记录`;
    deleteHistory.textContent = total ? `删除 ${total} 条记录` : "删除记录";
    deleteHistory.disabled = busy || !writable || !total || !before.validity.valid;
    return matches;
  }
  function confirmHistoryDeletion(entries: LibraryEntry[], gameName?: string, date?: string): void {
    if (!entries.length) return;
    confirmLibraryChange(root, {
      title: "删除浏览记录",
      scope: `${gameName || "全部游戏"} · ${date ? date + " 之前（不含当天）" : "全部日期"}`,
      note: "删除后无法恢复。收藏夹不受影响。",
      action: `删除 ${entries.length} 条记录`,
    }, () => {
      const message = library.removeHistory(entries);
      if (!message) toggleHistoryTools(false);
      void refresh(message);
    });
  }
  function toggleHistoryTools(visible: boolean, focus = true): void {
    toolsToggle.setAttribute("aria-expanded", String(visible));
    void setSurfaceVisible(tools, visible, "fade");
    if (focus) (visible ? before : toolsToggle).focus();
  }
  function switchTab(next: LibraryTab): void {
    if (busy || next === tab) return;
    tab = next;
    historyOrder.clear();
    restoreSelection = [];
    tray.clearSelection();
    visibleCount = 48;
    const url = new URL(location.href);
    url.searchParams.set("tab", tab);
    history.replaceState({ ...history.state }, "", url);
    grid.replaceChildren();
    void refresh();
  }
  tabs.forEach((button, index) => {
    button.addEventListener("click", () => switchTab(button.dataset.libraryTab as LibraryTab));
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key) || busy) return;
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
      tabs[next]!.click(); tabs[next]!.focus();
    });
  });
  grid.addEventListener("click", (event) => {
    const edit = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-library-set-group]") : null;
    if (edit && !busy && writable) { favorites.editGroup(edit.dataset.librarySetGroup!); return; }
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-library-remove]") : null;
    if (!button || busy) return;
    const id = button.dataset.libraryRemove!;
    if (tray.isSelected(id)) { warning.textContent = "请先取消选择，再移除此资源。"; return; }
    const controls = [...grid.querySelectorAll<HTMLButtonElement>("[data-library-remove]")];
    const index = controls.indexOf(button);
    const nextId = (controls[index + 1] ?? controls[index - 1])?.dataset.libraryRemove;
    const message = library.remove(tab, id);
    const focusId = message ? id : nextId;
    void refresh(message, { origin: button, ...(focusId ? { id: focusId } : {}) });
  });
  clear.addEventListener("click", () => {
    if (busy) return;
    if (tray.selectedIds().length) { warning.textContent = "请先清空选择，再清空历史。"; return; }
    confirmHistoryDeletion(data.history);
  });
  toolsToggle.addEventListener("click", () => {
    if (busy) return;
    updateHistoryMatch();
    toggleHistoryTools(toolsToggle.getAttribute("aria-expanded") !== "true");
  });
  root.querySelector("[data-history-tools-close]")!.addEventListener("click", () => toggleHistoryTools(false));
  tools.addEventListener("input", updateHistoryMatch);
  tools.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy || !writable || tab !== "history") return;
    if (tray.selectedIds().length) { warning.textContent = "请先清空选择，再批量删除记录。"; return; }
    const matches = updateHistoryMatch();
    if (deleteHistory.disabled) return;
    confirmHistoryDeletion(matches, game.value ? GAME_CONFIG[game.value as GameId]?.displayName ?? game.value : undefined, before.value);
  });
  viewHistory.addEventListener("click", () => {
    switchTab("history");
    tabs.find((button) => button.dataset.libraryTab === "history")?.focus();
  });
  more.addEventListener("click", (event) => {
    if (busy || grid.getAttribute("aria-busy") === "true") return;
    const offset = grid.querySelectorAll(".library-entry").length;
    visibleCount += 48;
    void refresh("", undefined, { offset, keyboard: event.detail === 0 });
  });
  retry.addEventListener("click", () => { if (!busy) void refresh(); });
  const reload = () => {
    if (busy) { reloadPending = true; return; }
    reloadPending = false;
    const state = library.read();
    if (!state.warning && state.writable === writable && data[tab].length && sameEntries(data[tab], state.data[tab])) {
      const other = tab === "history" ? "favorites" : "history";
      const counter = root.querySelector<HTMLElement>(`[data-library-tab="${other}"] [data-library-tab-count]`);
      if (counter) counter.textContent = String(state.data[other].length);
      return;
    }
    void refresh();
  };
  window.addEventListener("storage", (event) => { if (event.key === LIBRARY_KEY || event.key === null) reload(); }, { signal });
  window.addEventListener("pageshow", (event) => { if (event.persisted) reload(); }, { signal });
  // Apply pending cross-tab changes only after the tray can accept a revised
  // selection. A history-only change must still re-enable the controls.
  root.addEventListener("batch:busy-change", () => {
    busy = tray.isBusy();
    setControls();
    if (!busy && reloadPending) reload();
  });
  void refresh();
}
