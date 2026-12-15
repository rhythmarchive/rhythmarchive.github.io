import { formatCount } from "./format";
import { publicContentVersion } from "./game-index";
import type { PublicUpdate, PublicUpdateItem } from "./types";

import { archiveDate as dateFormat, archiveTime as timeFormat } from "./format-date";

export const updatePageSize = 20;

interface UpdateCardOptions {
  compact?: boolean;
  type?: string;
  detailQuery?: string;
  timeline?: { dayStart: boolean; clock: string };
}

export function formatUpdateDate(value: string): string {
  return dateFormat.format(new Date(value));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/gu, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

function pickPreviews(items: readonly PublicUpdateItem[], limit: number): PublicUpdateItem[] {
  // Give each available type a representative before filling the strip with more of the same type.
  const firstByCategory = new Map<string, PublicUpdateItem>();
  for (const item of items) {
    const first = firstByCategory.get(item.category);
    if (!first || (!first.image && item.image)) firstByCategory.set(item.category, item);
  }
  const representatives = [...firstByCategory.values()];
  const selected = new Set(representatives);
  return [...representatives, ...items.filter((item) => !selected.has(item))].slice(0, limit);
}

// Keep category insertion order even when its first image occurs late in
// the batch. The timeline still uses the original counts, not this slice.
export function timelineUpdate(update: PublicUpdate): PublicUpdate {
  const byType = new Map<string, PublicUpdateItem[]>();
  for (const item of update.items) {
    const items = byType.get(item.category) ?? [];
    items.push(item);
    byType.set(item.category, items);
  }
  const keep = new Set<PublicUpdateItem>();
  for (const items of byType.values()) {
    for (const item of pickPreviews(items, 4)) keep.add(item);
  }
  return { ...update, items: update.items.filter((item) => keep.has(item)) };
}

function renderPreview(item: PublicUpdateItem, updateId: string, sitePath: (path: string) => string, showCategory: boolean): string {
  const title = escapeHtml(item.displayTitle);
  const category = escapeHtml(item.categoryLabel);
  const fallback = item.fallback ? ` data-fallback-src="${escapeHtml(item.fallback.url)}"` : "";
  const dimensions = item.image?.width && item.image.height ? ` width="${item.image.width}" height="${item.image.height}"` : "";
  const image = item.image
    ? `<img data-viewport-src="${escapeHtml(item.image.url)}"${fallback}${dimensions} alt="" loading="lazy" decoding="async"><noscript><img src="${escapeHtml(item.image.url)}"${dimensions} alt="" loading="lazy"></noscript>`
    : "";

  return `<a class="update-preview" href="${escapeHtml(sitePath(item.route))}" data-update-preview="${escapeHtml(`${updateId}/${item.resourceId}`)}" aria-label="${title} · ${category}">
    <span class="update-preview-media">${image}<span class="update-preview-placeholder" aria-hidden="true">暂无预览</span></span>
    <span class="update-preview-caption">${title}</span>
    ${showCategory ? `<span class="update-preview-type">${category}</span>` : ""}
  </a>`;
}

export function renderTimelineCards(
  updates: readonly PublicUpdate[],
  start: number,
  end: number,
  sitePath: (path: string) => string,
  { type = "", detailQuery = "" } = {},
): string {
  const dates = updates.map((update) => formatUpdateDate(update.publishedAt));
  return updates.slice(start, end).map((update, offset) => {
    const index = start + offset;
    const dayStart = dates[index - 1] !== dates[index];
    const sharedDay = !dayStart || dates[index + 1] === dates[index];
    const clock = sharedDay ? timeFormat.format(new Date(update.publishedAt)) : "";
    return renderUpdateCard(update, sitePath, { type, detailQuery, timeline: { dayStart, clock } });
  }).join("");
}

export function renderUpdateCard(
  update: PublicUpdate,
  sitePath: (path: string) => string,
  { compact = false, type = "", detailQuery = "", timeline }: UpdateCardOptions = {},
): string {
  const titleLevel = compact ? "h3" : "h2";
  const items = type ? update.items.filter((item) => item.category === type) : update.items;
  const categories = type ? update.categories.filter((category) => category.slug === type) : update.categories;
  const previews = pickPreviews(items, compact ? 2 : 4);
  const id = escapeHtml(update.id);
  const detailUrl = escapeHtml(sitePath("/updates/" + encodeURIComponent(update.id) + "/") + detailQuery);
  const version = publicContentVersion(update.contentVersion);
  const count = formatCount(update.availableItemCount);
  const batchSummary = type ? "本批共 " + count + " 项" : "更新 " + count + " 项";
  const categorySummary = categories.map((category) => `<li>${escapeHtml(category.label)} <b>${formatCount(category.count)}</b></li>`).join("");
  const position = timeline ? ` data-day-start="${timeline.dayStart}"` : "";
  const clock = timeline?.clock ? `<span class="update-card-clock">${timeline.clock}</span>` : "";
  const date = `<p class="update-card-date" id="update-date-${id}"><time datetime="${escapeHtml(update.publishedAt)}">${formatUpdateDate(update.publishedAt)}</time>${clock}</p>`;

  return `<article class="update-card${compact ? " update-card-compact" : ""}" data-update-card data-update-id="${id}" data-game="${escapeHtml(update.game)}" data-preview-count="${previews.length}"${position}>
    ${timeline ? date : ""}
    <div class="update-card-heading">
      ${timeline ? "" : date}
      <${titleLevel} class="update-card-title"><a href="${detailUrl}" data-update-batch-link aria-describedby="update-date-${id} update-types-${id}">${escapeHtml(update.displayName)}${version ? ` <span class="update-version">${escapeHtml(version)}</span>` : ""}</a></${titleLevel}>
      <p class="update-card-meta">${batchSummary}</p>
      <ul class="update-card-types" id="update-types-${id}">${categorySummary}</ul>
    </div>
    ${previews.length ? `<div class="update-card-previews">${previews.map((item) => renderPreview(item, update.id, sitePath, categories.length > 1)).join("")}</div>` : ""}
  </article>`;
}
