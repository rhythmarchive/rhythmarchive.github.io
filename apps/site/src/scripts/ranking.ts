import { onPageLoad, pageSignal } from "./page-lifecycle";
import { reconcileList } from "./motion";
import { setupListNavigation } from "./list-navigation";
import { observeImages } from "./viewport-images";
import { GAME_CONFIG, isKnownGame } from "../lib/game-config";
import { resourceImageAlt } from "../lib/format";
import { sitePath } from "../lib/url";
import { mapResourceRankingEntries, rankingShardKey, type ResourceRankingRow } from "../lib/ranking";
import { formatCompactStatsCount, formatStatsCount, getBrowserStatsClient, isValidResourceId, type ResourceRanking, type ResourceRankingPeriod } from "../lib/stats-client";
import type { PublicRankingCard } from "../lib/types";

// Shards are small immutable public projections; keep them for the session so a
// period switch or a return visit only fetches shards it has not seen yet.
const shards = new Map<string, Promise<PublicRankingCard[]>>();

onPageLoad(() => {
  for (const root of document.querySelectorAll<HTMLElement>("[data-ranking-root]")) {
    void initializeRanking(root);
  }
});

async function initializeRanking(root: HTMLElement): Promise<void> {
  const signal = pageSignal();
  const list = root.querySelector<HTMLElement>("[data-ranking-list]");
  const status = root.querySelector<HTMLElement>("[data-ranking-status]");
  const retry = root.querySelector<HTMLButtonElement>("[data-ranking-retry]");
  const periodLink = root.querySelector<HTMLAnchorElement>("[data-ranking-period-link]");
  const periodButtons = [...root.querySelectorAll<HTMLButtonElement>("[data-ranking-period]")];
  const client = getBrowserStatsClient();
  const compact = root.dataset.rankingCompact === "true";
  const shardsUrl = root.dataset.rankingShardsUrl ?? "";
  const limitValue = Number(root.dataset.rankingLimit);
  const limit = Number.isSafeInteger(limitValue) && limitValue > 0 && limitValue <= 50 ? limitValue : 30;
  if (!list || !status) return;

  let period = readInitialPeriod();
  let displayedRange = "";
  let displayedRanking: ResourceRanking | undefined;
  let runToken = 0;
  let observer: IntersectionObserver | undefined;
  const rows = new Map<string, HTMLAnchorElement>();
  const navigation = setupListNavigation(list, compact ? "ranking-home" : "ranking", (id) => {
    const row = rows.get(id);
    return row?.parentElement === list ? row : null;
  }, undefined, () => displayedRanking);
  const captureRanking = (event: MouseEvent) => {
    if (event.defaultPrevented || (event.button !== 0 && event.button !== 1)) return;
    const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("[data-ranking-resource-id]") : null;
    if (!anchor) return;
    const items = [...list.querySelectorAll<HTMLAnchorElement>("[data-ranking-resource-id]")].map((link) => {
      const href = new URL(link.href);
      href.searchParams.delete("list");
      return { id: link.dataset.rankingResourceId!, href: href.pathname + href.search + href.hash };
    });
    navigation.capturePosition(anchor, anchor.dataset.rankingResourceId, items);
  };
  list.addEventListener("click", captureRanking);
  list.addEventListener("auxclick", captureRanking);

  for (const button of periodButtons) {
    button.addEventListener("click", () => {
      const next = button.dataset.rankingPeriod;
      if (next !== "7d" && next !== "all") return;
      if (period === next) return;
      period = next;
      const url = new URL(window.location.href);
      if (period === "7d") url.searchParams.delete("period"); else url.searchParams.set("period", period);
      window.history.replaceState({ ...history.state }, "", url);
      void run();
    });
  }
  retry?.addEventListener("click", () => {
    const hadFocus = document.activeElement === retry;
    void run();
    if (hadFocus) status.focus({ preventScroll: true });
  });

  updatePeriodButtons();
  if (!client.enabled) {
    if (compact) root.hidden = true;
    else {
      for (const button of periodButtons) button.disabled = true;
      showMessage("热榜暂时不可用。");
    }
    return;
  }
  if (compact && !navigation.returnPosition && "IntersectionObserver" in window) {
    observer = new IntersectionObserver((entries) => {
      if (observer && !signal.aborted && entries.some((entry) => entry.isIntersecting)) void run();
    });
    observer.observe(root);
    signal.addEventListener("abort", () => observer?.disconnect(), { once: true });
  } else {
    const snapshot = navigation.returnPosition?.snapshot as ResourceRanking | undefined;
    await run(snapshot);
  }

  async function run(snapshot?: ResourceRanking): Promise<void> {
    observer?.disconnect();
    observer = undefined;
    const token = ++runToken;
    root.hidden = false;
    list!.setAttribute("aria-busy", "true");
    status!.textContent = displayedRange ? `正在获取热榜，暂显示${displayedRange}。` : "正在获取热榜…";
    if (retry) retry.hidden = true;
    updatePeriodButtons();
    try {
      const ranking = snapshot ?? await client.getResourceRanking(period, limit);
      if (!ranking) throw new Error("ranking request unavailable");
      const cards = await loadCards(ranking.entries.map((entry) => entry.resourceId));
      if (signal.aborted || token !== runToken) return;
      const mapped = mapResourceRankingEntries(cards, ranking.entries);
      const top = mapped[0]?.views ?? 0;
      reconcileList(list!, mapped.map((row, index) => syncRow(row, index + 1, top)), (node) => node.dataset.rankingResourceId ?? "placeholder:" + node.dataset.rank);
      observeImages(list!);
      list!.removeAttribute("aria-busy");
      displayedRanking = ranking;
      displayedRange = mapped.length > 0 ? describeRange(ranking) : "";
      status!.textContent = displayedRange || (period === "7d" ? "近 7 天还没有浏览记录。" : "还没有浏览记录。");
      if (ranking.period !== period) {
        status!.textContent = `仍显示${displayedRange}，可重试获取${period === "7d" ? "近 7 天" : "累计"}热榜。`;
        if (retry) retry.hidden = false;
      }
      navigation.restore();
    } catch (error) {
      if (signal.aborted || token !== runToken) return;
      console.error("Ranking data failed", error);
      const hasRows = rows.size > 0 && list!.querySelector("[data-ranking-resource-id]");
      if (!hasRows) list!.replaceChildren();
      list!.removeAttribute("aria-busy");
      status!.textContent = hasRows ? `刷新失败，仍显示${displayedRange}。` : "热榜暂时不可用，请重试。";
      if (retry) retry.hidden = false;
    }
  }

  function showMessage(message: string): void {
    list!.replaceChildren();
    list!.removeAttribute("aria-busy");
    status!.textContent = message;
  }

  // One row node per resource for this list, so a period switch moves the rows
  // that stay (and keeps their loaded thumbnails) instead of rebuilding them.
  function syncRow(row: ResourceRankingRow, rank: number, top: number): HTMLAnchorElement {
    const link = rows.get(row.resourceId) ?? createRankingRow(row, compact);
    rows.set(row.resourceId, link);
    link.dataset.rank = String(rank);
    link.style.setProperty("--share", String(top > 0 ? Math.max(.04, row.views / top) : 0));
    link.querySelector<HTMLElement>(".ranking-position")!.textContent = String(rank);
    link.querySelector<HTMLElement>("[data-ranking-views]")!.textContent = formatCompactStatsCount(row.views);
    link.querySelector<HTMLElement>(".ranking-stats small")!.dataset.uiKey = row.views === 1 ? "ranking.view" : "ranking.views";
    const downloads = link.querySelector<HTMLElement>("[data-ranking-downloads]")!;
    downloads.textContent = row.downloads > 0 ? "下载 " + formatCompactStatsCount(row.downloads) : "";
    downloads.hidden = row.downloads <= 0;
    const context = GAME_CONFIG[row.game].displayName + " · " + row.categoryLabel;
    const downloadLabel = row.downloads > 0 ? `，下载 ${formatStatsCount(row.downloads)} 次` : "";
    link.setAttribute("aria-label", `第 ${rank} 名 ${row.displayTitle}，${context}，${formatStatsCount(row.views)} 次浏览${downloadLabel}`);
    return link;
  }

  function readInitialPeriod(): ResourceRankingPeriod {
    return new URLSearchParams(window.location.search).get("period") === "all" ? "all" : "7d";
  }

  function updatePeriodButtons(): void {
    for (const button of periodButtons) button.setAttribute("aria-pressed", String(button.dataset.rankingPeriod === period));
    if (periodLink) {
      const href = new URL(periodLink.href);
      if (period === "all") href.searchParams.set("period", "all");
      else href.searchParams.delete("period");
      periodLink.href = href.href;
    }
  }

  async function loadCards(resourceIds: readonly string[]): Promise<PublicRankingCard[]> {
    const keys = [...new Set(resourceIds.filter(isValidResourceId).map(rankingShardKey))];
    const loaded = await Promise.all(keys.map((key) => loadShard(shardsUrl + key + ".json")));
    return loaded.flat();
  }
}

function loadShard(url: string): Promise<PublicRankingCard[]> {
  const existing = shards.get(url);
  if (existing) return existing;
  const request = fetch(url, { credentials: "omit" }).then(async (response) => {
    if (!response.ok) throw new Error(`Ranking shard failed with ${response.status}`);
    const values = await response.json() as unknown;
    return Array.isArray(values) ? values.filter(isRankingCard) : [];
  });
  shards.set(url, request);
  request.catch(() => { if (shards.get(url) === request) shards.delete(url); });
  return request;
}

function describeRange(ranking: ResourceRanking): string {
  const end = formatDay(ranking.date);
  if (ranking.period === "all") return end ? `累计浏览量，统计到${end}` : "累计浏览量";
  const start = ranking.startDate ? formatDay(ranking.startDate) : undefined;
  return start && end ? `${start}至${end}的浏览量` : "近 7 天浏览量";
}

function formatDay(value: string): string | undefined {
  const match = /^\d{4}-(\d{2})-(\d{2})$/u.exec(value);
  return match ? `${Number(match[1])}月${Number(match[2])}日` : undefined;
}

function createRankingRow(row: ResourceRankingRow, compact: boolean): HTMLAnchorElement {
  const link = document.createElement("a");
  link.className = "ranking-item";
  link.href = resolveSitePath(row.route);
  link.dataset.rankingResourceId = row.resourceId;

  const position = document.createElement("span");
  position.className = "ranking-position";
  position.setAttribute("aria-hidden", "true");

  const thumb = document.createElement("span");
  thumb.className = "ranking-thumb";
  if (row.image) {
    const image = document.createElement("img");
    image.dataset.viewportSrc = row.image.url;
    image.alt = resourceImageAlt(row);
    if (row.image.width) image.width = row.image.width;
    if (row.image.height) image.height = row.image.height;
    image.loading = "lazy";
    image.decoding = "async";
    if (row.fallback?.url) {
      image.dataset.fallbackSrc = row.fallback.url;
      if (row.fallback.width) image.dataset.fallbackWidth = String(row.fallback.width);
      if (row.fallback.height) image.dataset.fallbackHeight = String(row.fallback.height);
    }
    thumb.append(image);
    const unavailable = document.createElement("span");
    unavailable.className = "ranking-thumb-unavailable";
    unavailable.textContent = "暂无图片";
    thumb.append(unavailable);
  } else {
    thumb.textContent = "暂无图片";
  }

  const copy = document.createElement("div");
  copy.className = "ranking-copy";
  const title = document.createElement(compact ? "h3" : "h2");
  title.className = "ranking-title";
  title.textContent = row.displayTitle;
  copy.append(title);
  if (row.artist) {
    const artist = document.createElement("p");
    artist.textContent = row.artist;
    copy.append(artist);
  }
  const context = document.createElement("span");
  context.className = "ranking-context";
  context.textContent = GAME_CONFIG[row.game].displayName + " · " + row.categoryLabel;
  copy.append(context);

  const stats = document.createElement("span");
  stats.className = "ranking-stats";
  stats.setAttribute("aria-hidden", "true");
  const views = document.createElement("strong");
  views.dataset.rankingViews = "";
  const label = document.createElement("small");
  label.textContent = "次浏览";
  const downloads = document.createElement("small");
  downloads.className = "ranking-downloads";
  downloads.dataset.rankingDownloads = "";
  stats.append(views, label, downloads);

  link.append(position, thumb, copy, stats);
  return link;
}

function isRankingCard(value: unknown): value is PublicRankingCard {
  if (!isRecord(value) || !isValidResourceId(value.resourceId) || typeof value.route !== "string" || typeof value.displayTitle !== "string" || typeof value.categoryLabel !== "string" || typeof value.resourceType !== "string" || typeof value.game !== "string" || !isKnownGame(value.game)) return false;
  if (value.artist !== undefined && typeof value.artist !== "string") return false;
  return isRankingImage(value.image) && isRankingImage(value.fallback);
}

function isRankingImage(value: unknown): boolean {
  if (value === null) return true;
  if (!isRecord(value) || typeof value.url !== "string") return false;
  return (value.width === undefined || typeof value.width === "number") && (value.height === undefined || typeof value.height === "number");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function resolveSitePath(route: string): string {
  const base = document.documentElement.dataset.basePath ?? "/";
  return sitePath(route, base);
}
