import { cardFavoriteCategory, type BatchResource } from "../lib/batch";
import { createLocalLibrary, LIBRARY_CHANGE, LIBRARY_KEY } from "../lib/local-library";
import { unlock } from "./achievements";

const layoutKey = "rhythm-archive-card-size";

export function setupCardTools(root: HTMLElement, grid: HTMLElement, lookup: (id: string) => BatchResource | undefined, signal: AbortSignal) {
  const notice = root.querySelector<HTMLElement>("[data-card-notice]");
  if (!notice || grid.closest("[data-library-root]")) return;
  const control = document.querySelector<HTMLFieldSetElement>("[data-card-density]");
  if (control) {
    const options = control.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    const apply = (value: string | null) => {
      const density = value === "compact" || value === "large" ? value : "normal";
      grid.dataset.density = density;
      for (const option of options) option.checked = option.value === density;
    };
    try { apply(localStorage.getItem(layoutKey)); } catch { apply(null); }
    // The header survives Astro navigations, but the grid and its listeners do not.
    control.hidden = false;
    signal.addEventListener("abort", () => { control.hidden = true; }, { once: true });
    control.addEventListener("change", event => {
      if (!(event.target instanceof HTMLInputElement)) return;
      apply(event.target.value);
      try { localStorage.setItem(layoutKey, event.target.value); } catch { /* Page-only preference. */ }
    }, { signal });
    window.addEventListener("storage", event => {
      if (!event.key || event.key === layoutKey) apply(event.key ? event.newValue : null);
    }, { signal });
  }

  const library = createLocalLibrary();
  let state = library.read();
  let saved = new Set(state.data.favorites.map(entry => entry.id));
  const locale = () => document.documentElement.dataset.uiLanguage ?? "zh-CN";
  function sync() {
    const lang = locale();
    for (const card of grid.querySelectorAll<HTMLElement>("[data-resource-card]")) {
      const id = card.dataset.resourceId;
      if (!id || !card.dataset.game || !card.querySelector("[data-select-resource]")) continue;
      const name = card.querySelector("h3")?.textContent?.trim();
      if (!name) continue;
      let button = card.querySelector<HTMLButtonElement>("[data-card-favorite]");
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.className = "card-favorite";
        button.dataset.cardFavorite = id;
        const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        icon.setAttribute("viewBox", "0 0 24 24");
        icon.setAttribute("aria-hidden", "true");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", "M12 20.5 4 12.6C-1 7.3 6 0 12 6.4 18 0 25 7.3 20 12.6Z");
        icon.append(path);
        button.append(icon);
        card.append(button);
      }
      const favorite = saved.has(id);
      button.disabled = !state.writable;
      button.setAttribute("aria-pressed", String(favorite));
      const label = lang === "ja" ? (favorite ? "お気に入りから削除" : "お気に入りに追加") : lang === "en" ? (favorite ? "Unsave" : "Save") : (favorite ? "取消收藏" : "收藏");
      button.setAttribute("aria-label", label + " " + name);
      button.title = state.warning || label;
      button.lang = lang;
    }
  }
  const language = new MutationObserver(sync);
  language.observe(document.documentElement, { attributeFilter: ["data-ui-language"] });
  signal.addEventListener("abort", () => language.disconnect(), { once: true });
  function refresh() {
    state = library.read();
    saved = new Set(state.data.favorites.map(entry => entry.id));
    sync();
  }
  window.addEventListener(LIBRARY_CHANGE, event => {
    if ((event as CustomEvent).detail?.kind === "favorites") refresh();
  }, { signal });
  window.addEventListener("storage", event => { if (!event.key || event.key === LIBRARY_KEY) refresh(); }, { signal });
  grid.addEventListener("click", event => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-card-favorite]") : null;
    const id = button?.dataset.cardFavorite;
    const card = button?.closest<HTMLElement>("[data-resource-card]");
    const game = card?.dataset.game;
    if (!id || !game || !card) return;
    const item = lookup(id);
    if (!item) return;
    const category = cardFavoriteCategory(item, root.dataset.category, root.hasAttribute("data-browse-gallery-root"));
    if (!category) return;
    const message = library.toggleFavorite({ id, game, category, title: item.displayTitle.slice(0, 240) });
    const status = locale() === "ja" ? (saved.has(id) ? "追加しました " : "削除しました ") : locale() === "en" ? (saved.has(id) ? "Saved " : "Removed from saved items ") : (saved.has(id) ? "已收藏 " : "已取消收藏 ");
    notice.textContent = message || status + item.displayTitle;
    notice.classList.toggle("sr-only", !message);
    if (!message && saved.has(id) && new Set(state.data.favorites.map(entry => entry.game)).size >= 3) unlock(11);
  }, { signal });
  return { sync };
}
