import { unlock } from "./achievements";
import { createLocalLibrary, LIBRARY_CHANGE, LIBRARY_KEY, type LibraryEntry } from "../lib/local-library";
import { revealContent } from "./motion";
import { pageSignal } from "./page-lifecycle";

export function setupDetailLibrary(root: HTMLElement): void {
  const button = root.querySelector<HTMLButtonElement>("[data-favorite-toggle]");
  const status = root.querySelector<HTMLElement>("[data-library-status]");
  const { resourceId: id, game, category, resourceTitle: title } = root.dataset;
  if (!button || !status || !id || !game || !category || !title) return;
  const library = createLocalLibrary();
  const entry: Omit<LibraryEntry, "at"> = { id, game, category, title: title.slice(0, 240) };
  const initial = root.querySelector<HTMLElement>('[data-variant-select][aria-selected="true"]')?.dataset.variantSelect;
  if (initial) entry.variantId = initial;
  // Confirmations are announced only; the button text and heart already show the
  // change, so the title never shifts. Storage warnings remain visible.
  const sync = (warning = "", confirmation = "") => {
    const state = library.read();
    const favorite = state.data.favorites.some((item) => item.id === id);
    button.hidden = false;
    button.disabled = !state.writable;
    button.setAttribute("aria-pressed", String(favorite));
    button.textContent = favorite ? "已收藏" : "收藏";
    status.textContent = warning || state.warning || confirmation;
    status.dataset.tone = warning || state.warning ? "warning" : "confirm";
  };
  sync(library.visit(entry));
  root.addEventListener("rhythm-variant-change", (event) => {
    const id = (event as CustomEvent<{ variantId?: string }>).detail?.variantId;
    if (!id || entry.variantId === id) return;
    entry.variantId = id;
    sync(library.visit(entry));
  });
  window.addEventListener(LIBRARY_CHANGE, (event) => {
    if ((event as CustomEvent).detail?.kind === "favorites") sync();
  }, { signal: pageSignal() });
  button.addEventListener("click", () => {
    const wasFavorite = button.getAttribute("aria-pressed") === "true";
    const warning = library.toggleFavorite(entry);
    sync(warning, wasFavorite ? "已取消收藏" : "已收藏");
    if (!wasFavorite && button.getAttribute("aria-pressed") === "true") {
      if (new Set(library.read().data.favorites.map(item => item.game)).size >= 3) unlock(11);
      try { if (sessionStorage.getItem("ra-history-pick") === id) unlock(10); } catch {}
    }
    revealContent(status);
  });
  window.addEventListener("storage", (event) => { if (event.key === LIBRARY_KEY || event.key === null) sync(); }, { signal: pageSignal() });
  window.addEventListener("pageshow", (event) => { if (event.persisted) sync(library.visit(entry)); }, { signal: pageSignal() });
}
