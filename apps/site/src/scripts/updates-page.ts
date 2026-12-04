import { onPageLoad } from "./page-lifecycle";
import { observeImages } from "./viewport-images";
import { revealContent } from "./motion";
import { setupListNavigation } from "./list-navigation";
import { renderTimelineCards, updatePageSize } from "../lib/render-update-card";
import { formatCount } from "../lib/format";
import { sitePath as withBasePath } from "../lib/url";
import type { PublicUpdate } from "../lib/types";

onPageLoad(() => {
  const dataElement = document.querySelector<HTMLScriptElement>("#updates-data");
  const list = document.querySelector<HTMLElement>("[data-updates-list]");
  const gameSelect = document.querySelector<HTMLSelectElement>("[data-update-game]");
  const typeSelect = document.querySelector<HTMLSelectElement>("[data-update-type]");
  const clearButton = document.querySelector<HTMLButtonElement>("[data-update-clear]");
  const emptyClearButton = document.querySelector<HTMLButtonElement>("[data-update-empty-clear]");
  const noResults = document.querySelector<HTMLElement>("[data-update-no-results]");
  const status = document.querySelector<HTMLElement>("[data-update-status]");
  const moreButton = document.querySelector<HTMLButtonElement>("[data-update-more]");
  if (!dataElement || !list || !gameSelect || !typeSelect || !clearButton || !emptyClearButton || !noResults || !status || !moreButton) return;

  const updates = JSON.parse(dataElement.textContent || "[]") as PublicUpdate[];
  const navigation = setupListNavigation(list, "updates", (id) => {
    const key = CSS.escape(id);
    return list.querySelector<HTMLAnchorElement>(`[data-update-preview="${key}"], [data-update-id="${key}"] [data-update-batch-link]`);
  });
  let visibleLimit = navigation.visibleCount(updatePageSize);
  const basePath = document.documentElement.dataset.basePath || "/";
  const sitePath = (pathname: string): string => withBasePath(pathname, basePath);
  const setTypeOptions = (game: string, selected: string): void => {
    const options = [...new Map(updates.filter((update) => !game || update.game === game).flatMap((update) => update.categories).map((category) => [category.slug, category])).values()].sort((left, right) => left.label.localeCompare(right.label, "zh-CN"));
    typeSelect.replaceChildren(new Option("全部类型", ""), ...options.map(({ label, slug }) => new Option(label, slug)));
    typeSelect.value = options.some((option) => option.slug === selected) ? selected : "";
  };
  const render = ({ syncUrl = true, append = false } = {}): void => {
    const game = gameSelect.value;
    const type = typeSelect.value;
    const filtered = updates.filter((update) => (!game || update.game === game) && (!type || update.categories.some((category) => category.slug === type)));
    const detailParams = new URLSearchParams();
    if (game) detailParams.set("from-game", game);
    if (type) {
      detailParams.set("from-type", type);
      detailParams.set("type", type);
    }
    const detailQuery = detailParams.size ? "?" + detailParams.toString() : "";
    const shown = Math.min(filtered.length, visibleLimit);
    const existing = list.childElementCount;
    if (append || syncUrl || game || type || existing !== shown) {
      const html = renderTimelineCards(filtered, append ? existing : 0, shown, sitePath, { type, detailQuery });
      if (append) list.insertAdjacentHTML("beforeend", html);
      else list.innerHTML = html;
    }
    observeImages(list);
    if (syncUrl) revealContent(list);
    if (append && document.activeElement === moreButton) list.children[existing]?.querySelector<HTMLAnchorElement>("[data-update-batch-link]")?.focus({ preventScroll: true });
    moreButton.hidden = filtered.length <= visibleLimit;
    noResults.hidden = filtered.length > 0;
    status.textContent = filtered.length > 0 ? "共 " + formatCount(filtered.length) + " 批更新" : "没有找到这类更新";
    clearButton.hidden = !game && !type;
    if (syncUrl) {
      const params = new URLSearchParams();
      if (game) params.set("game", game);
      if (type) params.set("type", type);
      const query = params.toString();
      history.replaceState({ ...history.state }, "", query ? location.pathname + "?" + query : location.pathname);
    }
    navigation.remember(list.childElementCount);
  };
  const initialParams = new URLSearchParams(location.search);
  const initialGame = initialParams.get("game") || "";
  const initialType = initialParams.get("type") || "";
  gameSelect.value = [...gameSelect.options].some((option) => option.value === initialGame) ? initialGame : "";
  setTypeOptions(gameSelect.value, initialType);
  gameSelect.addEventListener("change", () => { visibleLimit = updatePageSize; const currentType = typeSelect.value; setTypeOptions(gameSelect.value, currentType); render(); });
  typeSelect.addEventListener("change", () => { visibleLimit = updatePageSize; render(); });
  const clearFilters = (event: MouseEvent): void => {
    const restoreFocus = document.activeElement === event.currentTarget;
    visibleLimit = updatePageSize;
    gameSelect.value = "";
    setTypeOptions("", "");
    render();
    if (restoreFocus) gameSelect.focus({ preventScroll: true });
  };
  clearButton.addEventListener("click", clearFilters);
  emptyClearButton.addEventListener("click", clearFilters);
  moreButton.addEventListener("click", () => { visibleLimit += updatePageSize; render({ syncUrl: false, append: true }); });
  const capture = (event: MouseEvent): void => {
    if (event.defaultPrevented || (event.button !== 0 && event.button !== 1)) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("[data-update-batch-link], [data-update-preview]") : null;
    if (link) navigation.capturePosition(link, link.dataset.updatePreview ?? link.closest<HTMLElement>("[data-update-id]")?.dataset.updateId);
  };
  list.addEventListener("click", capture);
  list.addEventListener("auxclick", capture);
  render({ syncUrl: false });
  navigation.restore();
});
