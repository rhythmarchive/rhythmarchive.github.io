import { GAME_CONFIG } from "./game-config";

const gameNames = new Map<string, string>();
for (const game of Object.values(GAME_CONFIG)) {
  if (game.englishName) gameNames.set(game.displayName, game.englishName);
}

// Only use these helpers in a game-name slot. A song, credit or query can have
// exactly the same text, even when it appears in the same label.
export function englishGameName(name: string): string {
  return gameNames.get(name) ?? name;
}

export function englishGamePrefix(value: string, separator = " "): string {
  for (const [name, english] of gameNames) {
    if (value.startsWith(name + separator)) return english + value.slice(name.length);
  }
  return englishGameName(value);
}

export const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const categoryNames = new Map(Object.entries({
  "曲绘": "Covers", "头像": "Avatars", "角色": "Characters", "角色立绘": "Character art", "驾驶员立绘": "Driver art", "角色头像": "Avatars",
  "LinkPlay": "LinkPlay", "Rizcard": "Rizcard", "April Fools": "April Fools", "剧情贴图": "Story textures", "剧情 CG": "Story CGs", "曲包封面": "Pack covers", "游玩背景": "Backgrounds", "世界模式": "World Mode", "视频演出": "Videos",
  "LinkPlay 贴纸": "LinkPlay stickers", "贴纸": "Stickers", "精选集": "Collections", "特殊插画": "Special illustrations", "其他": "Other", "启动页面": "Launch screens",
}));

// Only used for controls selected in scripts/interface-english.ts. Catalog names,
// credits, user input, update notes and story text never enter this lookup.
const labels = new Map<string, string>(Object.entries({
  "首页": "Home", "游戏库": "Games", "查看全部游戏": "All games", "资源库": "Browse", "更新": "Updates",
  "收藏与历史": "Library", "成就册": "Awards", "反馈": "Feedback", "主要导航": "Main navigation",
  "打开导航菜单": "Open menu", "关闭导航菜单": "Close menu", "站内公告": "News", "查看公告": "Read",
  "关闭公告提示": "Dismiss notice", "关闭公告": "Close", "设置": "Settings",
  "英文覆盖主要导航和常用操作，作品名与剧情保留原文。": "English covers navigation and common actions. Titles and stories keep their original language.",
  "主题": "Theme", "跟随系统": "System", "浅色": "Light", "深色": "Dark", "动效": "Motion",
  "精简": "Reduced", "标准": "Standard", "丰富": "Rich", "下载线路": "Download source", "自动": "Auto",
  "仅适用于有备用线路的 Arcaea、Phigros 图片和部分视频。自动模式默认优先 Cloudflare，检测只判断能否连接，不测速。": "For supported Arcaea and Phigros images and selected videos. Auto prefers Cloudflare. The test checks connectivity, not speed.",
  "双线路文件在中国大陆按大小和雨云余量自动选线，其他地区或信息不足时优先 Cloudflare。仅检测连通性，不测速。": "In mainland China, Auto chooses between two sources using file size and RainYun’s remaining quota. It prefers Cloudflare elsewhere or when data is missing. Tests check connectivity only.",
  "下载时自动选择": "Auto at download time", "雨云": "RainYun", "首选线路": "Preferred source",
  "选择下载线路": "Choose a download source", "自动选择": "Auto", "优先超分版": "Prefer upscaled",
  "优先使用所选线路，失败时自动切换。": "If the selected source fails, the download switches to the other source.",
  "正在选择下载线路…": "Choosing a download source…", "正在读取下载信息…": "Loading file details…",
  "正在打包 ZIP…": "Creating ZIP…", "已开始下载": "Download started", "下载已取消": "Download canceled",
  "正在取消…": "Canceling…", "全部下载失败，请重试。": "All downloads failed. Try again.",
  "下载失败，请重试": "Download failed. Try again.", "下载超时，请重试": "Download timed out. Try again.",
  "线路": "Source", "视频线路": "Video source", "下载视频": "Download video",
  "关闭选图": "Close image picker", "请勾选需要打包的图片。": "Select images for the ZIP.",
  "按 / 键聚焦本页搜索框": "Press / to focus search", "检测线路": "Test sources", "检测中…": "Testing…",
  "只保留简短的淡入淡出与状态反馈。": "Short fades and feedback only.",
  "自然的过渡与轻微位移。": "Subtle transitions and movement.",
  "更有层次的位移、列表编排与图片过渡。": "More movement and image transitions.",
  "跟随系统：当前为标准。自然的过渡与轻微位移。": "System setting: standard motion.",
  "跟随系统：当前为精简。只保留简短的淡入淡出与状态反馈。": "System setting: reduced motion.",
  "音游图片下载站": "Rhythm game art", "收录音游曲绘、立绘、剧情 CG 等资源": "Find and download song covers, character art and story CGs.",
  "浏览资源库": "Browse artwork", "Arcaea APK 下载": "Arcaea APK", "继续浏览": "Resume", "最近收藏": "Last saved", "收录游戏": "Games",
  "全部游戏": "All games", "最近更新": "Recent updates", "查看更新记录": "All updates", "查看分类": "Browse",
  "关闭分类": "Close categories", "热门资源": "Popular", "站点统计": "Site stats", "完整热榜": "Full rankings",
  "近 7 天": "7 days", "累计": "All time", "按资源类型浏览": "Browse by type", "名称": "Name", "返回首页": "Home",
  "搜索": "Search", "搜索资源": "Search artwork", "搜索音游图片资源": "Search rhythm game art",
  "曲名、曲师、资源名": "Title, artist", "曲名、曲师、资源": "Title, artist", "取消": "Cancel",
  "曲名": "Song", "曲师名": "Artist", "最近搜索 · 当前标签页": "Recent searches in this tab", "清空记录": "Clear",
  "关注游戏": "Follow games", "关注的游戏": "Followed games", "暂无更新记录": "No updates yet",
  "在首页查看所选游戏的最近更新日期。仅保存在当前浏览器，不发送通知。": "Show the latest dates on your home page. Saved in this browser only, without notifications.",
  "图片筛选": "Image filters", "按色调": "Colors", "按色调找图": "Browse by color", "关闭色调筛选": "Close colors",
  "按游戏": "Games", "按资源类型": "Types", "搜索结果": "Results", "跨游戏分类": "Across games", "游戏独有分类": "Game-specific",
  "查看资源": "Show results", "游戏": "Game", "分类": "Category", "全部分类": "All categories", "不限": "Any",
  "原图比例": "Shape", "原图长边": "Long edge", "横图": "Landscape", "竖图": "Portrait", "正方形": "Square",
  "约 16∶9": "≈ 16∶9", "约 9∶16": "≈ 9∶16", "排序": "Sort", "相关度": "Relevance", "浏览量": "Views",
  "清除条件": "Reset", "重试": "Retry", "搜索曲名或曲师": "Song or artist", "搜索曲名、曲师或曲包": "Song, artist or pack",
  "搜索角色名": "Character name", "搜索曲名、曲师或画师": "Song, artist or illustrator", "浏览游戏库": "Browse games",
  "筛选": "Filters", "筛选资源": "Filters", "当前筛选": "Active filters", "清除": "Clear", "关闭筛选": "Close filters",
  "清除分类": "Clear category", "清除筛选": "Reset filters", "全部": "All", "清除全部": "Clear all",
  "查看结果": "Apply", "加载更多": "Load more", "卡片大小": "Card size", "大图": "Large", "紧凑": "Compact",
  "默认排序": "Default", "浏览量从多到少": "Most viewed", "名称 A-Z": "Name A–Z", "名称 Z-A": "Name Z–A",
  "曲名 A-Z": "Title A–Z", "曲名 Z-A": "Title Z–A", "曲师 A-Z": "Artist A–Z", "曲师 Z-A": "Artist Z–A",
  "曲包 A-Z": "Pack A–Z", "曲包 Z-A": "Pack Z–A", "加入版本：新 → 旧": "Newest version", "加入版本：旧 → 新": "Oldest version",
  "更新日期：新 → 旧": "Recently updated", "更新日期：旧 → 新": "Oldest update", "BPM：高 → 低": "BPM ↓", "BPM：低 → 高": "BPM ↑",
  "最高定数高 → 低": "Max constant ↓", "最高定数低 → 高": "Max constant ↑", "最高等级高 → 低": "Max level ↓", "最高等级低 → 高": "Max level ↑",
  "谱面难度": "Difficulties", "难度等级": "Level", "谱面定数": "Chart constant", "曲包": "Pack", "加入版本": "Added in",
  "打包下载结果": "Download ZIP", "打包下载": "Get ZIP", "打包下载筛选结果": "Download results", "取消下载": "Cancel download",
  "下载版本": "Version", "原图": "Original", "原文件": "Original", "超分版": "Upscaled", "优先使用超分版": "Prefer upscaled",
  "下载": "Download", "下载原图": "Original", "下载超分版": "Upscaled", "备用下载": "Backup", "备用下载原图": "Backup original",
  "备用下载超分版": "Backup upscaled", "下载文件": "Download", "反馈问题": "Report issue", "收藏": "Save", "已收藏": "Saved",
  "← 上一项": "← Prev", "下一项 →": "Next →", "返回列表": "Back", "曲目资料": "Song info", "资源资料": "Details",
  "原图与超分对比": "Compare", "复制链接": "Copy link", "上一张图片": "Previous image", "下一张图片": "Next image",
  "选图打包": "Select images", "底色": "Background", "图片预览底色": "Preview background", "默认": "Default",
  "棋盘格": "Checkerboard", "白色": "White", "选择图片": "Select images", "清空选择": "Clear selection",
  "下载记录": "Downloads", "收藏夹": "Saved", "最近浏览": "History", "搜索收藏标题": "Search saved titles",
  "全部类型": "All types", "全部分组": "All groups", "管理历史": "Manage history", "导出全部收藏": "Export saved items",
  "导入收藏": "Import", "查看最近浏览": "View history", "清空历史": "Clear history", "清空下载记录": "Clear downloads",
  "删除记录": "Delete entries", "收起": "Close", "设置收藏分组": "Set group", "保存": "Save",
  "分组": "Group", "新分组名称": "New group name", "资源类型": "Type", "收藏分组": "Saved group",
  "未分组": "Ungrouped", "新建分组…": "New group…", "请选择日期或游戏。": "Choose a date or game.",
  "批量删除浏览记录": "Delete history entries", "按条件删除": "Delete matching entries", "删除此日期之前的记录": "Delete visits before",
  "管理收藏": "Manage", "仅保留最近 90 天的浏览记录，最多 200 项。": "Up to 200 visits in 90 days.",
  "删除浏览记录": "Delete browsing history", "不会覆盖现有收藏或浏览历史。": "Existing saved items and browsing history will be kept.",
  "删除后无法恢复。收藏夹不受影响。": "This can’t be undone. Your saved items will be kept.",
  "删除所有浏览记录": "Delete all visits", "按北京时间显示，保留最近 90 天的浏览记录，最多 200 项。": "Beijing time. Up to 200 visits from the last 90 days.",
  "按北京时间计算，不含所选日期当天。选择游戏后只删除该游戏的记录。收藏夹不受影响。": "The chosen day is excluded (Beijing time). Choosing a game limits deletion to that game. Saved items are kept.",
  "正在搜索…": "Searching…", "正在加载…": "Loading…", "加载中…": "Loading…",
  "已更新": "Recent", "离线清单": "Offline list", "保存离线清单": "Save offline list",
  "没有符合条件的收藏，请调整或清除筛选。": "No saved items match. Change or clear the filters.",
  "暂无收藏。可以从最近浏览中打开资源详情并收藏。": "Nothing saved yet. Open an item in your history to save it.",
  "暂无收藏。在资源详情页点击“收藏”即可添加。": "Nothing saved yet. Select Save on an artwork page to add it here.",
  "暂无最近浏览。打开资源详情后会自动记录。": "Artwork you open will appear here.",
}));

export function englishControlLabel(value: string): string | undefined {
  const exact = labels.get(value) ?? categoryNames.get(value);
  if (exact) return exact;
  const results = /^(?:找到 )?([0-9,]+) 项(?:资源)?$/u.exec(value);
  if (results) return results[1] + (results[1] === "1" ? " item" : " items");
  const manage = /^管理收藏 · (\d+)$/u.exec(value);
  if (manage) return "Manage · " + manage[1];
  const filters = /^筛选 · (\d+)$/u.exec(value);
  if (filters) return "Filters · " + filters[1];
  const saved = /^匹配 (\d+) \/ (\d+) 项$/u.exec(value);
  if (saved) return saved[1] + " of " + saved[2] + (saved[2] === "1" ? " item" : " items");
  const visits = /^匹配 (\d+) 条浏览记录$/u.exec(value);
  if (visits) return visits[1] + (visits[1] === "1" ? " matching visit" : " matching visits");
  const deletion = /^删除 (\d+) 条记录$/u.exec(value);
  if (deletion) return "Delete " + deletion[1] + (deletion[1] === "1" ? " entry" : " entries");
  const scope = /^(.+) · (?:全部日期|(\d{4}-\d{2}-\d{2}) 之前（不含当天）)$/u.exec(value);
  if (scope) return (scope[1] === "全部游戏" ? "All games" : englishGameName(scope[1]!)) + " · " + (scope[2] ? "Before " + scope[2] : "All dates");
  const imported = /^导入 (\d+) 项收藏$/u.exec(value);
  if (imported) return "Import " + imported[1] + (imported[1] === "1" ? " item" : " items");
  const skipped = /^(?:重复 (\d+) 项，保留原有收藏和分组。)?(?:超出收藏上限，跳过 (\d+) 项。)?$/u.exec(value);
  if (skipped && value) return [
    skipped[1] && `Skipped ${skipped[1]} ${skipped[1] === "1" ? "duplicate" : "duplicates"}. Existing items and groups are kept.`,
    skipped[2] && `Skipped ${skipped[2]} over the limit.`,
  ].filter(Boolean).join(" ");
  const categoryCount = /^(\d+) (?:类|个分类)$/u.exec(value);
  if (categoryCount) return categoryCount[1] + (categoryCount[1] === "1" ? " type" : " types");
  const categories = /^查看分类(\d+) 类：(.+)$/u.exec(value);
  if (categories) return englishGameName(categories[2]!) + ": browse " + categories[1] + (categories[1] === "1" ? " type" : " types");
  const updated = /^(\d{2}\/\d{2}) 更新$/u.exec(value);
  if (updated) {
    const [month, day] = updated[1]!.split("/").map(Number);
    if (month && month <= 12 && day && day <= 31) return "Updated " + day + " " + months[month - 1];
  }
  const archiveVersion = /^收录 (.+)$/u.exec(value);
  if (archiveVersion) return "Archived " + archiveVersion[1];
  const limit = /^单次最多 (\d+) 项$/u.exec(value);
  if (limit) return "Up to " + limit[1] + " items";
  const overLimit = /^筛选到 (\d+) 项以内可以打包下载$/u.exec(value);
  if (overLimit) return "ZIP up to " + overLimit[1] + " items";
  const apply = /^查看 ([0-9,]+) 项结果$/u.exec(value);
  if (apply) return "Apply (" + apply[1] + ")";
  const version = /^下载 · (.+)$/u.exec(value);
  if (version) return "Download · " + version[1];
  const indexed = /^(备用下载|下载)?原图 ([0-9]+)$/u.exec(value);
  if (indexed) return (indexed[1] === "备用下载" ? "Backup " : "Original ") + indexed[2];
  const source = /^当前首选 (.+)$/u.exec(value);
  if (source) return "Preferred: " + (source[1] === "雨云" ? "RainYun" : source[1]);
  const preferred = /^(Cloudflare|雨云)（首选）$/u.exec(value);
  if (preferred) return (preferred[1] === "雨云" ? "RainYun" : "Cloudflare") + " (preferred)";
  const video = /^自动（(播放 )?(Cloudflare|雨云)）$/u.exec(value);
  if (video) return "Auto (" + (video[1] ? "play via " : "") + (video[2] === "雨云" ? "RainYun" : "Cloudflare") + ")";
  const probe = /^Cloudflare (可连接|不可用|无法确认|超时) · 雨云 (可连接|不可用|无法确认|超时)(。未切换线路，可稍后重试。)?$/u.exec(value);
  if (probe) {
    const status: Record<string, string> = { "可连接": "reachable", "不可用": "unavailable", "无法确认": "unknown", "超时": "timed out" };
    return "Cloudflare " + status[probe[1]!] + " · RainYun " + status[probe[2]!] + (probe[3] ? ". Source unchanged. Try again later." : "");
  }
  const mixed = /^(\d+) 项可选择线路，其余 (\d+) 项使用各自可用的线路。$/u.exec(value);
  if (mixed) return "Files with a choice of source: " + mixed[1] + ". Files with one source: " + mixed[2] + ".";
  const downloads = /^正在下载 (\d+) \/ (\d+)$/u.exec(value);
  if (downloads) return "Downloading " + downloads[1] + " / " + downloads[2];
  const picked = /^已选 (\d+) 张 · (.+)$/u.exec(value);
  if (picked) return picked[1] + " selected · " + picked[2];
  return undefined;
}

// A resource title may itself contain the separator or look like a game name.
export function englishPageTitle(title: string, label: (text: string) => string | undefined): string | undefined {
  const brand = " | Rhythm Archive";
  if (title === "Rhythm Archive | 音游曲绘下载站") return "Rhythm Archive | Rhythm game art";
  if (!title.endsWith(brand)) return;
  const original = title.slice(0, -brand.length);
  const subject = original.replace(/下载$/u, "");
  const credit = /^(.+) · (曲师作品|画师作品|同曲名与曲师)$/u.exec(original);
  if (credit) return credit[1] + " · " + (label(credit[2]!) ?? credit[2]) + brand;
  for (const [category, name] of categoryNames) {
    if (!subject.endsWith(" " + category)) continue;
    const prefix = subject.slice(0, -category.length - 1);
    const start = prefix.includes(" - ") ? prefix.lastIndexOf(" - ") + 3 : 0;
    return prefix.slice(0, start) + englishGameName(prefix.slice(start)) + " " + name + brand;
  }
  const translated = label(original);
  if (translated) return translated + brand;
}

export function englishResourceLabel(value: string, hasVariant = false): string | undefined {
  const end = hasVariant ? value.lastIndexOf(" · ") : value.length;
  const offset = value.lastIndexOf(" · ", end - 1);
  if (offset <= 0) return;
  const type = categoryNames.get(value.slice(offset + 3, end));
  if (type) return englishGamePrefix(value.slice(0, offset)) + " · " + type + value.slice(end).replace(/^ · 图片 (\d+)$/u, " · Image $1");
}

// Card subtitles can also be credits. The caller restricts this small vocabulary
// to generated metadata, never titles, artist fields or arbitrary variant names.
const cardLabels = new Map(Object.entries({
  "曲包封面": "Pack cover", "曲包界面素材": "Pack UI", "界面素材": "UI art", "封面变体": "Cover variant",
  "主线章节封面": "Main story cover", "支线章节封面": "Side story cover", "单曲封面": "Single cover",
  "曲目集合封面": "Collection cover", "变体": "Variant", "待确认": "Unconfirmed", "游玩背景": "Background",
  "角色名称未在 characters.json 中找到": "Character name unavailable",
  "LinkPlay 预览": "LinkPlay preview", "LinkPlay 贴纸": "LinkPlay sticker", "段位封面": "Rank cover",
  "简中": "Simplified Chinese", "繁中": "Traditional Chinese", "简中/繁中": "Simplified and Traditional Chinese",
  "原图": "Original", "曲绘": "Cover", "其他版本": "Other versions", "中文版": "Chinese version",
  "解锁演出": "Unlock sequence", "新版曲绘": "New cover", "CHAOTIC 封面": "CHAOTIC cover", "Override 封面": "Override cover",
}));
export function englishCardLabel(text: string): string | undefined {
  const exact = cardLabels.get(text);
  if (exact) return exact;
  const count = /^(\d+) 张图片$/u.exec(text);
  if (count) return count[1] + (count[1] === "1" ? " image" : " images");
  const usage = /^用于 (\d+) 首歌曲$/u.exec(text);
  if (usage) return "Used in " + usage[1] + (usage[1] === "1" ? " song" : " songs");
  const story = /^(.+) · 剧情 ([\w-]+)$/u.exec(text);
  if (story) return story[1] + " · Story " + story[2];
  if (text.startsWith("关联：")) return "Related: " + text.slice(3);
}
