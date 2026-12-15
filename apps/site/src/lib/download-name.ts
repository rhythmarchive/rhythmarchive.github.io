import { GAME_CONFIG } from "./game-config";
import type { PublicDownload, PublicResource } from "./types";

const encode = new TextEncoder();
function clean(value: string): string {
  return value.replace(/[<>:"/\\|?*\u0000-\u001f]+/gu, " ").replace(/\s+/gu, " ").trim();
}

function fit(text: string, limit: number): string {
  if (encode.encode(text).length <= limit) return text;
  let result = "";
  for (const char of text) {
    limit -= encode.encode(char).length;
    if (limit < 0) break;
    result += char;
  }
  return result.trimEnd();
}

// Work on the new site projection, after Browse resolves localized titles.
// Catalog names still identify extracted files and Story Atlas scene keys.
export function namePublicDownloads(resource: PublicResource): void {
  const { game, resourceType, variants } = resource;
  if (!(game === "arcaea" && resourceType === "jacket" ||
    game === "rizline" || game === "paradigm-reboot" || game === "dynamix" || game === "infalsus")) return;
  const title = clean(resource.displayTitle);
  if (!title) return;
  const base = [GAME_CONFIG[game].displayName, title, resource.artist].filter(Boolean).join(" - ");
  for (const [index, variant] of variants.entries()) {
    const variantName = variants.length > 1
      ? variants.some(other => other !== variant && other.label === variant.label) ? `版本 ${index + 1}` : variant.label
      : "";
    const rename = (file: PublicDownload, version: string) => {
      const ext = file.downloadFilename.match(/\.[a-z0-9]+$/iu)?.[0];
      if (!ext) return;
      const label = fit(clean([variantName, version].filter(Boolean).join(" - ")), 70);
      const suffix = label ? ` - ${label}${ext}` : ext;
      file.downloadFilename = fit(clean(base), 230 - encode.encode(suffix).length) + suffix;
    };
    const originals = variant.originals ?? (variant.original ? [variant.original] : []);
    originals.forEach((file, i) => rename(file, originals.length > 1 ? `原图 ${i + 1}` : ""));
    if (variant.upscaled) rename(variant.upscaled, "超分版");
  }
  if (resource.original) resource.downloadFilename = resource.original.downloadFilename;
}
