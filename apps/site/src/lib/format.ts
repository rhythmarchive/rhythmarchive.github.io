import { CATEGORY_LABELS, GAME_CONFIG, type GameId, type ResourceTypeId } from "./game-config";

export function resourceImageAlt(resource: { game: string; resourceType: string; displayTitle: string }): string {
  const game = GAME_CONFIG[resource.game as GameId]?.displayName ?? resource.game;
  const category = CATEGORY_LABELS[resource.resourceType as ResourceTypeId] ?? resource.resourceType;
  return `${game} ${resource.displayTitle} · ${category}`;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("zh-CN").format(value);
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatImageDimensions(width?: number, height?: number): string | undefined {
  if (typeof width !== "number" || typeof height !== "number" || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) return undefined;
  return `${width} × ${height}`;
}

export function formatMetadataValue(value: string | number | boolean): string {
  if (typeof value === "boolean") return value ? "是" : "否";
  return String(value);
}

// Han-only titles are ambiguous; only opt in on an actual kana letter.
export function titleLang(text: string): "ja" | undefined {
  return /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) ? "ja" : undefined;
}
