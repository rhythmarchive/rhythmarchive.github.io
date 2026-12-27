import { archiveDate } from "./format-date";
import { CATEGORY_LABELS, GAME_CONFIG, type GameId, type ResourceTypeId } from "./game-config";
import type { LibraryEntry } from "./local-library";

// A read-only, self-contained document. Imported labels are untrusted; emit
// them only as escaped text. Only the site's configured canonical root supplies
// links, and these contain neither navigation context nor search parameters.
function escape(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function offlineFavorites(favorites: LibraryEntry[], resourceRoot: string, translate?: (value: string) => string | undefined, locale: "en" | "ja" = "en"): string {
  const base = new URL(resourceRoot);
  if (!["https:", "http:"].includes(base.protocol) || base.username || base.password ||
      base.search || base.hash || !base.pathname.endsWith("/r/")) throw new Error("Invalid resource root");
  const japanese = translate && locale === "ja";
  const english = translate && locale === "en";
  const titleText = japanese ? "オフラインのお気に入り" : english ? "Saved items" : "离线收藏清单";
  const date = (at: number) => {
    const value = archiveDate.format(at);
    return translate?.(value) ?? value;
  };
  const rows = favorites.map(({ id, title, game, category, group, at }) => {
    if (!/^[a-zA-Z0-9_-]{1,100}$/u.test(id)) throw new Error("Invalid resource ID");
    const config = GAME_CONFIG[game as GameId];
    const gameName = (english ? config?.englishName : undefined) ?? config?.displayName ?? game;
    const type = Object.hasOwn(CATEGORY_LABELS, category) ? CATEGORY_LABELS[category as ResourceTypeId] : category;
    return `<li><a href="${escape(new URL(id + "/", base).href)}" rel="noreferrer"><bdi>${escape(title || id)}</bdi></a>
      <span>${escape(gameName)} · ${escape(translate?.(type) ?? type)} · <bdi>${escape(group || (japanese ? "未分類" : english ? "Ungrouped" : "未分组"))}</bdi></span>
      <time>${escape(date(at))}</time></li>`;
  });
  return `<!doctype html>
<html lang="${translate ? locale : "zh-CN"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titleText} | Rhythm Archive</title>
<style>
:root { color-scheme: light dark; font: 16px/1.6 system-ui, sans-serif; }
body { max-width: 60rem; margin: 2rem auto; padding: 0 1rem; overflow-wrap: anywhere; }
h1 { font-size: 1.65rem; margin: .35rem 0; }
p, span, time { font-size: .875rem; }
ol { padding: 0; list-style: none; }
li { display: grid; gap: 4px 1rem; padding: .8rem 0; border-top: 1px solid #8899aa66; break-inside: avoid; }
a { font-weight: 600; text-underline-offset: .2em; }
@media (min-width: 42rem) { li { grid-template-columns: 1.5fr 1fr auto; align-items: baseline; } }
</style>
</head>
<body>
<strong>Rhythm Archive</strong>
<h1>${titleText}</h1>
<p>${japanese ? `書き出し日：${escape(date(Date.now()))} · 全${rows.length}件。自動更新されません。オンラインでタイトルを選ぶと素材を開けます。` : english
    ? `Exported ${escape(date(Date.now()))} · ${rows.length} ${rows.length === 1 ? "item" : "items"}. This list won’t update automatically. Open a title while online to view it.`
    : `${archiveDate.format(Date.now())} 导出，共 ${rows.length} 项。清单不会自动更新，联网后可点击标题查看资源。`}</p>
<ol>${rows.join("\n")}</ol>
</body>
</html>`;
}
