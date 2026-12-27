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

export function uniqueZipFilename(usedKeys: Set<string>, filename: string): string {
  const safe = filename.replace(/[<>:"/\\|?*\u0000-\u001f]+/gu, "_").trim().replace(/[. ]+$/u, "") || "resource.bin";
  const dot = safe.lastIndexOf(".");
  for (let index = 1; ; index++) {
    const suffix = index === 1 ? "" : " (" + index + ")";
    const limit = 240 - suffix.length;
    // Reserve space for at least one complete character, including a surrogate pair.
    const extension = dot > 0 && safe.length - dot <= limit - 2 ? safe.slice(dot) : "";
    const base = extension ? safe.slice(0, dot) : safe;
    const stem = base.slice(0, limit - extension.length).replace(/[\uD800-\uDBFF]$/u, "");
    const result = (stem + suffix + extension).replace(/[. ]+$/u, "") || "resource.bin";
    // Keep the published spelling, but compare as a case-insensitive extractor would.
    const key = result.normalize("NFC").toUpperCase();
    if (usedKeys.has(key)) continue;
    usedKeys.add(key);
    return result;
  }
}
