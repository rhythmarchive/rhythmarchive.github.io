import { titleLang } from "../lib/format";
import { observeImage } from "./viewport-images";
import { animateCards, captureCards } from "./motion";
import { cardContextParts, type CardViewModel } from "../lib/card-view-model";
import { imageRatio } from "../lib/card-frame";
import { appendResourceViews } from "../lib/stats-client";
import { sitePath } from "../lib/url";
import { resourceImageAlt } from "../lib/format";

type CardRenderOptions = {
  basePath: string;
  index: number;
  isSelected: boolean;
  browse?: boolean;
  selectable?: boolean;
  showViews?: boolean;
  sizes?: string;
};

export function renderResourceCard(view: CardViewModel, options: CardRenderOptions): HTMLElement {
  const article = document.createElement("article");
  article.className = `resource-card${options.isSelected ? " is-selected" : ""}`;
  if (options.browse) article.dataset.browseCard = "";
  article.dataset.resourceCard = "";
  article.dataset.resourceId = view.resourceId;
  article.dataset.game = view.game;
  article.dataset.resourceType = view.resourceType;

  const select = document.createElement("button");
  select.className = "resource-select";
  select.type = "button";
  select.dataset.selectResource = view.resourceId;
  select.setAttribute("aria-pressed", String(options.isSelected));
  select.setAttribute("aria-label", `${options.isSelected ? "取消选择" : "选择"} ${view.displayTitle}`);
  const check = document.createElement("span");
  check.setAttribute("aria-hidden", "true");
  check.textContent = "✓";
  select.append(check);
  if (options.selectable !== false) article.append(select);

  const anchor = document.createElement("a");
  anchor.className = "resource-card-link";
  anchor.href = sitePath(view.route, options.basePath);
  const media = document.createElement("div");
  media.className = "resource-card-media";
  const { primary, fallback, srcset } = view.preview;
  if (primary) {
    const image = document.createElement("img");
    image.dataset.viewportSrc = primary.url;
    image.alt = resourceImageAlt(view);
    const width = primary.width ?? fallback?.width;
    const height = primary.height ?? fallback?.height;
    if (width) image.width = width;
    if (height) image.height = height;
    const ratio = imageRatio({ width, height });
    if (ratio) media.style.setProperty("--r", String(Number(ratio.toFixed(4))));
    image.loading = options.index < 6 ? "eager" : "lazy";
    image.decoding = "async";
    if (srcset) image.dataset.viewportSrcset = srcset;
    if (fallback?.url) {
      image.dataset.fallbackSrc = fallback.url;
      if (fallback.width) image.dataset.fallbackWidth = String(fallback.width);
      if (fallback.height) image.dataset.fallbackHeight = String(fallback.height);
    }
    image.sizes = options.sizes ?? "(max-width: 640px) 50vw, (max-width: 1280px) 20vw, 210px";
    observeImage(image);
    media.append(image);
  } else {
    const placeholder = document.createElement("div");
    placeholder.className = "resource-card-placeholder";
    placeholder.textContent = "图片暂不可用";
    media.append(placeholder);
  }

  const body = document.createElement("div");
  body.className = "resource-card-body";
  const title = document.createElement("h3");
  title.textContent = view.displayTitle;
  const lang = titleLang(view.displayTitle);
  if (lang) title.lang = lang;
  body.append(title);
  if (view.artist) {
    const artist = document.createElement("p");
    artist.className = "resource-card-artist";
    artist.textContent = view.artist;
    body.append(artist);
  }
  if (view.subtitle) {
    const subtitle = document.createElement("p");
    subtitle.className = "resource-card-subtitle";
    subtitle.textContent = view.subtitle;
    body.append(subtitle);
  }
  const showViews = options.showViews !== false && Boolean(document.documentElement.dataset.statsApiUrl);
  if (view.context || view.labels.length || showViews) {
    const footer = document.createElement("div");
    footer.className = "resource-card-footer";
    if (view.context || view.labels.length) {
      const metadata = document.createElement("div");
      metadata.className = "resource-card-metadata";
      if (view.context) {
        const context = document.createElement("span");
        context.className = "resource-card-context";
        const parts = cardContextParts(view.context);
        if (parts.length === 1) context.textContent = view.context;
        else for (const part of parts) {
          const segment = document.createElement("span");
          segment.textContent = part;
          context.append(segment);
        }
        metadata.append(context);
      }
      if (view.labels.length) {
        const labels = document.createElement("div");
        labels.className = "resource-card-labels";
        for (const label of view.labels) {
          const badge = document.createElement("span");
          badge.className = "resource-card-variant";
          badge.textContent = label;
          labels.append(badge);
        }
        metadata.append(labels);
      }
      footer.append(metadata);
    }
    if (showViews) appendResourceViews(footer);
    body.append(footer);
  }
  anchor.append(media, body);
  article.append(anchor);
  return article;
}

// Keep common cards (and their loaded images/focus) when filtering or appending.
// The cache contains at most the current rendered batch, never the whole catalog.
export function createCardReconciler(grid: HTMLElement) {
  let views = new Map<string, string>();
  return (next: CardViewModel[], options: Omit<CardRenderOptions, "index" | "isSelected">): void => {
    const animate = views.size > 0 && !grid.closest('[aria-busy="true"]');
    const before = animate ? captureCards(grid) : new Map<HTMLElement, DOMRect>();
    const cards = new Map([...grid.querySelectorAll<HTMLElement>(":scope > [data-resource-card]")].map((card) => [card.dataset.resourceId, card]));
    const signatures = new Map<string, string>();
    const nodes = next.map((view, index) => {
      const signature = JSON.stringify(view);
      signatures.set(view.resourceId, signature);
      const existing = cards.get(view.resourceId);
      if (existing && (views.get(view.resourceId) === signature || !views.has(view.resourceId) && matchesServerCard(existing, view, options.basePath))) return existing;
      return renderResourceCard(view, { ...options, index, isSelected: false });
    });
    const retained = new Set(nodes);
    for (const card of cards.values()) if (!retained.has(card)) card.remove();
    nodes.forEach((node, index) => { if (grid.children[index] !== node) grid.insertBefore(node, grid.children[index] ?? null); });
    if (animate) animateCards(grid, before, new Set(nodes.filter((node) => !cards.has(node.dataset.resourceId))));
    views = signatures;
  };
}

export function focusAppendedCard(grid: HTMLElement, index: number, trigger: HTMLButtonElement, cards?: string): void {
  const focus = document.activeElement;
  if (focus !== trigger && !(trigger.hidden && focus === document.body)) return;
  const items = cards ? grid.querySelectorAll(cards) : grid.children;
  items.item(index)?.querySelector<HTMLAnchorElement>(".resource-card-link")?.focus();
}

// Compare the original presentation, even if English loaded before the first filter.
function cardText(node: Element | null): string {
  return node?.getAttribute("data-card-source") ?? node?.textContent ?? "";
}

function matchesServerCard(card: HTMLElement, view: CardViewModel, base: string): boolean {
  const image = card.querySelector<HTMLImageElement>(".resource-card-media > img");
  const link = card.querySelector<HTMLAnchorElement>(".resource-card-link");
  if (!link) return false;
  const href = new URL(link.href); href.searchParams.delete("list");
  return href.pathname + href.search === sitePath(view.route, base)
    && card.querySelector("h3")?.textContent === view.displayTitle
    && (image?.dataset.viewportSrc ?? image?.getAttribute("src") ?? null) === (view.preview.primary?.url ?? null)
    && cardText(card.querySelector(".resource-card-subtitle")) === (view.subtitle ?? "")
    && cardText(card.querySelector(".resource-card-context")) === (view.context ?? "")
    && JSON.stringify([...card.querySelectorAll(".resource-card-variant")].map(cardText)) === JSON.stringify(view.labels);
}
