import { isUuidV7 } from "@rhythm-archive/domain/identifiers.js";
import { isRecentlyUpdated } from "../lib/game-index";
import { createLocalLibrary, LIBRARY_KEY, LIBRARY_CHANGE } from "../lib/local-library";
import { sitePath } from "../lib/url";
import { onPageLoad, pageSignal } from "./page-lifecycle";
import { compareNaturalText } from "../lib/search";
import { animateCards, captureCards } from "./motion";

onPageLoad(() => {
  const grid = document.querySelector<HTMLElement>("[data-games-grid]");
  const controls = [...document.querySelectorAll<HTMLButtonElement>("[data-games-sort]")];

  if (!grid) return;
  const signal = pageSignal();
  const syncBadges = () => {
    const now = Date.now();
    for (const badge of grid.querySelectorAll<HTMLElement>(".game-card-recent")) {
      badge.hidden = !isRecentlyUpdated(badge.closest<HTMLElement>(".game-card")?.dataset.gameUpdatedAt, now);
    }
  };
  // A static build can outlive the one-week window.
  syncBadges();
  window.addEventListener("pageshow", syncBadges, { signal });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncBadges(); }, { signal });

  const resume = document.querySelector<HTMLAnchorElement>("[data-home-resume]");
  if (resume) setupResume(resume, grid, signal);

  if (controls.length) {
    const gameGrid = grid;
    const cards = [...grid.querySelectorAll<HTMLElement>("[data-game-card]")];
    const requestedSort = new URL(window.location.href).searchParams.get("sort");
    applySort(requestedSort === "name" ? "name" : "updated");

    for (const control of controls) {
      control.addEventListener("click", () => {
        const sort = control.dataset.gamesSort === "name" ? "name" : "updated";
        applySort(sort, true);
        const url = new URL(window.location.href);
        if (sort === "name") url.searchParams.set("sort", "name");
        else url.searchParams.delete("sort");
        window.history.replaceState({ ...history.state }, "", url);
      });
    }

    function applySort(sort: "updated" | "name", animate = false): void {
      const before = animate ? captureCards(gameGrid) : new Map<HTMLElement, DOMRect>();
      const ordered = [...cards].sort((left, right) => {
        if (sort === "name") return compareNaturalText(left.dataset.gameName ?? "", right.dataset.gameName ?? "");
        const rightUpdated = timestamp(right.dataset.gameUpdatedAt);
        const leftUpdated = timestamp(left.dataset.gameUpdatedAt);
        return rightUpdated - leftUpdated || compareNaturalText(left.dataset.gameName ?? "", right.dataset.gameName ?? "");
      });
      for (const card of ordered) gameGrid.append(card);
      if (animate) animateCards(gameGrid, before, new Set());
      for (const control of controls) control.setAttribute("aria-pressed", String(control.dataset.gamesSort === sort));
    }
  }

  grid.addEventListener("click", (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a") : null;
    if (!link) return;
    const panel = link.closest<HTMLElement>("[data-game-category-popover]");
    history.replaceState({ ...history.state, gameCategoryReturn: {
      id: panel?.id, href: link.getAttribute("href"), keyboard: event.detail === 0,
    } }, "");
  }, { signal: pageSignal() });

  const context = history.state?.gameCategoryReturn;
  if (typeof context?.href === "string") {
    // Consume this once. Subsequent returns from unrelated links must not reopen an old panel.
    history.replaceState({ ...history.state, gameCategoryReturn: undefined }, "");
    const panel = typeof context.id === "string" ? document.getElementById(context.id) : null;
    const button = [...grid.querySelectorAll<HTMLButtonElement>("button[popovertarget]")].find((item) => item.getAttribute("popovertarget") === context.id);
    if (panel && button && typeof panel.showPopover === "function") {
      if (context.keyboard) button.focus({ preventScroll: true });
      if (!panel.matches(":popover-open")) button.click();
    }
    if (context.keyboard) {
      const links = panel ? panel.querySelectorAll<HTMLAnchorElement>("a") : grid.querySelectorAll<HTMLAnchorElement>("a");
      [...links].find((link) => link.getAttribute("href") === context.href)?.focus({ preventScroll: true });
    }
  }
});

function timestamp(value: string | undefined): number {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : -1;
}

function setupResume(link: HTMLAnchorElement, grid: HTMLElement, signal: AbortSignal): void {
  const favorite = document.querySelector<HTMLAnchorElement>("[data-home-saved]");
  const library = createLocalLibrary();
  const names = new Map([...grid.querySelectorAll<HTMLElement>(".game-entry")].map((card) =>
    [card.dataset.game, card.querySelector<HTMLElement>(".game-card")?.dataset.gameName]));
  function render(anchor: HTMLAnchorElement, last?: { id: string; title: string; game: string; variantId?: string }) {
    const label = anchor.querySelector("bdi")!;
    anchor.hidden = !last;
    if (!last) {
      anchor.removeAttribute("href");
      anchor.removeAttribute("title");
      label.textContent = "";
      return;
    }
    // Reuse validated local identity only. No image or gallery data on home.
    const path = sitePath(`/r/${last.id}/`, document.documentElement.dataset.basePath ?? "/");
    anchor.href = last.variantId && isUuidV7(last.variantId) ? path + "?variant=" + last.variantId : path;
    label.textContent = `${last.title} · ${names.get(last.game)}`;
    anchor.title = label.textContent;
  }
  const sync = () => {
    const { history, favorites } = library.read().data;
    const valid = (entry: (typeof history)[number]) => isUuidV7(entry.id) && names.has(entry.game) && entry.title.trim();
    const last = history.find(valid);
    render(link, last);
    // Omit the duplicate link when the last view was also the last save.
    if (favorite) render(favorite, favorites.find(entry => valid(entry) &&
      (entry.id !== last?.id || entry.variantId !== last.variantId)));
  };
  sync();
  window.addEventListener("storage", (event) => { if (event.key === LIBRARY_KEY || event.key === null) sync(); }, { signal });
  window.addEventListener(LIBRARY_CHANGE, sync, { signal });
  window.addEventListener("pageshow", (event) => { if (event.persisted) sync(); }, { signal });
}
