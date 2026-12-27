import { englishControlLabel, englishResourceLabel, months } from "./interface-english";

// The shared shell, home page, game index and rankings. Never match arbitrary
// page copy or the resource title inside a ranking link.
export const controls = [
  ".back-to-top", "[data-card-notice]", "[data-card-favorite]", ".brand-mark", ".nav-game-list small", "[data-announcements-notice]", ".announcement-notice-title",
  "#site-announcements-title span", ".announcement-entry h2", ".announcement-entry h3", ".announcement-entry p", ".announcement-empty",
  ".announcement-history summary", "[data-announcements-history-content]", "[data-announcements-history-content] button",
  ".announcement-changelog-link", ".announcement-version-link", ".announcement-version-link .sr-only",
  ".site-footer-links", ".site-footer-links a", ".site-footer-social", ".site-footer-social-link",
  ".games-sort", ".games-library", ".games-library > h2", ".games-empty", ".catalog-game-overview > span",
  ".catalog-game-popover li small", "[data-following] time", "[data-following] [role=status]",
  "[data-arcaea-apk-state]", ".apk-version-tag", ".apk-card-meta dt", ".apk-card-meta dd",
  ".apk-download-button", ".apk-official-button", ".apk-card .sr-only", "[data-site-stats]", ".home-stats-panel p", ".home-stats-panel p > span",
  ".ranking-period-switch", "[data-ranking-status]", "[data-ranking-retry]", ".ranking-item",
  ".ranking-thumb", ".ranking-thumb-unavailable", ".ranking-context", ".ranking-stats small", "[data-ranking-views]",
  ".ranking-thumb img", ".resource-card-media img", "[data-detail-image]", "[data-lightbox-image]",
  ":is([data-library-grid], [data-search-results], [data-credits-grid]) .resource-card-context",
  ".resource-card-views", "[data-resource-views-value]", "[data-resource-views-description]",
  "[data-update-reminder-status]", "[data-update-reminder-submit]", "[data-update-reminder-game] option[value='']",
  "[data-update-reminder-form] label",
];

export const keys: Record<string, string> = {
  "nav.skip": "Skip to main content", "nav.home": "Home", "nav.games": "Games", "nav.browse": "Browse",
  "nav.library": "Library", "nav.feedback": "Feedback", "nav.updates": "Updates", "nav.awards": "Awards",
  "nav.allGames": "All games", "nav.rankings": "Rankings", "nav.privacy": "Privacy", "nav.license": "Source & license",
  "footer.tagline": "Rhythm game archive",
  "footer.notice": "This is an unofficial fan project, independent of the games’ developers, publishers and operators. All games and artwork belong to their respective rights holders.",
  "footer.dedication": "For rhythm game fans",
  "settings.language": "Language", "settings.title": "Settings",
  "settings.scope": "Game and artwork titles, credits and story text stay in their original language.",
  "settings.source": "For files with two sources, Auto uses file size and RainYun’s remaining quota in mainland China. Elsewhere, or when that information is unavailable, it prefers Cloudflare. The test checks connectivity only.",
  "home.heading": "Rhythm game art", "home.intro": "Find and download song covers, character art and story CGs.",
  "home.apk": "Arcaea APK", "home.verified": "Version verified by Rhythm Archive",
  "home.stats": "Site stats", "home.popular": "Popular artwork", "home.updates": "Recent updates",
  "ranking.view": "view", "ranking.views": "views",
  "ranking.title": "Most viewed", "ranking.description": "Ranked by views of each artwork’s detail page.",
  "reminder.title": "Request an update", "reminder.note": "Note (optional)",
  "reminder.description": "Let us know if a game has new content missing from the archive.",
  "follow.help": "Show the latest updates for these games on your home page. Your choices stay in this browser. No notifications.",
};

export const labels: Record<string, string> = {
  "保存失败，请稍后重试。": "Couldn’t save changes. Try again later.",
  "记录版本暂不支持。": "This version of your library isn’t supported.",
  "记录过大，未保存此次更改。": "Your library is too large to save this change.",
  "记录过大，无法读取。": "Your library is too large to load.",
  "记录已损坏，添加收藏或浏览资源后将重新保存。": "Your library is damaged. It will be saved again the next time you save or open an item.",
  "收藏与浏览历史暂不可用。": "Saved items and browsing history are unavailable.",
  "回到顶部": "Back to top", "已取消收藏": "Removed from saved items",
  "Rhythm Archive 首页": "Rhythm Archive home", "站点公告提醒": "Site notice",
  "页脚导航": "Footer navigation", "社交链接": "Social links", "Bilibili 主页": "Bilibili profile",
  "隐私说明": "Privacy", "源代码与许可": "Source & license", "热榜": "Rankings",
  "网站公告": "News", "暂无公告": "No announcements yet", "历史公告": "Past announcements",
  "正在获取历史公告…": "Loading announcements…", "历史公告加载失败。": "Couldn’t load past announcements.",
  "暂无更早的公告": "No earlier announcements", "版本更新日志": "Changelog", "完整改动见": "See the full ",
  "「版本更新日志」": "changelog", "。": ".", "（在 GitHub 新标签页中打开）": "(opens GitHub in a new tab)",
  "一轮站内体验优化~": "A round of improvements to make the site easier to use.",
  "搜索框新增联想功能，输入关键词时会提示匹配的曲名和曲师。": "Search now suggests songs and artists as you type.",
  "新增「按浏览量排序」和「按定数排序」。": "You can now sort by views or chart constant.",
  "新增 Cloudflare 下载源。下载偶尔会有波动，遇到下载失败可以多试几次。如果还是下不了，欢迎向我反馈！": "Cloudflare is now available as a download source. If a download fails, try again a few times. Please let me know if it still doesn’t work.",
  "v4.1.0 新增 Dynamix 曲绘与角色立绘、Milthm 和 Berry Melody 曲绘库，并收录 In Falsus、Rizline 的新曲资源。": "Version 4.1.0 adds song covers and character art from Dynamix, covers from Milthm and Berry Melody, and artwork for new tracks in In Falsus and Rizline.",
  "完善多款游戏的谱面资料，切换曲绘时同步显示对应难度。定数分布图随难度、搜索和曲包筛选调整，修复分桶边界及返回列表后的同步；显示等级继续保留。": "Chart details now show the difficulty for the selected cover. The chart constant histogram reflects the difficulty, search and pack filters. We fixed range boundaries and restored filters when returning to the list. In-game levels are still shown.",
  "首页音符轨道中的游戏图标可直接进入资源库，移除了“热门分类”快捷入口，并完善游戏版本显示。完整变化见下方“版本更新日志”。": "The game icons on the home page track now open each game’s artwork. We removed the popular categories shortcut and improved version labels. See the changelog below for details.",
  "v4.0.0 更新了界面、字体和动效，首页游戏卡片更紧凑，并调整了手机端布局与页面切换。主题和动效档位可在右上角设置。": "Version 4.0.0 updates the interface, fonts and motion, with more compact game cards, a revised mobile layout and smoother navigation. Adjust the theme and motion in Settings at the top right.",
  "图库卡片统一画框，区间筛选支持点选和拖动；从详情返回时保留筛选与浏览位置。统计和热榜加载更连贯，Arcaea APK 入口也放到了首页首屏。": "Gallery cards now share a frame size. Click or drag to select a range. Your filters and scroll position are kept when you return from a detail page. Stats and rankings load more smoothly, and the Arcaea APK is now linked at the top of the home page.",
  "以后可通过右上角查看重要公告，完整变化与历史版本见下方“版本更新日志”。": "Check the top right for important announcements. See the changelog below for full details and earlier releases.",
  "游戏排序": "Sort games", "暂无收录游戏。": "No games yet.", "无法保存，选择仅在本页生效。": "Couldn’t save your choices. They apply to this page only.",
  "版本信息暂时无法获取。": "Version information is unavailable.", "收录版本": "Archived version",
  "重新获取版本": "Retry", "发布时间未知": "Release date unknown", "文件大小": "File size", "更新时间": "Updated",
  "下载 APK": "Download APK", "正在获取版本信息…": "Checking the version…",
  "访问统计暂不可用": "Site stats are unavailable", "累计来访": "Total visits", "今日来访": "Visits today", "累计浏览": "Total views", "累计下载": "Downloads",
  "已记录的资源详情页浏览次数": "Recorded views of artwork detail pages",
  "已记录的站内下载次数，含 Arcaea APK": "Recorded downloads, including the Arcaea APK",
  "资源热榜": "Most viewed", "统计周期": "Time period", "正在获取热榜…": "Loading rankings…",
  "热榜暂时不可用。": "Rankings are unavailable.", "热榜暂时不可用，请重试。": "Couldn’t load rankings. Try again.",
  "暂无图片": "No image", "次浏览": "views", "累计浏览量": "All-time views", "近 7 天浏览量": "Views in the last 7 days",
  "近 7 天还没有浏览记录。": "No views in the last 7 days.", "还没有浏览记录。": "No views yet.",
  "浏览量暂不可用": "View count unavailable",
  "选择游戏": "Choose a game", "提醒更新": "Request an update", "请先完成验证。": "Complete verification first.",
  "提醒已提交。": "Update request sent.", "该游戏近期已收到提醒。": "An update was recently requested for this game.",
  "提醒提交失败，请稍后重试。": "Couldn’t send the request. Try again later.",
  "验证组件暂时不可用，请稍后再试。": "Verification is unavailable. Try again later.",
  "验证组件加载失败，请稍后再试。": "Couldn’t load verification. Try again later.",
  "提交中…": "Sending…", "完成验证后提交": "Verify to send", "重试提醒": "Try again",
};

function day(month: string, date: string) {
  return Number(date) + " " + months[Number(month) - 1];
}
function range(text: string): string | undefined {
  if (text === "累计浏览量" || text === "近 7 天浏览量") return labels[text];
  const through = /^累计浏览量，统计到(1[012]|[1-9])月([12]?\d|3[01])日$/u.exec(text);
  if (through) return "All-time views through " + day(through[1]!, through[2]!);
  const span = /^(1[012]|[1-9])月([12]?\d|3[01])日至(1[012]|[1-9])月([12]?\d|3[01])日的浏览量$/u.exec(text);
  if (span) return "Views from " + day(span[1]!, span[2]!) + " to " + day(span[3]!, span[4]!);
}
const abbreviated = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
function compact(value: string) {
  const number = /^(\d+(?:\.\d+)?)(万|亿|万亿)$/u.exec(value);
  if (!number) return value;
  return abbreviated.format(Number(number[1]) * (number[2] === "万" ? 1e4 : number[2] === "亿" ? 1e8 : 1e12));
}
function count(number: string, noun: string) {
  return number + " " + noun + (number === "1" ? "" : "s");
}

export function offlineLabel(value: string) {
  return englishControlLabel(value) ?? format(value);
}

export function format(value: string): string | undefined {
  const limit = /^最多收藏 (\d+) 项，请先移除部分收藏。$/u.exec(value);
  if (limit) return "You can save up to " + count(limit[1]!, "item") + ". Remove some first.";
  const release = /^(Rhythm Archive v[\d.]+) 更新$/u.exec(value);
  if (release) return release[1] + " update";
  const date = /^(ZIP · )?(\d{4})(?:年|\/)(0?[1-9]|1[012])(?:月|\/)(0?[1-9]|[12]\d|3[01])日?( \d{2}:\d{2})?$/u.exec(value);
  if (date) return (date[1] ?? "") + day(date[3]!, date[4]!) + " " + date[2] + (date[5] ?? "");
  const short = /^(0[1-9]|1[012])\/(0[1-9]|[12]\d|3[01])$/u.exec(value);
  if (short) return day(short[1]!, short[2]!);
  const views = /^浏览量 ([\d,]+)$/u.exec(value);
  if (views) return count(views[1]!, "view");
  const downloads = /^下载 ([\d,.]+(?:万|亿|万亿)?)$/u.exec(value);
  if (downloads) return count(compact(downloads[1]!), "download");
  if (/^\d+(?:\.\d+)?(?:万|亿|万亿)$/u.test(value)) return compact(value);
  const ranking = /^第 (\d+) 名 (.+)，(.+ · [^，]+)，([\d,]+) 次浏览(?:，下载 ([\d,]+) 次)?$/u.exec(value);
  if (ranking) {
    const [, rank, title, context, total, saves] = ranking;
    return ["#" + rank, title, englishResourceLabel(context!) ?? context, count(total!, "view"), saves && count(saves, "download")].filter(Boolean).join(", ");
  }
  const period = /^(正在获取热榜，暂显示|刷新失败，仍显示|仍显示)(.+?)(?:，可重试获取(近 7 天|累计)热榜)?。$/u.exec(value);
  if (period) {
    const previous = range(period[2]!);
    if (!previous) return;
    if (period[3]) return previous + ". Retry to see " + (period[3] === "累计" ? "all-time rankings." : "the last 7 days.");
    return (period[1]!.startsWith("刷新") ? "Couldn’t refresh. " : "Loading rankings… ") + previous;
  }
  return range(value);
}
