import { onPageLoad, pageSignal } from "./page-lifecycle";
import { compareNaturalText } from "../lib/search";
import { animateCards, captureCards } from "./motion";

onPageLoad(() => {
  const grid = document.querySelector<HTMLElement>("[data-games-grid]");
  const controls = [...document.querySelectorAll<HTMLButtonElement>("[data-games-sort]")];

  if (grid && controls.length > 0) {
    const gameGrid = grid;
    const cards = [...grid.querySelectorAll<HTMLElement>("[data-game-card]")];
    const requestedSort = new URL(window.location.href).searchParams.get("sort");
    applySort(requestedSort === "name" ? "name" : "updated");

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
});

function timestamp(value: string | undefined): number {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : -1;
}
