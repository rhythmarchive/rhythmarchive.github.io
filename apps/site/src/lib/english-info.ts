import { englishGamePrefix, months } from "./interface-english";

// Stable keys for page copy. Links, game names and license texts stay in the
// original markup. Keys on either side of a link translate separate text nodes.
export const keys: Record<string, string> = {
  "info.missing": "Page not found",
  "info.missingHelp": "This link may be out of date. Try searching for artwork or browsing the games.",
  "info.search": "Search artwork",
  "info.games": "Browse games",
  "info.home": "Home",

  "info.feedback": "Feedback",
  "info.feedbackHelp": "If an item is incorrect or won’t download, select “Report issue” on its page. For site issues and suggestions, leave a comment here.",
  "info.comment": "Leave a comment",
  "info.commentHelp": "You need a GitHub account to post a public comment. You can also use",
  "info.bilibili": "Bilibili",
  "info.commentAfter": "to report missing items or make suggestions.",
  "info.contact": "Other ways to reach us",
  "info.discussions": "GitHub Discussions",
  "info.message": "Message us on Bilibili",

  "info.updates": "Updates",
  "info.game": "Game",
  "info.type": "Type",
  "info.allGames": "All games",
  "info.clear": "Reset filters",
  "info.noUpdates": "No updates yet.",
  "info.noMatches": "No updates match your filters.",
  "info.more": "Load more",
  "info.back": "Back to updates",
  "info.updated": "Items in this update",
  "info.unavailable": "None of the items in this update are currently available.",

  "info.license": "Source code and licenses",
  "info.sourceTerms": "You may redistribute and modify the source code under the GNU AGPL version 3 (AGPL-3.0-only). The code comes with no warranty.",
  "info.source": "View the site’s source code",
  "info.rightsBefore": "For the scope of permissions covering the resource database, brand assets and online services, see the ",
  "info.rights": "rights notice",
  "info.rightsAfter": ".",
  "info.copyright": "Games and copyright",
  "info.gamesBefore": "This archive features",
  "info.separator": ", ",
  "info.lastSeparator": " and ",
  "info.gamesAfter": "with information and assets from each game. Rhythm Archive is an independent, unofficial fan project with no official affiliation with these games’ developers, publishers or operators. Copyright in the games and their assets belongs to the respective rights holders.",
  "info.licenseTexts": "License texts",
  "info.agpl": "GNU AGPL version 3",
  "info.dependencySource": "View source code",

  "info.privacy": "Privacy notice",
  "info.privacyIntro": "You can browse and download items without an account. We use site statistics to maintain the download service and rank popular items.",
  "info.traffic": "Visits and downloads",
  "info.analytics": "Your browser uses a random ID to avoid counting visits, views and downloads more than once. The ID changes each day (Beijing time). We record the item ID, download source, file size and whether the source changed. To limit request rates, the server uses a short-lived hash of your network address. We keep rate limit records for about a day, daily totals for about 35 days and cumulative counts over the long term.",
  "info.routing": "When you use automatic source selection, your browser sends us the total size in bytes of files available from both sources. The service chooses a preferred source based on your network region as determined by Cloudflare and RainYun’s remaining data allowance. The request contains no item links or visitor ID. The selection service does not store region records.",
  "info.failures": "If a download fails, your browser may report the item ID and error type. We keep error reports for up to seven days to troubleshoot problems. Cloudflare or RainYun serves the files. When you visit the site or request a file, the relevant provider receives necessary request information such as your network address.",
  "info.feedbackPrivacy": "Feedback and reminders",
  "info.retention": "When you report an issue, the maintainers receive your description and details about the item. We keep feedback records on the site for up to seven days. There is no fixed deletion schedule for notes included with update reminders or emails already sent. Please omit account credentials, contact details and other sensitive information.",
  "info.providers": "We may use Cloudflare Turnstile to verify form submissions. Resend sends emails, and GitHub Pages hosts this site. Public comments use Giscus and GitHub Discussions. Others can see your comments and the associated GitHub account information.",
  "info.records": "Records you can manage",
  "info.saved": "Up to six searches you submit are saved in this tab only. You can clear them in the search box. Your saved groups, the history of your last 100 image or resource downloads and any imported records stay in this browser only. You are responsible for keeping your exported files safe.",
  "info.local": "This browser stores the games you follow, saved items, browsing history, achievements and interface preferences. When you sync achievement rankings or submit update reminders, the site uses persistent IDs separate from the IDs used for daily visit statistics. To prevent duplicate entries, the server keeps achievement IDs, ID hashes and unlock rankings.",
  "info.clearing": "You can clear this site’s data in your browser settings. This removes local records and IDs, and you may no longer be able to recover your previous rankings. It does not delete feedback you’ve submitted, public comments or totals on the server. For questions about these records, visit ",
  "info.contactAfter": ". Please keep personal information out of public comments.",
};

export const labels: Record<string, string> = {
  "页面不存在": keys["info.missing"]!,
  "意见反馈": keys["info.feedback"]!,
  "更新记录": keys["info.updates"]!,
  "源代码与许可": keys["info.license"]!,
  "隐私说明": keys["info.privacy"]!,
  "放飞纸飞机": "Launch a paper airplane",
  "留言区": "Comments",
  "正在加载留言区…": "Loading comments…",
  "留言区加载失败。可以重试，或前往 GitHub 讨论区。": "Comments couldn’t load. Try again or visit GitHub Discussions.",
  "按游戏筛选": "Filter by game",
  "按资源类型筛选": "Filter by type",
  "更新记录列表": "Update history",
  "没有找到这类更新": keys["info.noMatches"]!,
  "暂无更新记录。": keys["info.noUpdates"]!,
  "本次更新的资源类型": "Types in this update",
  "本次更新的资源": keys["info.updated"]!,
  "暂无预览": "No preview",
};

export const controls = [
  "[data-paper-plane]", "[data-giscus-container]", "[data-giscus-status]", "[data-giscus-retry]", "iframe.giscus-frame",
  "[data-update-game]", "[data-update-type]", "[data-update-type] option", "[data-update-status]", ".updates-timeline",
  ".update-card-date time", ".update-card-meta", ".update-card-types li", ".update-preview-type", ".update-preview-placeholder",
  "[data-update-preview]", ".update-detail-head p", ".update-detail-head time", ".update-detail-categories",
  ".update-detail-categories a", "[data-update-detail-root]", "[data-update-detail-status]",
];


// The archive has already selected the civil day in Beijing time.
function calendarDay(value: string): string | undefined {
  const date = /^(\d{4})\/(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])$/u.exec(value);
  if (date) return Number(date[3]) + " " + months[Number(date[2]) - 1] + " " + date[1];
}

export function format(value: string): string | undefined {
  const count = /^(共|更新|· 更新|本批共) (\d{1,3}(?:,\d{3})*|\d+) (批更新|项)$/u.exec(value);
  if (count) {
    const [, prefix, number, unit] = count;
    if (prefix === "共") return unit === "批更新" ? number + (number === "1" ? " update" : " updates") : undefined;
    if (unit !== "项") return undefined;
    const items = number + (number === "1" ? " item" : " items");
    if (prefix === "本批共") return items + " in total";
    return (prefix === "· 更新" ? "· " : "") + items + " updated";
  }
  const day = calendarDay(value);
  if (day) return day;
  const title = /^(.+) 更新记录（(\d{4}\/\d{2}\/\d{2}) (\d{2}:\d{2})）$/u.exec(value);
  if (title) {
    const date = calendarDay(title[2]!);
    if (date) return englishGamePrefix(title[1]!) + " update (" + date + ", " + title[3] + " Beijing time)";
  }
  return undefined;
}

// Preview labels combine an opaque, possibly multilingual title with a type.
export function formatPreview(value: string, label: (text: string) => string | undefined): string | undefined {
  const separator = value.lastIndexOf(" · ");
  if (separator > 0) {
    const type = label(value.slice(separator + 3));
    if (type) return value.slice(0, separator + 3) + type;
  }
  return undefined;
}
