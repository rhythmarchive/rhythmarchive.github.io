import { sortResourcesByViews } from "../lib/resource-views-sort";
import { loadStaticData } from "./static-data";
import { onPageLoad, pageSignal } from "./page-lifecycle";
import { createBatchTray, downloadSelectedBatchFromManifest } from "./batch-tray";
import { setupListNavigation } from "./list-navigation";
import { setupGalleryFilters } from "./gallery-filters";
import { galleryInputUpdates } from "./gallery-input";
import { observeImages } from "./viewport-images";
import { setupGalleryDownload } from "./gallery-download";
import { setupSearchableFilters } from "./searchable-filters";
import { MAX_BATCH_FILES } from "../lib/batch";
import { showGalleryLoadError } from "./gallery-load-error";
import { createCardReconciler } from "./render-resource-card";
import { browseCardView } from "../lib/card-view-model";
import type { BatchResource } from "../lib/batch";
import { SIDEBAR_IMAGE_SIZES } from "../lib/card-preview";
import {
  BROWSE_PAGE_SIZE,
  browseDifficultyHistogram,
  type BrowseFacetOptions,
  type BrowseGame,
  type BrowseGalleryData,
  type BrowseGalleryItem,
  type BrowseUrlState,
  type PhigrosFacetOptions,
  defaultBrowseUrlState,
  displayBrowseItem,
  filterBrowseItems,
  formatBrowsePackLabel,
  groupBrowseFacetOptions,
  getBrowseFacetOptions,
  parseBrowseUrlState,
  serializeBrowseUrlState,
} from "../lib/browse-gallery";
import { displayFilterDifficultyLabel } from "../lib/game-config";
import { formatArcaeaAddedVersion } from "../lib/public-display";
import { updateResourceStatsInDom } from "../lib/stats-client";
import { chipKey, reconcileList, setSurfaceVisible } from "./motion";
import { adaptHistogramRange, enhanceRangeHistograms, resetHistogramRange } from "./range-histogram";

type BrowseDifficultyRange = {
  root: HTMLElement;
  min: number;
  max: number;
  step: number;
  minInput: HTMLInputElement;
  maxInput: HTMLInputElement;
  minSlider: HTMLInputElement;
  maxSlider: HTMLInputElement;
};

onPageLoad(() => {
  const root = document.querySelector<HTMLElement>("[data-browse-gallery-root]");
  if (root) void initializeBrowseGallery(root);
});

async function initializeBrowseGallery(root: HTMLElement): Promise<void> {
  const signal = pageSignal();
  root.inert = true;
  root.setAttribute("aria-busy", "true");
  const grid = root.querySelector<HTMLElement>("[data-gallery-grid]");
  const loadMore = root.querySelector<HTMLButtonElement>("[data-load-more]");
  const count = root.querySelector<HTMLElement>("[data-gallery-count]");
  const empty = root.querySelector<HTMLElement>("[data-browse-empty]");
  const search = root.querySelector<HTMLInputElement>("[data-browse-search]");
  const sort = root.querySelector<HTMLSelectElement>("[data-browse-sort]");
  const reset = root.querySelector<HTMLButtonElement>("[data-gallery-reset]");
  const emptyReset = root.querySelector<HTMLButtonElement>("[data-browse-empty-reset]");
  const activeChips = root.querySelector<HTMLElement>("[data-browse-active-chips]");
  const difficultyRange = createBrowseDifficultyRange(root);
  if (!grid || !loadMore || !count || !search || !sort) return;

  const consoleLayout = root.classList.contains("browse-console");
  const clear = consoleLayout ? root.querySelector<HTMLButtonElement>("[data-filter-clear]") : null;
  const draftClear = consoleLayout ? root.querySelector<HTMLButtonElement>("[data-filter-draft-clear]") : null;
  const chartSelect = root.querySelector<HTMLSelectElement>('[data-browse-filter-select="chart"]');
  const chartSegments = root.querySelector<HTMLFieldSetElement>("[data-browse-difficulty]");
  const chartRadios = chartSegments?.querySelectorAll<HTMLInputElement>('input[type="radio"]');
  const facetSelects = consoleLayout ? [...root.querySelectorAll<HTMLSelectElement>("[data-browse-filter-select]")] : [];
  if (consoleLayout) {
    const active = root.querySelector("[data-browse-active]");
    if (active) root.querySelector(".gallery-results-bar")?.after(active);
  }

  const game: BrowseGame = root.dataset.game === "infalsus" ? "infalsus" : root.dataset.game === "rizline" ? "rizline" : root.dataset.game === "phigros" ? "phigros" : "arcaea";
  let items: BrowseGalleryItem[] = [];
  let state: BrowseUrlState = defaultBrowseUrlState(game);
  let histogramChart: string | undefined;
  const navigation = setupListNavigation(grid, root.dataset.galleryUrl ?? "browse");
  let visibleCount = navigation.visibleCount(BROWSE_PAGE_SIZE);
  const batchResources = new Map<string, BatchResource>();
  let batchTray: ReturnType<typeof createBatchTray> | undefined;
  let renderToken = 0;
  let matchingResults: BrowseGalleryItem[] = [];
  let resultDownload: ReturnType<typeof setupGalleryDownload> | undefined;
  const reconcile = createCardReconciler(grid);
  const searchable = setupSearchableFilters(root, { compact: consoleLayout });
  const filters = setupGalleryFilters(root, {
    apply: () => commitState("push"), reset: resetState,
    count: () => { syncDifficultyHistogram(); return filterBrowseItems(items, currentStateFromControls()).length; },
    restore: () => applyStateToControls(state),
    beforeOpen: () => updates.flush(),
  });
  const updates = galleryInputUpdates(() => commitState("replace"));

  try {
    const data = await loadStaticData<BrowseGalleryData>(root.dataset.galleryUrl ?? "");
    if (signal.aborted) return;
    if (data.schemaVersion !== 1 || data.game !== game || data.category !== "jacket" || !Array.isArray(data.items)) throw new Error("browse gallery data has an invalid shape");
    items = data.items;
    for (const item of items) {
      batchResources.set(item.resourceId, item);
      for (const artwork of item.artworks) {
        batchResources.set(artwork.resourceId, { ...artwork, displayTitle: item.displayTitle });
      }
    }
    batchTray = createBatchTray({
      root,
      grid,
      onDetailLink: navigation.captureLink,
      selectionScope: location.pathname,
      getResource: (resourceId) => batchResources.get(resourceId),
      onDownload: (preference, selectedIds, setStatus, taskSignal) => downloadSelectedBatchFromManifest({
        manifestUrl: root.dataset.batchUrl ?? "",
        selectedIds,
        getResource: (resourceId) => batchResources.get(resourceId),
        ...preference,
        filename: "rhythm-archive-" + game + ".zip",
        setStatus,
        ...(taskSignal ? { signal: taskSignal } : {}),
      }),
    });
    resultDownload = setupGalleryDownload(root, () => matchingResults.length > MAX_BATCH_FILES ? matchingResults : matchingResults.map((item) => displayBrowseItem(item, state.chart, state.difficulty, state.game === "arcaea" ? state.level : [])), batchTray, () => updates.flush());
    populateFacetOptions(data, root);
    if (chartSegments && chartSelect?.parentElement) {
      chartSelect.parentElement.hidden = true;
      chartSegments.hidden = false;
      chartSegments.addEventListener("change", (event) => {
        const radio = event.target;
        if (!(radio instanceof HTMLInputElement) || !radio.checked) return;
        chartSelect.value = radio.value;
        commitState("push");
      });
    }
    state = readState(game, items);
    applyStateToControls(state);
    await render();
    if (signal.aborted) return;
    navigation.restore();
  } catch (error) {
    if (signal.aborted) return;
    console.error("Browse gallery data failed", error);
    root.inert = false;
    root.removeAttribute("aria-busy");
    showGalleryLoadError(root, count);
    return;
  }

  updates.text(search);
  sort.addEventListener("change", () => commitState("push"));
  if (difficultyRange) {
    difficultyRange.minInput.addEventListener("change", () => { syncBrowseDifficultyRange(difficultyRange); commitState("replace"); });
    difficultyRange.maxInput.addEventListener("change", () => { syncBrowseDifficultyRange(difficultyRange); commitState("replace"); });
    difficultyRange.minSlider.addEventListener("input", () => { syncBrowseDifficultyRange(difficultyRange, Number(difficultyRange.minSlider.value), Number(difficultyRange.maxSlider.value)); updates.range(); });
    difficultyRange.maxSlider.addEventListener("input", () => { syncBrowseDifficultyRange(difficultyRange, Number(difficultyRange.minSlider.value), Number(difficultyRange.maxSlider.value)); updates.range(); });
    enhanceRangeHistograms(root);
  }
  root.querySelectorAll<HTMLInputElement>("[data-browse-filter-check]").forEach((input) => input.addEventListener("change", () => commitState("push")));
  root.querySelectorAll<HTMLSelectElement>("[data-browse-filter-select]").forEach((select) => select.addEventListener("change", () => commitState("push")));
  root.querySelectorAll<HTMLButtonElement>("[data-browse-filter-toggle]").forEach((button) => button.addEventListener("click", () => {
    button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") !== "true"));
    commitState("push");
  }));
  root.querySelectorAll<HTMLInputElement>("[data-browse-option-search]").forEach((input) => input.addEventListener("input", () => filterPopoverOptions(input)));
  activeChips?.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("[data-remove-filter]");
    if (!button) return;
    const name = button.dataset.removeFilter;
    const value = button.dataset.removeValue;
    if (!name) return;
    if (name === "q") {
      search.value = "";
    } else if (name === "difficulty") {
      if (difficultyRange) syncBrowseDifficultyRange(difficultyRange, difficultyRange.min, difficultyRange.max);
    } else {
      setSelectedValues(root, name, selectedValues(root, name).filter((candidate) => candidate !== value));
    }
    commitState("push");
  });
  reset?.addEventListener("click", (event) => {
    event.preventDefault();
    resetState();
  });
  emptyReset?.addEventListener("click", () => resetState());
  loadMore.addEventListener("click", () => {
    visibleCount += BROWSE_PAGE_SIZE;
    render();
  });
  // Filter entries use the native History API to avoid fetching the same HTML
  // on each edit. Astro can treat a return to its last route URL as an in-page
  // traversal, so restore controls here as well as on a full body swap.
  const pathname = location.pathname;
  window.addEventListener("popstate", async () => {
    if (location.pathname !== pathname) return;
    const entry = history.state;
    state = readState(game, items);
    applyStateToControls(state);
    visibleCount = entry?.resourceListPosition?.url === location.pathname + location.search
      ? entry.resourceListPosition.count : BROWSE_PAGE_SIZE;
    await render();
    requestAnimationFrame(() => { if (!signal.aborted) window.scrollTo({ top: entry?.scrollY ?? 0, behavior: "instant" }); });
  }, { signal });





  root.inert = false;
  root.removeAttribute("aria-busy");
  root.dataset.ready = "true";
  observeImages(grid);

  function readState(gameId: BrowseGame, browseItems: BrowseGalleryItem[]): BrowseUrlState {
    return parseBrowseUrlState(gameId, window.location.search, browseItems);
  }

  function currentStateFromControls(): BrowseUrlState {
    const difficulty = difficultyRange ? readBrowseDifficultyRange(difficultyRange) : undefined;
    if (game === "arcaea") {
      return {
        game,
        q: search!.value,
        sort: sort!.value as Extract<BrowseUrlState, { game: "arcaea" }>["sort"],
        pack: selectedValues(root, "pack"),
        chart: selectedValues(root, "chart") as Extract<BrowseUrlState, { game: "arcaea" }>["chart"],
        level: [],
        version: selectedValues(root, "version"),
        ai: false,
        ...(difficulty ? { difficulty } : {}),
      };
    }
    if (game === "phigros") {
      return {
        game,
        q: search!.value,
        sort: sort!.value as Extract<BrowseUrlState, { game: "phigros" }>["sort"],
        pack: selectedValues(root, "pack"),
        chart: selectedValues(root, "chart") as Extract<BrowseUrlState, { game: "phigros" }>["chart"],
        level: [],
        ...(difficulty ? { difficulty } : {}),
      };
    }
    if (game === "infalsus") return { game, q: search!.value, sort: sort!.value as Extract<BrowseUrlState, { game: "infalsus" }>["sort"], chart: selectedValues(root, "chart") as Extract<BrowseUrlState, { game: "infalsus" }>["chart"], level: [], ...(difficulty ? { difficulty } : {}) };
    return {
      game,
      q: search!.value,
      sort: sort!.value as Extract<BrowseUrlState, { game: "rizline" }>["sort"],
      disc: selectedValues(root, "disc"),
      series: selectedValues(root, "series"),
      chart: selectedValues(root, "chart"),
      ...(difficulty ? { difficulty } : {}),
    };
  }

  function commitState(historyMode: "push" | "replace"): void {
    if (filters.draft()) { filters.preview(); syncConsoleControls(); return; }
    syncDifficultyHistogram();
    state = currentStateFromControls();
    const url = new URL(window.location.href);
    const serialized = serializeBrowseUrlState(state).toString();
    url.search = serialized ? "?" + serialized : "";
    if (url.href !== location.href) {
      if (historyMode === "push") window.history.pushState({ ...history.state }, "", url); else window.history.replaceState({ ...history.state }, "", url);
    }
    visibleCount = BROWSE_PAGE_SIZE;
    render();
  }

  function resetState(): void {
    if (filters.draft()) { applyStateToControls(defaultBrowseUrlState(game)); filters.preview(); return; }
    state = defaultBrowseUrlState(game);
    applyStateToControls(state);
    const url = new URL(window.location.href);
    url.search = "";
    window.history.pushState({ ...history.state }, "", url);
    visibleCount = BROWSE_PAGE_SIZE;
    render();
  }

  function applyStateToControls(nextState: BrowseUrlState): void {
    search!.value = nextState.q;
    sort!.value = nextState.sort;
    setSelectedValues(root, "chart", nextState.chart);
    if (difficultyRange) {
      resetHistogramRange(difficultyRange);
      histogramChart = undefined;
      syncBrowseDifficultyRange(difficultyRange, nextState.difficulty?.min ?? difficultyRange.min, nextState.difficulty?.max ?? difficultyRange.max);
    }
    if (nextState.game === "arcaea") {
      setSelectedValues(root, "pack", nextState.pack);
      setSelectedValues(root, "version", nextState.version);
    } else if (nextState.game === "phigros") {
      setSelectedValues(root, "pack", nextState.pack);
    } else if (nextState.game === "rizline") {
      setSelectedValues(root, "disc", nextState.disc);
      setSelectedValues(root, "series", nextState.series);
    }
    updatePopoverSummaries(root);
    searchable.sync();
    syncDifficultyHistogram(nextState);
    syncConsoleControls();
  }

  function syncConsoleControls(): void {
    if (!consoleLayout || !search || !sort) return;
    chartRadios?.forEach((radio) => { radio.checked = radio.value === chartSelect?.value; });
    for (const select of facetSelects) select.toggleAttribute("data-picked", Boolean(select.value));
    const sorted = sort.value !== "default";
    sort.toggleAttribute("data-picked", sorted);
    const hasFilters = Boolean(search.value || sorted || facetSelects.some((select) => select.value)
      || (difficultyRange && readBrowseDifficultyRange(difficultyRange)));
    if (clear) clear.disabled = !hasFilters;
    if (draftClear) draftClear.disabled = !hasFilters;
  }

  function syncDifficultyHistogram(nextState = currentStateFromControls()): void {
    if (!difficultyRange) return;
    const context = { ...nextState, sort: "default" as const };
    delete context.difficulty;
    const key = JSON.stringify(context);
    if (histogramChart === key) return;
    histogramChart = key;
    const candidates = filterBrowseItems(items, context);
    const fallback = { min: Number(difficultyRange.root.dataset.rangeFullMin ?? difficultyRange.min), max: Number(difficultyRange.root.dataset.rangeFullMax ?? difficultyRange.max) };
    adaptHistogramRange(difficultyRange, browseDifficultyHistogram({ items: candidates }, fallback, nextState.chart, true));
    syncBrowseDifficultyRange(difficultyRange);
    const selection = readBrowseDifficultyRange(difficultyRange);
    if (selection) nextState.difficulty = selection; else delete nextState.difficulty;
  }

  async function render(): Promise<void> {
    const token = ++renderToken;
    syncDifficultyHistogram(state);
    let filtered = filterBrowseItems(items, state);
    let viewsFailed = false;
    if (state.sort === "views-desc") {
      count!.textContent = "正在读取浏览量…";
      root.querySelector<HTMLElement>("[data-gallery-result-count]")!.textContent = count!.textContent;
      try {
        filtered = await sortResourcesByViews(filtered, (item) => displayBrowseItem(item, state.chart, state.difficulty, state.game === "arcaea" ? state.level : []).resourceId);
      } catch { viewsFailed = true; }
      if (signal.aborted || token !== renderToken) return;
    }
    matchingResults = filtered;
    const visible = filtered.slice(0, visibleCount).map((item) => displayBrowseItem(item, state.chart, state.difficulty, state.game === "arcaea" ? state.level : []));
    reconcile(visible.map(browseCardView), { basePath: root.dataset.basePath ?? "/", browse: true, sizes: SIDEBAR_IMAGE_SIZES });
    navigation.remember(visibleCount);
    count!.textContent = filtered.length.toLocaleString("zh-CN") + " 项资源";
    if (viewsFailed) count!.textContent += " · 浏览量读取失败，暂按默认排序，请重试或选择其他排序";
    root.querySelector<HTMLElement>("[data-gallery-result-count]")!.textContent = count!.textContent;
    resultDownload?.update();
    loadMore!.hidden = visible.length >= filtered.length;
    if (empty) empty.hidden = filtered.length !== 0;
    updateActiveFilters(root, state);
    searchable.sync();
    syncConsoleControls();
    batchTray?.syncCards();
    void updateResourceStatsInDom(grid!);
  }



}

function createBrowseDifficultyRange(root: HTMLElement): BrowseDifficultyRange | undefined {
  const rangeRoot = root.querySelector<HTMLElement>('[data-browse-range="difficulty"]');
  const minInput = rangeRoot?.querySelector<HTMLInputElement>("[data-browse-range-min-input]");
  const maxInput = rangeRoot?.querySelector<HTMLInputElement>("[data-browse-range-max-input]");
  const minSlider = rangeRoot?.querySelector<HTMLInputElement>("[data-browse-range-min-slider]");
  const maxSlider = rangeRoot?.querySelector<HTMLInputElement>("[data-browse-range-max-slider]");
  const min = Number(rangeRoot?.dataset.rangeMin);
  const max = Number(rangeRoot?.dataset.rangeMax);
  const step = Number(rangeRoot?.dataset.rangeStep);
  if (!rangeRoot || !minInput || !maxInput || !minSlider || !maxSlider || !Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(step)) return undefined;
  return { root: rangeRoot, min, max, step, minInput, maxInput, minSlider, maxSlider };
}

function syncBrowseDifficultyRange(range: BrowseDifficultyRange, requestedMin = Number(range.minInput.value), requestedMax = Number(range.maxInput.value)): void {
  const minValue = Number.isFinite(requestedMin) ? requestedMin : range.min;
  const maxValue = Number.isFinite(requestedMax) ? requestedMax : range.max;
  const min = Math.max(range.min, Math.min(Math.min(minValue, maxValue), range.max));
  const max = Math.min(range.max, Math.max(Math.max(minValue, maxValue), range.min));
  range.minInput.value = formatBrowseDifficulty(min);
  range.maxInput.value = formatBrowseDifficulty(max);
  range.minSlider.value = String(min);
  range.maxSlider.value = String(max);
  const span = range.max - range.min || 1;
  range.root.style.setProperty("--range-start", `${((min - range.min) / span) * 100}%`);
  range.root.style.setProperty("--range-end", `${((max - range.min) / span) * 100}%`);
}

function readBrowseDifficultyRange(range: BrowseDifficultyRange): { min: number; max: number } | undefined {
  syncBrowseDifficultyRange(range);
  const min = Number(range.minInput.value);
  const max = Number(range.maxInput.value);
  if (min <= range.min && max >= range.max) return undefined;
  return { min, max };
}

function formatBrowseDifficulty(value: number): string {
  return value.toFixed(1);
}

function populateFacetOptions(data: BrowseGalleryData, root: HTMLElement): void {
  const options = getBrowseFacetOptions(data);
  const setToggles = (name: string, values: string[], formatValue: (value: string) => string = (value) => value) => {
    const container = root.querySelector<HTMLElement>(`[data-browse-toggle-options="${name}"]`);
    if (!container) return;
    container.replaceChildren(...values.map((value) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "filter-toggle-chip";
      button.dataset.browseFilterToggle = name;
      button.dataset.value = value;
      button.setAttribute("aria-pressed", "false");
      button.textContent = formatValue(value);
      return button;
    }));
  };
  const setCheckboxes = (name: string, values: string[], formatValue?: (value: string) => string) => {
    const container = root.querySelector<HTMLElement>(`[data-browse-options="${name}"]`);
    if (!container) return;
    container.replaceChildren(...groupBrowseFacetOptions(values, formatValue).map(({ label: displayValue, values: internalValues }) => {
      const label = document.createElement("label");
      label.className = "filter-option";
      label.dataset.filterText = displayValue.toLocaleLowerCase("zh-CN");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.dataset.browseFilterCheck = name;
      input.value = internalValues[0] ?? displayValue;
      input.dataset.browseFilterValues = internalValues.join(",");
      const text = document.createElement("span");
      text.textContent = displayValue;
      label.append(input, text);
      return label;
    }));
  };
  if (data.game === "arcaea") {
    const arcaeaOptions = options as Extract<BrowseFacetOptions, { levels: string[]; versions: string[] }>;
    setToggles("chart", arcaeaOptions.charts, (value) => displayFilterDifficultyLabel(value, "arcaea"));
    setCheckboxes("pack", arcaeaOptions.packs, value => formatBrowsePackLabel(value, arcaeaOptions.packLabels));
    setCheckboxes("version", arcaeaOptions.versions, formatArcaeaAddedVersion);
    return;
  }
  if (data.game === "phigros") {
    const phigrosOptions = options as PhigrosFacetOptions;
    setCheckboxes("pack", phigrosOptions.packs);
    return;
  }
  if (data.game === "infalsus") setToggles("chart", options.charts);
  if (data.game === "rizline") {
    const rizlineOptions = options as Extract<BrowseFacetOptions, { discs: string[] }>;
    setCheckboxes("disc", rizlineOptions.discs);
    setCheckboxes("series", rizlineOptions.trackSeries);
  }
}

function selectedValues(root: HTMLElement, name: string): string[] {
  const select = root.querySelector<HTMLSelectElement>(`[data-browse-filter-select="${name}"]`);
  if (select?.value) return [select.value];
  const checked = [...root.querySelectorAll<HTMLInputElement>(`[data-browse-filter-check="${name}"]:checked`)].flatMap((input) => checkboxValues(input));
  const toggled = [...root.querySelectorAll<HTMLButtonElement>(`[data-browse-filter-toggle="${name}"][aria-pressed="true"]`)].map((button) => button.dataset.value ?? "");
  return [...checked, ...toggled].filter(Boolean);
}

function setSelectedValues(root: HTMLElement, name: string, values: string[]): void {
  const selected = new Set(values);
  const select = root.querySelector<HTMLSelectElement>(`[data-browse-filter-select="${name}"]`);
  if (select) select.value = values[0] ?? "";
  root.querySelectorAll<HTMLInputElement>(`[data-browse-filter-check="${name}"]`).forEach((input) => {
    const optionValues = checkboxValues(input);
    const selectedCount = optionValues.filter((value) => selected.has(value)).length;
    input.checked = selectedCount > 0;
    input.indeterminate = selectedCount > 0 && selectedCount < optionValues.length;
  });
  root.querySelectorAll<HTMLButtonElement>(`[data-browse-filter-toggle="${name}"]`).forEach((button) => { button.setAttribute("aria-pressed", String(selected.has(button.dataset.value ?? ""))); });
}

function checkboxValues(input: HTMLInputElement): string[] {
  return (input.dataset.browseFilterValues ?? input.value).split(",").filter(Boolean);
}

function updatePopoverSummaries(root: HTMLElement): void {
  for (const summary of root.querySelectorAll<HTMLElement>("[data-browse-summary]")) {
    const name = summary.dataset.browseSummary ?? "";
    const rawValues = selectedValues(root, name);
    const values = name === "version"
      ? [...new Set(rawValues.map(formatArcaeaAddedVersion))]
      : name === "chart" && root.dataset.game === "arcaea"
        ? rawValues.map((value) => displayFilterDifficultyLabel(value, "arcaea"))
        : name === "pack" && root.dataset.game === "arcaea"
          ? rawValues.map(value => packFilterLabel(root, value))
          : rawValues;
    const label = name === "pack" ? "曲包" : name === "disc" ? "Disc" : name === "series" ? "精选集" : "版本";
    summary.textContent = values.length === 0 ? label : values.length === 1 ? values[0]! : `${label} ${values.length}`;
  }
}

function packFilterLabel(root: HTMLElement, value: string): string {
  const select = root.querySelector<HTMLSelectElement>('[data-browse-filter-select="pack"]');
  return [...(select?.options ?? [])].find(option => option.value === value)?.dataset.packLabel ?? value;
}

function updateActiveFilters(root: HTMLElement, state: BrowseUrlState): void {
  const row = root.querySelector<HTMLElement>("[data-browse-active]");
  const chips = root.querySelector<HTMLElement>("[data-browse-active-chips]");
  if (!row || !chips) return;
  const entries: Array<{ name: string; value: string; label: string }> = [];
  if (state.q) entries.push({ name: "q", value: state.q, label: `搜索：${state.q}` });
  if (state.game === "arcaea") {
    for (const value of state.pack) entries.push({ name: "pack", value, label: packFilterLabel(root, value) });
    for (const value of state.chart) entries.push({ name: "chart", value, label: displayFilterDifficultyLabel(value, "arcaea") });
    const versionEntries = new Map<string, string>();
    for (const value of state.version) versionEntries.set(formatArcaeaAddedVersion(value), value);
    for (const [label, value] of versionEntries) entries.push({ name: "version", value, label });
  } else if (state.game === "phigros") {
    for (const value of state.pack) entries.push({ name: "pack", value, label: value });
    for (const value of state.chart) entries.push({ name: "chart", value, label: value });
  } else if (state.game === "rizline") {
    for (const value of state.chart) entries.push({ name: "chart", value, label: value });
    for (const value of state.disc) entries.push({ name: "disc", value, label: value });
    for (const value of state.series) entries.push({ name: "series", value, label: value });
  } else {
    for (const value of state.chart) entries.push({ name: "chart", value, label: value });
  }
  if (state.difficulty) {
    const label = root.querySelector<HTMLElement>("[data-browse-range]")?.dataset.rangeLabel ?? "谱面定数";
    entries.push({ name: "difficulty", value: "range", label: `${label} ${formatBrowseDifficulty(state.difficulty.min)}～${formatBrowseDifficulty(state.difficulty.max)}` });
  }
  reconcileList(chips, entries.map((entry) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "active-filter-chip";
    chip.dataset.removeFilter = entry.name;
    chip.dataset.removeValue = entry.value;
    const consoleLayout = root.classList.contains("browse-console");
    chip.textContent = entry.name === "q" && !consoleLayout ? entry.label : `${entry.label} ×`;
    if (consoleLayout) chip.setAttribute("aria-label", `移除筛选：${entry.label}`);
    return chip;
  }), chipKey);
  void setSurfaceVisible(row, entries.length > 0, "fade");
  const summary = root.querySelector<HTMLElement>("[data-filter-summary]");
  if (summary) summary.textContent = entries.length > 0 ? `（已选 ${entries.length}）` : "";
  updatePopoverSummaries(root);
}

function filterPopoverOptions(input: HTMLInputElement): void {
  const name = input.dataset.browseOptionSearch ?? "";
  const query = input.value.toLocaleLowerCase("zh-CN");
  document.querySelectorAll<HTMLElement>(`[data-browse-options="${name}"] .filter-option`).forEach((option) => { option.hidden = Boolean(query) && !(option.dataset.filterText ?? "").includes(query); });
}
