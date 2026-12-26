import type { PublicDownload } from "./types";
import { MAX_BATCH_BYTES, MAX_BATCH_FILES } from "./batch";

export function shareImageUrl(current: string, variantId?: string): string {
  const url = new URL(current);
  url.search = "";
  url.hash = "";
  if (variantId) url.searchParams.set("variant", variantId);
  return url.href;
}

export function selectionInfo(files: readonly (PublicDownload | undefined)[]) {
  const bytes = files.reduce((sum, file) => sum + (file?.sizeBytes ?? 0), 0);
  const unavailable = files.some(file => !file || !Number.isSafeInteger(file.sizeBytes) || file.sizeBytes < 1);
  const error = unavailable ? "部分图片没有可下载的版本。"
    : files.length > MAX_BATCH_FILES ? `单次最多选择 ${MAX_BATCH_FILES} 张图片。`
    : bytes > MAX_BATCH_BYTES ? `总大小超过 ${MAX_BATCH_BYTES / 1048576} MiB，请减少选择。` : "";
  return { bytes, error, canDownload: !error && files.length > 0 };
}

export function clampOffset(delta: number, size: number, scale: number) {
  const limit = Math.max(0, size * (scale - 1) / 2);
  return Math.max(-limit, Math.min(limit, delta));
}
