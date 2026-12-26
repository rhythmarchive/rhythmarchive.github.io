export const MAX_BATCH_FILES = 30;
export const MAX_BATCH_BYTES = 300 * 1024 * 1024;
export const DOWNLOAD_CONCURRENCY = 3;

export function resultBatchLimitMessage(count: number): string | undefined {
  if (!Number.isSafeInteger(count) || count <= 0) return "没有符合条件的资源。";
  if (count > MAX_BATCH_FILES) return `当前匹配 ${count.toLocaleString("zh-CN")} 项，单次最多 ${MAX_BATCH_FILES} 项，请缩小筛选范围。`;
  return undefined;
}

import type { PublicDownload, PublicSearchImage } from "./types";

export type BatchResource = {
  batchNote?: string;
  category?: string;
  resourceType?: string;
  resourceId: string;
  route: string;
  displayTitle: string;
  preview: { small: PublicSearchImage | null; medium: PublicSearchImage | null; large: PublicSearchImage | null };
  original?: PublicDownload;
  upscaled?: PublicDownload;
  hasUpscaled?: boolean;
};

export function cardFavoriteCategory(
  resource: Pick<BatchResource, "category" | "resourceType">,
  galleryCategory: string | undefined,
  isBrowse: boolean,
): string | undefined {
  // Browse can mix Phigros April Fools art into jackets. Ordinary galleries
  // already have canonical slugs, e.g. story-cg includes story-texture.
  return resource.category ?? (isBrowse ? resource.resourceType : undefined) ?? galleryCategory;
}

export type BatchSelectionToggleResult = {
  selected: string[];
  changed: boolean;
  limited: boolean;
};

export function toggleBatchSelection(selected: readonly string[], resourceId: string, maxSelected = MAX_BATCH_FILES): BatchSelectionToggleResult {
  const next = [...new Set(selected)];
  const index = next.indexOf(resourceId);
  if (index >= 0) {
    next.splice(index, 1);
    return { selected: next, changed: true, limited: false };
  }
  if (next.length >= maxSelected) return { selected: next, changed: false, limited: true };
  next.push(resourceId);
  return { selected: next, changed: true, limited: false };
}

export function uniqueZipFilename(used: Set<string>, filename: string): string {
  const normalized = filename.replace(/[<>:"/\\|?*\u0000-\u001f]+/gu, "_").trim();
  const safe = (normalized && !/^\.+$/u.test(normalized) ? normalized : "resource.bin").slice(0, 240) || "resource.bin";
  if (!used.has(safe)) {
    used.add(safe);
    return safe;
  }
  const dot = safe.lastIndexOf(".");
  const base = dot > 0 ? safe.slice(0, dot) : safe;
  const extension = dot > 0 ? safe.slice(dot) : "";
  let index = 2;
  while (used.has(`${base} (${index})${extension}`)) index += 1;
  const result = `${base} (${index})${extension}`;
  used.add(result);
  return result;
}
