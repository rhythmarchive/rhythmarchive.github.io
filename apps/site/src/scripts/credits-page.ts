import { cardFrameFor } from "../lib/card-frame";
import { creditPath, matchesCredit, parseCreditQuery, type CreditEntry } from "../lib/credits";
import { isKnownGame } from "../lib/game-config";
import { compareNaturalText } from "../lib/search";
import { updateResourceStatsInDom } from "../lib/stats-client";
import { sitePath } from "../lib/url";
import { setupListNavigation } from "./list-navigation";
import { onPageLoad, pageSignal } from "./page-lifecycle";
import { createCardReconciler, focusAppendedCard } from "./render-resource-card";
import { createSearchCardStore, resultCardView } from "./search-card-store";
import { loadStaticData } from "./static-data";

const pageSize = 24;

onPageLoad(() => {
  const root = document.querySelector<HTMLElement>("[data-credits-page]");
  if (!root) return;
  const status = root.querySelector<HTMLElement>("[data-credits-status]")!;
  const query = parseCreditQuery(new URLSearchParams(location.search));
  if (!query) {
    status.textContent = "请从资源详情选择同曲、曲师或画师作品。";
    return;
  }
  const signal = pageSignal();
  const basePath = document.documentElement.dataset.basePath ?? "/";
  const label = root.querySelector<HTMLElement>("[data-credits-label]")!;
  const heading = root.querySelector<HTMLElement>("h1")!;
  const grid = root.querySelector<HTMLElement>("[data-credits-grid]")!;
  const loading = root.querySelector<HTMLElement>("[data-credits-loading]")!;
  const retry = root.querySelector<HTMLButtonElement>("[data-credits-retry]")!;
  const more = root.querySelector<HTMLButtonElement>("[data-credits-more]")!;
  const navigation = setupListNavigation(grid, "credits");
  const store = createSearchCardStore(sitePath("/data/search-cards-v3/", basePath), signal);
  const reconcile = createCardReconciler(grid);
  let matches: CreditEntry[] | undefined;
  let visible = 0;
  let pending = false;

  const render = async (trigger?: HTMLButtonElement, keyboard = false): Promise<void> => {
    if (pending || signal.aborted) return;
    pending = true;
    const next = visible ? visible + pageSize : navigation.visibleCount(pageSize);
    const firstNew = visible;
    grid.setAttribute("aria-busy", "true");
    trigger?.setAttribute("aria-disabled", "true");
    loading.hidden = visible > 0;
    status.textContent = "正在加载作品…";
    try {
      if (!matches) {
        const entries = await loadStaticData<CreditEntry[]>(sitePath("/data/credits.json", basePath));
        if (signal.aborted) return;
        matches = entries.filter(entry => isKnownGame(entry.game) && matchesCredit(entry, query))
          .sort((a, b) => a.game.localeCompare(b.game) || compareNaturalText(a.title, b.title));
      }
      if (!matches.length) {
        status.textContent = "未找到对应作品。可以从资源库重新搜索。";
        retry.hidden = true;
        return;
      }
      const slice = matches.slice(0, next);
      await store.ensure(slice);
      if (signal.aborted) return;
      const cards = slice.map(entry => resultCardView({ ...store.cards.get(entry.resourceId)!, displayTitle: entry.title }));
      if (!visible) {
        label.textContent = query.kind === "song" ? "同曲名与曲师" : query.kind === "artist" ? "曲师作品" : "画师作品";
        label.hidden = false;
        heading.textContent = query.kind === "song" ? query.title : query.name;
        document.title = `${heading.textContent} · ${label.textContent} | Rhythm Archive`;
        if (query.kind === "song") {
          const byline = root.querySelector<HTMLElement>("[data-credit-byline]")!;
          const link = byline.querySelector("a")!;
          link.textContent = query.artist;
          link.href = sitePath(creditPath({ kind: "artist", name: query.artist }), basePath);
          byline.hidden = false;
        }
        grid.dataset.cardFrame = cardFrameFor(cards.map(card => card.preview.primary ?? card.preview.fallback));
      }
      reconcile(cards, { basePath, selectable: false });
      visible = slice.length;
      const games = new Set(matches.map(entry => entry.game));
      status.textContent = `${games.size} 款游戏 · ${matches.length} 项资源`;
      const focus = keyboard && trigger && document.activeElement === trigger;
      retry.hidden = true;
      more.hidden = visible >= matches.length;
      navigation.remember(visible);
      navigation.restore();
      if (focus && trigger) focusAppendedCard(grid, firstNew, trigger);
      void updateResourceStatsInDom(grid);
    } catch {
      if (signal.aborted) return;
      status.textContent = visible ? "加载失败，请再次点击加载更多。" : "作品暂时无法加载，请重试。";
      retry.hidden = visible > 0;
    } finally {
      loading.hidden = true;
      pending = false;
      grid.removeAttribute("aria-busy");
      trigger?.removeAttribute("aria-disabled");
    }
  };
  for (const button of [retry, more]) button.addEventListener("click", event => void render(button, !event.detail), { signal });
  void render();
});
