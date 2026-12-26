import { navigate } from "astro:transitions/client";
import { sortResourcesByViews } from "../lib/resource-views-sort";
import { createSearchCardStore, resultCardView } from "./search-card-store";
import { expandSearchEntry, type SearchEntry, type SearchIndex } from "../lib/search-projection";
import { alternativeTitles, matchesOriginalSize, readSearchIdentity } from "../lib/search-criteria";
import { loadStaticData } from "./static-data";
import { onPageLoad, pageSignal, onPageCleanup } from "./page-lifecycle";
import { compareNaturalText, rankSearchEntries } from "../lib/search";
import { setupListNavigation } from "./list-navigation";
import { sitePath } from "../lib/url";
import { isKnownGame } from "../lib/game-config";
import { updateResourceStatsInDom } from "../lib/stats-client";
import { createCardReconciler, focusAppendedCard } from "./render-resource-card";
import { cardFrameFor } from "../lib/card-frame";
import type { PublicSearchCard, PublicSearchEntry } from "../lib/types";
import type { BatchResource } from "../lib/batch";
import { createBatchTray, downloadSelectedBatchFromManifest, readBatchSelection } from "./batch-tray";
import { setupGalleryDownload } from "./gallery-download";

onPageLoad(() => {
  const root = document.querySelector<HTMLElement>("[data-search-page]");
  if (root) void initializeSearch(root);
});

async function initializeSearch(root: HTMLElement): Promise<void> {
  const signal = pageSignal();
  const page = root.closest<HTMLElement>(".discovery-page");
  if (!page) return;
  const input = page.querySelector<HTMLInputElement>("input[name=q]");
  const results = root.querySelector<HTMLElement>("[data-search-results]");
  const loading = root.querySelector<HTMLElement>("[data-search-loading]");
  const status = root.querySelector<HTMLElement>("[data-search-status]");
  const empty = root.querySelector<HTMLElement>("[data-search-empty]");
  const retry = root.querySelector<HTMLButtonElement>("[data-search-retry]");
  const more = root.querySelector<HTMLButtonElement>("[data-search-more]");
  const game = document.querySelector<HTMLSelectElement>("[data-search-game]");
  const category = document.querySelector<HTMLSelectElement>("[data-search-category]");
  const shape = document.querySelector<HTMLSelectElement>("[data-search-shape]");
  const size = document.querySelector<HTMLSelectElement>("[data-search-size]");
  const alternatives = root.querySelector<HTMLElement>("[data-search-alternatives]");
  const titles = root.querySelector<HTMLElement>("[data-search-titles]");
  const sort = document.querySelector<HTMLSelectElement>("[data-search-sort]");
  const filterNote = document.querySelector<HTMLElement>("[data-search-filter-note]");
  const emptyCopy = root.querySelector<HTMLElement>("[data-search-empty-copy]");
  const clearCategory = root.querySelector<HTMLButtonElement>("[data-search-clear-category]");
  const clearFilters = root.querySelector<HTMLButtonElement>("[data-search-clear-filters]");
  if (!input || !results || !status || !more || !game || !category || !sort || !shape || !size) return;
  const disclosures = [...page.querySelectorAll<HTMLDetailsElement>("[data-discovery-game]")];
  const expandedGames = new Set<string>(Array.isArray(history.state?.discoveryOpenGames) ? history.state.discoveryOpenGames : []);
  for (const disclosure of disclosures) {
    disclosure.open = expandedGames.has(disclosure.dataset.discoveryGame ?? "") || location.hash === "#" + disclosure.id;
    disclosure.addEventListener("toggle", () => {
      const discoveryOpenGames = disclosures.filter((item) => item.open).map((item) => item.dataset.discoveryGame);
      history.replaceState({ ...history.state, discoveryOpenGames }, "", window.location.href);
    }, { signal });
  }
  let focusHref = typeof history.state?.discoveryKeyboardHref === "string" ? history.state.discoveryKeyboardHref : "";
  for (const directory of page.querySelectorAll<HTMLElement>("[data-directory-mode]")) {
    directory.addEventListener("click", (rawEvent) => {
      const event = rawEvent as MouseEvent;
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (link) history.replaceState({ ...history.state, discoveryKeyboardHref: event.detail === 0 ? link.getAttribute("href") : undefined }, "", window.location.href);
    }, { capture: true, signal });
  }
  const scope = page.querySelector<HTMLDetailsElement>("[data-discovery-filters]");
  const scopeTrigger = scope?.querySelector<HTMLElement>("[data-discovery-scope-trigger]");
  const scopeCount = scope?.querySelector<HTMLElement>("[data-discovery-scope-count]");
  const applyScope = scope?.querySelector<HTMLButtonElement>("[data-discovery-apply]");
  const modes = [...page.querySelectorAll<HTMLAnchorElement>("[data-discovery-view]")];
  const directories = [...page.querySelectorAll<HTMLElement>("[data-directory-mode]")];
  const reset = root.querySelector<HTMLAnchorElement>("[data-discovery-reset]");
  const valueForMode = new URLSearchParams(location.search).get("browse");
  const incomingMode = valueForMode === "game" || valueForMode === "type" ? valueForMode : null;
  const defaultDirectory = incomingMode === "type" || (incomingMode !== "game" && history.state?.discoveryMode === "type") ? "type" : "game";
  let initialModeFocus = typeof history.state?.discoveryModeFocus === "string" ? history.state.discoveryModeFocus : "";
  const navigation = setupListNavigation(results, "search");
  // The color dialog is outside the grid. Capture the original result order
  // and scroll position when following a preview, not when grouping colors.
  const colorResults = page.querySelector<HTMLElement>("[data-color-results]");
  const captureColorLink = (event: MouseEvent) => {
    if (event.defaultPrevented || (event.button !== 0 && event.button !== 1)) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-resource-id]") : null;
    if (link && colorResults?.contains(link)) navigation.captureLink(link);
  };
  colorResults?.addEventListener("click", captureColorLink, { signal });
  colorResults?.addEventListener("auxclick", captureColorLink, { signal });
  const reconcile = createCardReconciler(results);
  let initialRun = true;

  const queryFromUrl = new URLSearchParams(window.location.search).get("q");
  if (queryFromUrl !== null) input.value = queryFromUrl;
  const params = new URLSearchParams(window.location.search);
  const filters = { game, category, shape, minEdge: size };
  const selectedFilters = () => Object.values(filters).filter(control => control.value).length;
  for (const [key, control] of Object.entries(filters)) {
    control.value = params.get(key) ?? "";
    if (control.selectedIndex === -1) control.value = "";
  }
  const imageToggle = page.querySelector<HTMLButtonElement>("[data-image-filters-toggle]");
  const imagePanel = page.querySelector<HTMLElement>("#image-criteria");
  const imageCount = imageToggle?.querySelector<HTMLElement>("[data-image-count]");
  let expanded = Boolean(shape.value || size.value);
  const syncImagePanel = (inResults: boolean) => {
    if (!imageToggle || !imagePanel) return;
    imagePanel.hidden = inResults && !expanded;
    imageToggle.setAttribute("aria-expanded", String(!imagePanel.hidden));
    if (imageCount) {
      const count = Number(Boolean(shape.value)) + Number(Boolean(size.value));
      imageCount.hidden = count === 0;
      imageCount.textContent = count ? String(count) : "";
    }
  };
  imageToggle?.addEventListener("click", () => {
    expanded = !expanded;
    syncImagePanel(true);
  }, { signal });
  imagePanel?.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !page.classList.contains("has-search-query") || imagePanel.querySelector("dialog[open]")) return;
    expanded = false;
    syncImagePanel(true);
    imageToggle?.focus();
  }, { signal });
  sort.value = ["views-desc", "title-asc", "title-desc"].includes(params.get("sort") ?? "") ? params.get("sort")! : "relevance";

  let entriesPromise: Promise<SearchEntry[]> | undefined;
  const store = createSearchCardStore(resolveSitePath("data/search-cards-v3/"), signal);
  let runToken = 0;
  let matches: PublicSearchEntry[] = [];
  let visibleCount = 48;
  let timer: number | undefined;
  let composing = false;
  let loadedEntries: SearchEntry[] | undefined;
  let tray: ReturnType<typeof createBatchTray> | undefined;
  let resultDownload: ReturnType<typeof setupGalleryDownload> | undefined;

  function setupBatch(entries: PublicSearchEntry[], cards: Map<string, PublicSearchCard>): void {
    if (tray) return;
    const byId = new Map(entries.map(entry => [entry.resourceId, entry]));
    const base = document.documentElement.dataset.basePath ?? "/";
    // Resolve saved selections from the entire loaded index, even after filters
    // hide them. Only selected/downloaded items need this small preview adapter.
    const getResource = (id: string): BatchResource | undefined => {
      const card = cards.get(id);
      const entry = byId.get(id);
      return card && entry ? {
        resourceId: id, category: entry.category, route: card.route ?? entry.route, displayTitle: card.displayTitle ?? entry.title,
        ...(card.batchNote ? { batchNote: card.batchNote } : {}),
        preview: { small: card.image, medium: card.fallback, large: null }, hasUpscaled: Boolean(card.upscaled),
      } : undefined;
    };
    tray = createBatchTray({
      root: root.parentElement!, grid: results!, getResource,
      selectionScope: "search",
      onDetailLink: navigation.captureLink,
      onDownload: (preference, selectedIds, setStatus, taskSignal) => downloadSelectedBatchFromManifest({
        selectedIds, getResource, ...preference, setStatus, filename: "rhythm-archive-search.zip",
        manifestUrl: [...new Set(selectedIds.flatMap(id => {
          const entry = byId.get(id);
          return entry ? [sitePath(`/data/batch/${entry.game}/${entry.category}.json`, base)] : [];
        }))],
        ...(taskSignal ? { signal: taskSignal } : {}),
      }),
    });
    // The shared result action only reads count, IDs and upscale availability;
    // keep the full matches array and adapt at most 30 resources on download.
    resultDownload = setupGalleryDownload(root.parentElement!, () => matches, tray, () => {
      if (composing) { matches = []; resultDownload?.update(); }
      else if (timer !== undefined) void run();
    });
  }

  const render = (): void => {
    const visible = matches.slice(0, visibleCount).map((entry) => {
      const card = store.cards.get(entry.resourceId)!;
      return { ...card, displayTitle: card.displayTitle ?? entry.title, route: card.route ?? entry.route };
    });
    reconcile(visible.map(resultCardView), { basePath: document.documentElement.dataset.basePath ?? "/" });
    tray?.syncCards();
    resultDownload?.update();
    navigation.remember(visibleCount);
    more.hidden = visible.length >= matches.length;
    if (empty) empty.hidden = matches.length > 0;
    if (!matches.length && input.value.trim()) {
      try { sessionStorage.setItem("ra-empty-search", "1"); } catch {}
    }
    status.textContent = `找到 ${matches.length.toLocaleString("zh-CN")} 项资源`;
    void updateResourceStatsInDom(results);
  };

  const readQueryUrl = (value: string, keepBrowse: boolean): URL => {
    const url = new URL(window.location.href);
    url.searchParams.delete("ai");
    if (!keepBrowse) {
      url.searchParams.delete("browse");
      url.hash = "";
    }
    const query = value.trim();
    if (!keepBrowse && !query && !selectedFilters() && defaultDirectory === "type") url.searchParams.set("browse", "type");
    if (query) url.searchParams.set("q", query); else url.searchParams.delete("q");
    const values = initialRun || !input.form ? params : new FormData(input.form);
    for (const key of ["field", "songGame", "credit"]) {
      const value = values.get(key);
      if (query && typeof value === "string") url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    for (const [key, control] of Object.entries(filters)) {
      if (control.value) url.searchParams.set(key, control.value); else url.searchParams.delete(key);
    }
    if (sort.value === "relevance") url.searchParams.delete("sort"); else url.searchParams.set("sort", sort.value);
    return url;
  };

  const loadSearchIndex = async (): Promise<SearchEntry[]> => {
    if (!entriesPromise) {
      entriesPromise = loadStaticData<SearchIndex>(resolveSitePath("data/search-index-v3.json")).then((index) => index.filter((entry) => isKnownGame(entry.game)).map(expandSearchEntry));
    }
    try {
      return await entriesPromise;
    } catch (error) {
      entriesPromise = undefined;
      throw error;
    }
  };

  onPageCleanup(() => { ++runToken; window.clearTimeout(timer); });

  const syncCategories = (): boolean => {
    const available = new Set((game.selectedOptions[0]?.dataset.categories ?? "").split(","));
    for (const option of category.options) option.disabled = Boolean(game.value && option.value && !available.has(option.value));
    const invalid = Boolean(category.value && category.selectedOptions[0]?.disabled);
    if (filterNote) filterNote.hidden = !invalid;
    return invalid;
  };
  const showEmpty = (invalidCategory: boolean, candidates: SearchEntry[] = []): void => {
    results.replaceChildren();
    status.textContent = "找到 0 项资源";
    if (empty) empty.hidden = false;
    if (clearCategory) clearCategory.hidden = !invalidCategory;
    if (clearFilters) clearFilters.hidden = invalidCategory || !selectedFilters();
    const identity = readSearchIdentity(new URLSearchParams(location.search));
    const choices = identity ? [] : alternativeTitles(candidates, input.value);
    if (alternatives) alternatives.hidden = choices.length === 0;
    titles?.replaceChildren(...choices.map(title => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text-link";
      button.textContent = title;
      button.addEventListener("click", () => {
        input.value = title;
        input.focus();
        input.form?.requestSubmit();
      });
      return button;
    }));
    if (emptyCopy) emptyCopy.textContent = invalidCategory ? "清除分类后可继续搜索。"
      : (shape.value || size.value) && !loadedEntries?.some(entry => entry.dims) ? "当前索引缺少原图尺寸。请清除筛选或刷新页面。"
      : identity?.field === "artist" ? "当前条件下没有这位曲师的作品。取消曲师限定后可按关键词搜索。"
      : selectedFilters() ? "没有符合当前条件的资源。" : input.value.trim()
      ? identity ? "没有找到对应的曲绘。取消精确搜索后可查看更多资源。" : "没有找到匹配的资源。试试其他关键词。"
      : "没有符合筛选条件的资源。";
  };

  const updateView = (url: URL): boolean => {
    const browse = url.searchParams.get("browse");
    const hasCriteria = Boolean(url.searchParams.get("q") || selectedFilters());
    const directory = browse === "game" || browse === "type" ? browse : undefined;
    const viewing = !directory && hasCriteria ? "results" : directory ?? defaultDirectory;
    const showResults = viewing === "results";
    const wasShowingResults = page.classList.contains("has-search-query");
    if (wasShowingResults && !showResults && scope?.contains(document.activeElement)) input.focus();
    page.classList.toggle("has-search-query", showResults);
    if (!wasShowingResults && (shape.value || size.value)) expanded = true;
    syncImagePanel(showResults);
    for (const panel of directories) panel.hidden = panel.dataset.directoryMode !== viewing;
    if (scope && (showResults || wasShowingResults)) scope.open = showResults;
    if (scopeCount) {
      const count = selectedFilters();
      scopeCount.hidden = count === 0;
      scopeCount.textContent = count ? String(count) : "";
    }
    if (applyScope) applyScope.disabled = !hasCriteria;
    if (filterNote && !showResults) filterNote.hidden = true;
    for (const link of modes) {
      const mode = link.dataset.discoveryView!;
      const target = new URL(url);
      target.hash = "";
      target.searchParams.delete("list-return");
      if (mode === "results") target.searchParams.delete("browse");
      else target.searchParams.set("browse", mode);
      link.href = target.href;
      link.hidden = mode === "results" && !hasCriteria;
      if (mode === viewing) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    if (reset) reset.href = url.pathname + "?browse=" + defaultDirectory;
    const pendingFocusHref = focusHref;
    const pendingModeFocus = initialModeFocus;
    if (pendingFocusHref || pendingModeFocus) {
      focusHref = "";
      initialModeFocus = "";
      const visibleDirectory = directories.find((panel) => !panel.hidden);
      const links = visibleDirectory ? [...visibleDirectory.querySelectorAll<HTMLAnchorElement>("a[href]")] : [];
      const target = links.find((link) => link.getAttribute("href") === pendingFocusHref)
        ?? modes.find((link) => link.dataset.discoveryView === pendingModeFocus);
      target?.focus({ preventScroll: true });
    }
    return showResults;
  };

  const run = async (keepBrowse = false): Promise<void> => {
    if (signal.aborted) return;
    window.clearTimeout(timer);
    timer = undefined;
    const token = ++runToken;
    visibleCount = initialRun ? navigation.visibleCount(48) : 48;
    more.hidden = true;
    more.removeAttribute("aria-disabled");
    matches = [];
    resultDownload?.update();
    const rawQuery = input.value;
    const query = rawQuery.trim();
    const invalidCategory = syncCategories();
    if (loading) loading.hidden = true;
    results.removeAttribute("aria-busy");
    const url = readQueryUrl(rawQuery, keepBrowse);
    initialRun = false;
    window.history.replaceState({ ...history.state, discoveryMode: defaultDirectory }, "", url);
    const showResults = updateView(url);
    if (!showResults) {
      results.replaceChildren();
      if (empty) empty.hidden = true;
      status.textContent = "输入关键词或选择游戏、分类";
      if (retry) retry.hidden = true;
      return;
    }

    // Retain previous results while searching; only the first query needs placeholders.
    results.setAttribute("aria-busy", "true");
    if (loading) loading.hidden = results.childElementCount > 0;
    if (empty) empty.hidden = true;
    status.textContent = "正在搜索…";
    if (retry) retry.hidden = true;
    if (invalidCategory) {
      showEmpty(true);
      if (loading) loading.hidden = true;
      results.removeAttribute("aria-busy");
      return;
    }
    try {
      // With data loaded, run through render synchronously so the shared pack
      // action can flush a pending input before snapshotting the whole result set.
      const entries = loadedEntries ?? await loadSearchIndex();
      if (signal.aborted || token !== runToken) return;
      loadedEntries = entries;
      const hasImageFilter = Boolean(shape.value || size.value);
      const scoped = hasImageFilter ? entries.filter(entry => matchesOriginalSize(entry, shape.value, Number(size.value))) : entries;
      let ranked = rankSearchEntries(scoped, query, { game: game.value, category: category.value, hasImageFilter, ...readSearchIdentity(url.searchParams) });
      if (sort.value === "views-desc") {
        ranked = await sortResourcesByViews(ranked, (entry) => entry.resourceId);
        if (signal.aborted || token !== runToken) return;
      } else if (sort.value !== "relevance") ranked.sort((a, b) => {
        const compared = compareNaturalText(a.title, b.title);
        return (sort.value === "title-desc" ? -compared : compared) || a.resourceId.localeCompare(b.resourceId);
      });
      const needed = ranked.slice(0, visibleCount);
      if (!tray) {
        const saved = new Set(readBatchSelection("search"));
        if (saved.size) needed.push(...entries.filter((entry) => saved.has(entry.resourceId)));
      }
      const pending = store.ensure(needed);
      if (pending) await pending;
      if (signal.aborted || token !== runToken) return;
      setupBatch(entries, store.cards);
      matches = ranked;
      if (!matches.length) {
        showEmpty(false, scoped.filter(entry => (!game.value || entry.game === game.value) && (!category.value || entry.category === category.value)));
        return;
      }
      // One frame per result set (not per batch), so "load more" never reshapes rows.
      results.dataset.cardFrame = cardFrameFor(matches);
      render();
      navigation.restore();
    } catch (error) {
      if (signal.aborted || token !== runToken) return;
      if (sort.value !== "views-desc") console.error("Search data failed", error);
      results.replaceChildren();
      if (empty) empty.hidden = true;
      status.textContent = sort.value === "views-desc" ? "浏览量排序暂时不可用，请重试或选择其他排序" : "搜索暂时不可用，请重试";
      if (retry) retry.hidden = false;
    } finally {
      if (!signal.aborted && token === runToken) {
        if (loading) loading.hidden = true;
        results.removeAttribute("aria-busy");
      }
    }
  };

  const schedule = (): void => {
    ++runToken;
    window.clearTimeout(timer);
    if (!composing) timer = window.setTimeout(() => void run(), 150);
  };
  input.addEventListener("compositionstart", () => { composing = true; schedule(); });
  input.addEventListener("compositionend", () => { composing = false; schedule(); });
  input.addEventListener("input", schedule);
  input.closest("form")?.addEventListener("submit", (event) => { event.preventDefault(); if (!composing) void run(); });
  const updateScope = (event: Event): void => {
    if (page.classList.contains("has-search-query")) {
      void run();
      return;
    }

    // A directory scope is a preset. Keep it shareable without loading the search index.
    if (syncCategories() && event.currentTarget === game) {
      category.value = "";
      syncCategories();
    }
    const url = readQueryUrl(input.value, true);
    url.searchParams.set("browse", defaultDirectory);
    history.replaceState({ ...history.state, discoveryMode: defaultDirectory }, "", url);
    updateView(url);
  };
  for (const control of Object.values(filters)) control.addEventListener("change", updateScope, { signal });
  sort.addEventListener("change", () => void run());
  clearCategory?.addEventListener("click", () => {
    category.value = "";
    category.focus();
    void run();
  });
  clearFilters?.addEventListener("click", () => {
    for (const control of Object.values(filters)) control.value = "";
    sort.value = "relevance";
    // Clearing the last criterion closes the filters and returns to the directory.
    (input.value.trim() ? game : input).focus();
    void run();
  });
  more.addEventListener("click", async (event) => {
    if (timer !== undefined || composing || more.hasAttribute("aria-disabled")) return;
    const token = runToken;
    const firstNew = event.detail === 0 ? results.childElementCount : undefined;
    more.setAttribute("aria-disabled", "true");
    status.textContent = "正在加载…";
    try {
      const pending = store.ensure(matches.slice(visibleCount, visibleCount + 48));
      if (pending) await pending;
      if (signal.aborted || token !== runToken) return;
      visibleCount += 48;
      render();
      if (firstNew !== undefined) focusAppendedCard(results, firstNew, more);
    } catch {
      if (!signal.aborted && token === runToken) status.textContent = "加载失败，请再次点击加载更多";
    } finally {
      if (!signal.aborted && token === runToken) more.removeAttribute("aria-disabled");
    }
  });
  retry?.addEventListener("click", () => void run());
  const navigateToView = (view: string, control: HTMLElement, keyboard: boolean): void => {
    const target = readQueryUrl(input.value, true);
    target.hash = "";
    if (view === "results") target.searchParams.delete("browse");
    else target.searchParams.set("browse", view);
    ++runToken;
    window.clearTimeout(timer);
    timer = undefined;
    void navigate(target.href, {
      sourceElement: control,
      state: {
        discoveryMode: defaultDirectory,
        discoveryOpenGames: history.state?.discoveryOpenGames,
        resourceListPosition: history.state?.resourceListPosition,
        ...(keyboard ? { discoveryModeFocus: view } : {}),
      },
    });
  };

  for (const link of modes) {
    link.addEventListener("click", (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const view = link.dataset.discoveryView;
      if (!view || link.hasAttribute("aria-current")) return;
      navigateToView(view, link, event.detail === 0);
    }, { signal });
  }
  applyScope?.addEventListener("click", (event) => navigateToView("results", applyScope, event.detail === 0), { signal });
  scope?.addEventListener("focusout", (event) => {
    if (scope.open && !page.classList.contains("has-search-query") && event.relatedTarget instanceof Node && !scope.contains(event.relatedTarget)) scope.open = false;
  }, { signal });
  document.addEventListener("pointerdown", (event) => {
    if (scope?.open && !page.classList.contains("has-search-query") && event.target instanceof Node && !scope.contains(event.target)) scope.open = false;
  }, { signal });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !scope?.open || page.classList.contains("has-search-query") || !scope.contains(document.activeElement)) return;
    scope.open = false;
    scopeTrigger?.focus();
  }, { signal });
  void run(true);
}

function resolveSitePath(path: string): string {
  const base = document.documentElement.dataset.basePath ?? "/";
  return sitePath(path, base);
}
