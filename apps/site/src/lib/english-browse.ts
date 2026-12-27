import { englishGameName, englishGamePrefix } from "./interface-english";

// Only interface copy belongs here. Keep game data, titles, credits, search terms
// and story passages outside the selector list, even when a title matches a label.
export const keys: Record<string, string> = {
  "browse.invalidCategory": "This game has no items in that category.",
  "browse.missing": "Report a missing item",
  "browse.colorHelp": "Colors are sampled from up to 36 previews in the current results. Scroll down and reopen this panel to see more images.",
  "browse.loadError": "Couldn’t load the full list. Try again or search in Browse.",
  "browse.zipHeading": "Download matching items",
  "browse.selection": "Selected items",
  "browse.noCharts": "No chart data available.",
  "browse.related": "Related items",
  "browse.feedbackPrivacy": "Item details are included automatically. Don’t enter passwords or other private information.",
  "browse.feedbackUnavailable": "You can’t send feedback here right now. Please use GitHub instead.",
  "browse.spoilers": "Story spoilers",
  "browse.storyMap": "Story map",
};

export const controls = [
  // Search, type directory, previews and creator pages.
  "[data-search-suggestion-groups]", "[data-search-suggestion-status]", "[data-search-identity-label]",
  ".discovery-view-nav", ".discovery-directory", ".discovery-game-row > span",
  ".discovery-type-section a > span", ".discovery-game-categories li > a > span",
  "[data-search-page]", "[data-search-empty-copy]", "[data-search-alternatives] > span",
  "[data-color-status]", "[data-color-filters] button", "#credits-title > span", "[data-credits-label]", "[data-credits-status]",
  "[data-credit-byline]", "[data-credits-retry]", "[data-credits-page] .page-heading > a",
  // Gallery options have stable values. Never translate a song pack's name.
  ".category-nav", "[data-gallery-count]", "[data-filter-summary]", "[data-filter-content] select",
  "[data-filter-content] .filter-control > span", "[data-filter-content] option[value='']",
  "[data-gallery-facet=chart] option[value=特殊]", ".toolbar-lanes input[value=特殊] + span",
  ".toolbar-difficulty legend", ".toolbar-lane-group", ".toolbar-lane-title", ".toolbar-lanes input[value=''] + span",
  ".filter-range-values", ".filter-range-input .sr-only", ".filter-range-values input", ".filter-range-slider input", "[data-range-histogram]", ".range-histogram-tip",
  ".searchable-filter-trigger", ".searchable-filter-panel input", ".searchable-filter-panel p",
  ".searchable-filter-options", ".searchable-filter-options [data-value='']", ".active-filter-chip",
  "[data-gallery-load-error] a", "[data-gallery-retry]", "[data-browse-empty-reset]",
  ".gallery-empty p", ".gallery-toolbar-copy .section-kicker",
  "[data-gallery-facet=kind] option", "[data-gallery-facet=contentKind] option", "[data-gallery-facet=locale] option",
  "[data-gallery-root] h2.sr-only", "[data-browse-gallery-root] h2.sr-only", ".resource-card-placeholder",
  // ZIP selection, progress, confirmation and single-file actions.
  "[data-select-resource]", "[data-batch-count]", "[data-batch-clear]", "[data-batch-view]",
  "[data-batch-version-control] .sr-only", "[data-batch-version-control] option", "[data-batch-download] span",
  "[data-batch-close]", "[data-batch-note]", ".batch-selected-remove", "[data-result-download]", "[data-result-summary]",
  "[data-result-dialog] .detail-note", "[data-download-status]", ".download-actions > .detail-note",
  // Detail controls and field names. Values only opt in for enumerated fields.
  ".detail-resource-heading .section-kicker", ".detail-credit-list p > span", ".detail-credit-list a",
  ".detail-cg-entry", ".detail-preview-hint", "[data-variant-panel]", ".detail-source-tabs", ".variant-tabs", "[data-variant-dropdown]",
  "[data-preview-retry]", "[data-preview-recovery-message]", "[data-lightbox-open]", "[data-detail-navigation]",
  "[data-detail-resource-views]", ".detail-facts", ".detail-badges", ".detail-badge", ".detail-fact-list dt",
  ".detail-chart-table thead th", ".detail-chart-copy a", "[data-chart-info]", "#artwork-switcher-heading",
  "[data-image-number]", "[data-image-choices] img", "[data-detail-lightbox]", "[data-zoom-controls]", "[data-zoom]", "[data-lightbox-close]", "[data-lightbox-step]",
  "[data-cg-frames]", "[data-cg-background-label]", "[data-image-copy-state]", "[data-compare-status]",
  "[data-picker] > p", "[data-image-choices] button", "[data-compare-dialog] [data-dialog-close]",
  "[data-compare-stage] img", "[data-divider]", "[data-library-status]",
  "[data-feedback-close]", "[data-feedback-sheet] h2", "[data-feedback-sheet] label",
  "[data-feedback-sheet] option", "[data-feedback-sheet] textarea", "[data-feedback-sheet] button[type=submit]",
  "[data-feedback-status]", ".resource-feedback-links a",
  // Video controls and story navigation. Native language names and story prose stay intact.
  ".media-directory-link", "[data-player]", "[data-reveal]", "[data-play]", "[data-play] span",
  "[data-player-error] p", "[data-player-retry]", "[data-clip-label]", "[data-clip]", "[data-stop]",
  "[data-video-gallery] [data-status]", "[data-clip] option", ".media-playlist", ".media-playlist-heading :is(h2,label,option)",
  ".media-list-spoiler small", ".media-item-category", ".media-playlist-item small",
  "[data-story-atlas-root]", ".story-atlas-view-switch", "[data-story-view-toggle]", "[data-story-search]",
  "[data-story-atlas-root] .sr-only", "[data-story-atlas-root] option[value='']", "[data-story-part-tabs]",
  ".story-detail-eyebrow", ".story-map-help span", ".story-camera-controls", "[data-story-camera]", "[data-story-map-viewport]",
  "[data-story-map-entry]", "[data-story-avatar]", "[data-story-path]", "[data-story-portal]", "[data-story-portal] strong", "[data-story-subworld-back]",
  "[data-story-atlas-root] summary", ".story-archive-links button", "[data-story-search-status]", ".story-search-empty",
  ".story-detail-close", ".story-detail-error", ".story-detail-error + button", ".story-dialog-empty",
  ".story-detail-path", "[data-story-detail] dt", ".story-art-trigger", ".story-art-trigger-label",
  ".story-art-jump", ".story-dialog-download", ".story-art-role", ".story-art-group summary", ".story-locale-switch",
  ".story-art-actions a", ".story-art-error", ".story-dialog-resources h4", ".story-dialog-inline-visual figcaption span",
  ".story-detail-empty", ".download-cancel", ".story-dialog-download-status", "[data-enum-value]",
];

export const labels: Record<string, string> = {
  "曲名、曲师或资源名称": "Song, artist or title", "搜索联想": "Search suggestions",
  "加载联想…": "Loading suggestions…", "没有匹配的曲名或曲师，可直接搜索。": "No matching songs or artists. You can still search.",
  "联想暂不可用，可直接搜索。": "Suggestions are unavailable. You can still search.",
  "资源库视图": "Browse by", "按游戏浏览": "Browse by game", "相近的名称": "Similar titles",
  "清除分类后可继续搜索。": "Clear the category to continue searching.",
  "当前索引缺少原图尺寸。请清除筛选或刷新页面。": "Image dimensions are unavailable. Clear the filters or refresh the page.",
  "当前条件下没有这位曲师的作品。取消曲师限定后可按关键词搜索。": "No matches for this artist. Remove the artist filter to search by keyword.",
  "没有符合当前条件的资源。": "No items match your search.", "没有找到对应的曲绘。取消精确搜索后可查看更多资源。": "No matching covers. Turn off exact matching to see more results.",
  "没有找到匹配的资源。试试其他关键词。": "No matches. Try another keyword.",
  "没有符合筛选条件的资源。": "No items match these filters.", "没有符合条件的资源。": "No matching items.",
  "试试其他关键词，或从游戏库按分类查找。": "Try another keyword or browse the games by category.",
  "输入关键词或选择游戏、分类": "Enter a keyword or choose a game or category.",
  "浏览量排序暂时不可用，请重试或选择其他排序": "Can’t sort by views. Try again or choose a different order.",
  "搜索暂时不可用，请重试": "Search is unavailable. Please try again.",
  "加载失败，请再次点击加载更多": "Couldn’t load more items. Select Load more to try again.",
  "正在分析预览图…": "Analyzing previews…", "暂时无法分析预览图，请关闭后重试。": "Couldn’t analyze previews. Close this panel and try again.",
  "暂时无法读取预览图的颜色，请稍后再试。": "Couldn’t read preview colors. Please try again later.",
  "还没有加载好的预览图。": "No previews have loaded yet.",
  "红": "Red", "橙": "Orange", "黄": "Yellow", "绿": "Green", "青": "Cyan", "蓝": "Blue",
  "紫": "Purple", "粉": "Pink", "浅灰": "Light gray", "深灰": "Dark gray",
  "创作者与同曲作品": "Credits and related songs", "正在加载作品…": "Loading works…",
  "请从资源详情选择同曲、曲师或画师作品。": "Open an item and select the song, artist or illustrator to see related works.",
  "未找到对应作品。可以从资源库重新搜索。": "No works found. Try searching in Browse.",
  "加载失败，请再次点击加载更多。": "Couldn’t load more works. Select Load more to try again.",
  "作品暂时无法加载，请重试。": "Couldn’t load these works. Please try again.",
  "同曲名与曲师": "Same song and artist", "曲师作品": "Music by this artist", "画师作品": "Art by this illustrator",
  "跨游戏同曲": "Same song in other games", "曲师": "Artist", "画师": "Illustrator", "插画": "Illustration",
  "搜索剧情、关联歌曲或内容": "Story, song or text", "搜索剧情 Entry 或路径": "Story entry or path",
  "搜索曲包": "Search packs", "搜索背景名或关联歌曲": "Background or song", "搜索角色名或 Sticker": "Character or sticker",
  "搜索驾驶员": "Search drivers", "搜索活动背景": "Search event backgrounds", "搜索特殊插画": "Search special art",
  "搜索头像名称": "Search avatars", "搜索剧情 Entry 或资源名": "Story entry or title", "搜索曲包或分类": "Pack or category",
  "搜索特殊资源": "Search special items", "搜索专辑名称、歌曲或合作方": "Album, song or collaborator", "搜索版式名称或编号": "Layout name or number",
  "特殊": "Special", "编号难度": "Numbered levels", "常规难度": "Standard levels", "其他谱面": "Other charts", "难度": "Difficulty",
  "等级": "Level", "定数": "Constant", "击打数": "Hits", "物量": "Notes", "版本": "Version", "内容类型": "Content type",
  "曲风": "Genre", "技能类别": "Skill type", "剧情类型": "Story type", "篇章": "Part", "剧情路径": "Story path",
  "章节": "Chapter", "剧情 Entry": "Story entry", "语言": "Language", "封面类型": "Cover type", "剧情节点": "Story node",
  "没有匹配的选项": "No matching options", "资源列表": "Items", "没有找到符合条件的资源": "No matching items",
  "正在读取浏览量…": "Loading views…", "完整列表加载失败": "Couldn’t load the full list",
  "重试加载": "Retry", "转到资源库": "Browse", "图片暂不可用": "Image unavailable",
  "打包全部匹配结果": "Download all matches as a ZIP", "关闭打包下载": "Close ZIP download",
  "查看已选": "Review", "关闭已选资源": "Close selected items", "正在连接…": "Connecting…",
  "正在切换线路…": "Switching sources…", "正在下载…": "Downloading…", "已通过备用线路开始下载": "Download started from the backup source.",
  "下载失败，已尝试打开文件链接。如未开始下载，请重试。": "Download failed. We tried opening the file directly. If nothing happens, try again.",
  "下载超时，请重试。": "Download timed out. Please try again.", "下载失败，请稍后重试。": "Download failed. Please try again later.",
  "没有超分版的资源使用原图。": "Original images are used when upscaled versions are unavailable.",
  "没有超分版的资源使用原文件。": "Original files are used when upscaled versions are unavailable.",
  "原图暂不可下载。": "The original image is unavailable for download.",
  "资源版本": "Versions", "难度差分曲绘": "Covers by difficulty", "预览版本": "Preview version",
  "点击查看大图": "Enlarge", "重试预览": "Retry preview", "重试超分预览": "Retry upscaled preview", "超分预览加载失败，已切回原图预览。": "Couldn’t load the upscaled preview. Showing the original instead.",
  "浏览来源列表中的资源": "Browse items from this list", "已取消收藏": "Removed from saved items",
  "浏览量 —": "Views —", "暂无浏览量数据": "No view count yet", "浏览量加载失败": "Views unavailable",
  "资源标签": "Tags", "类型": "Type", "更新版本": "Updated in", "更新时间": "Updated", "时长": "Duration",
  "加入日期": "Date added", "中文名": "Chinese name", "日文名": "Japanese name", "英文名": "English name", "韩文名": "Korean name",
  "角色加入版本": "Character added in", "角色变体": "Character variant", "曲目阵营": "Side", "愚人节年份": "April Fools’ year",
  "特殊难度名称": "Special difficulty", "特殊难度曲师": "Special chart artist", "游戏内曲名": "In-game title",
  "资源年份": "Year", "剧情章节": "Story chapter", "关联歌曲": "Related songs", "图片数量": "Images", "说明": "Notes",
  "系列名称": "Series", "合作方": "Collaborator", "驾驶员": "Driver", "形态": "Form", "原图尺寸": "Original dimensions",
  "预览尺寸": "Preview dimensions", "文件大小": "File size", "主线": "Main story", "支线": "Side story",
  "单曲": "Single", "全部曲目": "All songs", "其他曲包": "Other packs", "段位封面": "Rank cover", "歌曲曲绘": "Song cover",
  "简中/繁中": "Simplified and Traditional Chinese", "简中": "Simplified Chinese", "繁中": "Traditional Chinese",
  "光芒": "Light", "纷争": "Conflict", "消色": "Colorless", "对应歌曲有动画回放卡。": "An animated replay card is available for this song.",
  "资料来源": "Source", "历史谱面": "Legacy chart", "该谱面暂不可用": "Chart unavailable", "相关资源": "Related items",
  "大图预览": "Full-screen preview", "图片缩放": "Zoom", "缩小": "Zoom out", "重置缩放": "Reset zoom",
  "放大": "Zoom in", "关闭大图预览": "Close preview", "查看上一张": "Previous image", "查看下一张": "Next image",
  "← 上一张": "← Previous", "下一张 →": "Next →", "剧情画面": "Story frames", "背景": "Background",
  "部分图片没有可下载的版本。": "Some images aren’t available for download.", "查看大图": "Enlarge", "已复制": "Copied", "请手动复制图片链接": "Copy the image link manually",
  "选图暂时不可用，请重试。": "Can’t open the image picker. Please try again.",
  "关闭对比": "Close comparison", "原图所占比例": "Original image percentage",
  "正在加载原图和超分版…": "Loading the original and upscaled images…",
  "两张图片比例不同，请分别查看。": "The images have different aspect ratios. View them separately.",
  "对比图加载失败，关闭后可以重试。": "Couldn’t load the comparison. Close it and try again.",
  "关闭反馈": "Close report", "问题类型": "Issue type", "下载异常": "Download problem", "资源有误": "Wrong item",
  "信息有误": "Incorrect details", "其他问题": "Other", "问题描述": "Description", "请描述遇到的问题。": "Describe the issue.",
  "GitHub 反馈": "Report on GitHub", "完成验证后提交": "Verify to submit", "提交反馈": "Submit report", "提交中…": "Submitting…",
  "验证失败，请稍后重试或使用 GitHub 反馈。": "Verification failed. Try again later or report the issue on GitHub.",
  "验证加载失败，请重新打开或使用 GitHub 反馈。": "Couldn’t load verification. Reopen this form or report the issue on GitHub.",
  "该资源近期已收到你的反馈。": "We recently received your report for this item.", "反馈已提交。": "Report submitted.",
  "提交失败，请稍后重试或使用 GitHub 反馈。": "Couldn’t send the report. Try again later or use GitHub.",
  "提交结果未确认，请稍后重试或使用 GitHub 反馈。": "We couldn’t confirm delivery. Try again later or use GitHub.",
  "演出目录": "Playlist", "视频演出播放器": "Video player", "剧情内容": "Story spoilers", "查看": "View",
  "播放视频": "Play video", "播放": "Play", "视频无法播放。": "Can’t play this video.", "片段": "Clip", "演出片段": "Video clip",
  "停止播放": "Stop", "筛选演出类型": "Filter videos", "全部演出": "All videos", "曲目解锁": "Song unlocks", "曲目解锁演出": "Song unlock",
  "剧情过场": "Cutscenes", "动态背景": "Animated backgrounds", "正在加载视频。": "Loading video…",
  "视频加载失败。": "Couldn’t load the video.", "正在播放。": "Playing", "播放结束。": "Playback ended.",
  "档案资料": "Archive details", "Arcaea 剧情图谱": "Arcaea story map", "剧情浏览模式": "Story view", "剧情图谱": "Story map", "图库": "Gallery",
  "搜索剧情节点、章节或角色": "Search story nodes, chapters or characters", "搜索剧情": "Search stories",
  "定位剧情路径": "Jump to a story path", "定位路径": "Find a path", "剧情地图视角": "Story map controls",
  "拖动探索剧情 · 点按节点阅读": "Drag to explore · Select a node to read", "横滑地图 · 竖滑页面": "Swipe sideways to pan, up or down to scroll",
  "拖动地图 · 双指缩放": "Drag to pan · Pinch to zoom",
  "聚焦地图后可用方向键平移，加号和减号缩放，Home 返回起始位置。": "With the map focused, use the arrow keys to pan, + and − to zoom, and Home to reset the view.",
  "操作地图": "Pan", "完成操作": "Done", "总览": "Fit", "起点（初始视角）": "Reset view", "起点": "Start",
  "进入 Final Verdict": "Enter Final Verdict", "档案补充资料": "Additional material",
  "定位 Final Verdict 节点": "Find a Final Verdict node", "定位节点": "Find a node", "返回 Part III": "Back to Part III",
  "关闭剧情": "Close story", "相关歌曲": "Related songs", "剧情语言": "Story language", "资源页 ↗": "Details ↗",
  "关闭大图": "Close image", "图片加载失败，可打开资源页查看。": "Image unavailable. Try opening the item page.",
  "跳到相关资源": "Skip to related items", "暂无剧情正文。": "Story text unavailable.", "路径": "Path",
  "正在加载剧情…": "Loading story…", "剧情内容加载失败。": "Couldn’t load the story.", "剧情场景加载失败。": "Couldn’t load the scene.",
  "没有找到匹配的剧情节点或场景。": "No matching story nodes or scenes.", "搜索暂时不可用。": "Search is unavailable.",
  "搜索不可用": "Search unavailable",
  "点击地图中的节点查看完整剧情。": "Select a node to read the full story.", "请选择一个剧情节点。": "Select a story node.",
};

const plural = (n: string, singular: string) => n + " " + singular + (n === "1" ? "" : "s");

const facets: Record<string, string> = {
  "曲包": "Pack", "版本": "Version", "加入版本": "Version", "曲风": "Genre", "精选集": "Collection",
  "章节": "Chapter", "剧情路径": "Path", "筛选": "Filter", "BPM": "BPM", "难度等级": "Level", "谱面定数": "Chart constant",
};

function chip(value: string): string {
  if (value.startsWith("搜索：")) return "Search: " + value.slice(3);
  const range = /^(谱面定数|难度等级|BPM)[ ：]([\d.]+)～([\d.]+)$/u.exec(value);
  return range ? facets[range[1]!] + " " + range[2] + "–" + range[3] : value;
}

function downloadState(value: string): string | undefined {
  const m = /^已打包 (\d+) 项，(\d+) 项失败：(.+)。(已保留失败项，可重新下载|请单独重试)。$/u.exec(value);
  if (!m) return;
  const note = m[4] === "请单独重试" ? "Retry individually." : "Failed items are still selected. Try again.";
  // Only the kept selection abbreviates >2 names with a final 等.
  const names = m[4] === "已保留失败项，可重新下载" && Number(m[2]) > 2
    ? m[3]!.replace(/等$/u, " and more") : m[3];
  return `${m[1]} added to ZIP, ${m[2]} failed: ${names}. ${note}`;
}

// Only match prefixes and suffixes supplied by a control. The captured part may
// be a search, a song title or a user-supplied name and must remain literal.
export function format(value: string, translate: (text: string) => string | undefined): string | undefined {
  let m = /^([\d,]+) (款游戏|个结果|个片段|次浏览|张)$/u.exec(value);
  if (m) {
    const units: Record<string, string> = { "款游戏": "game", "个结果": "result", "个片段": "clip", "次浏览": "view", "张": "image" };
    return plural(m[1]!, units[m[2]!]!);
  }
  if ((m = /^仅下载(.+)（共 (\d+) 张）$/u.exec(value))) {
    const variant = m[1]!.replace(/^默认(?:图片)?$/u, "Default image")
      .replace(/^新版曲绘$/u, "New cover").replace(/^曲绘(?= \d+$|$)/u, "Cover")
      .replace(/^图片 (\d+)$/u, "Image $1").replace(/ · 原图 (\d+)$/u, " · Original $1");
    return variant + " only (1 of " + m[2] + " images)";
  }
  if ((m = /^(\d+) 款游戏 · (\d+) 项资源$/u.exec(value))) return plural(m[1]!, "game") + " · " + plural(m[2]!, "item");
  if ((m = /^曲绘 · ([\d,]+) 项$/u.exec(value))) return "Covers · " + plural(m[1]!, "item");
  if ((m = /^(.+) 分类$/u.exec(value))) return englishGameName(m[1]!) + " categories";
  if ((m = /^曲师：(.+)$/u.exec(value))) return "Artist: " + m[1];
  if ((m = /^曲目 · (.+)$/u.exec(value))) return "Song · " + englishGamePrefix(m[1]!, " · ");
  if ((m = /^显示 (\d+) 张，已分析 (\d+) \/ (\d+) 张$/u.exec(value))) return `Showing ${m[1]} · Analyzed ${m[2]} of ${m[3]}`;
  if ((m = /^（已选 (\d+)）$/u.exec(value))) return `(${m[1]})`;
  if ((m = /^(谱面定数|难度等级|BPM)(最大值|最小值|范围)$/u.exec(value))) {
    const noun = m[1] === "BPM" ? "BPM" : facets[m[1]!]!.toLowerCase();
    return m[2] === "范围" ? facets[m[1]!] + " range" : (m[2] === "最大值" ? "Maximum " : "Minimum ") + noun;
  }
  if ((m = /^点按或拖动柱条，快速选择(难度等级|谱面定数|BPM)区间$/u.exec(value))) return "Click or drag to select a " + (m[1] === "BPM" ? "BPM" : facets[m[1]!]!.toLowerCase()) + " range";
  if ((m = /^([\d.]+–[\d.]+) · (\d+) 项$/u.exec(value))) return m[1] + " · " + plural(m[2]!, "item");
  if ((m = /^查找(.+)$/u.exec(value)) && Object.hasOwn(facets, m[1]!)) return "Find " + facets[m[1]!]!.toLowerCase();
  if ((m = /^移除筛选：(.+)$/u.exec(value))) return "Remove filter: " + chip(m[1]!);
  if ((m = /^(.+) ×$/u.exec(value)) && chip(m[1]!) !== m[1]) return chip(m[1]!) + " ×";
  if ((m = /^([^：]+)：(.+)$/u.exec(value)) && Object.hasOwn(facets, m[1]!)) return facets[m[1]!] + ": " + (m[2] === "全部" ? "All" : m[2]);
  if ((m = /^([\d,]+) 项资源 · 浏览量读取失败，暂按默认排序，请重试或选择其他排序$/u.exec(value))) return plural(m[1]!, "item") + " · Views unavailable. Using the default order.";
  if ((m = /^(取消选择|选择) (.+)$/u.exec(value))) return (m[1] === "选择" ? "Select " : "Deselect ") + m[2];
  if ((m = /^已选择 (\d+) \/ (\d+) 项$/u.exec(value))) return m[1] + "/" + m[2] + " selected";
  if ((m = /^最多选择 (\d+) 项(?:，请减少选择)?。$/u.exec(value))) return "Select up to " + plural(m[1]!, "item") + ".";
  if ((m = /^单次最多选择 (\d+) 张图片。$/u.exec(value))) return "Select up to " + plural(m[1]!, "image") + ".";
  if ((m = /^(?:(?:所选)?文件)?总大小超过 (\d+) MiB，请减少选择。$/u.exec(value))) return "Over " + m[1] + " MiB. Select fewer files.";
  if ((m = /^当前匹配 ([\d,]+) 项，单次最多 (\d+) 项，请缩小筛选范围。$/u.exec(value))) return `${m[1]} matches. Narrow your results to ${m[2]} items or fewer.`;
  if ((m = /^将下载当前全部 ([\d,]+) 项结果。$/u.exec(value))) return "Your ZIP will contain " + plural(m[1]!, "item") + ".";
  if ((m = /^单次最多 (\d+) 项，总大小不超过 (\d+) MiB。打包不影响你手动勾选的项目。$/u.exec(value))) {
    return `Up to ${plural(m[1]!, "item")} and ${m[2]} MiB per ZIP. Your selection won’t change.`;
  }
  if ((m = /^点缩略图查看，勾选图片后打包。每次最多 (\d+) 张、(\d+) MiB。$/u.exec(value))) {
    return `Select a thumbnail to preview it. Check up to ${plural(m[1]!, "image")} (${m[2]} MiB total) for the ZIP.`;
  }
  if ((m = /^本次 (\d+) 项 · (?!本次 )(.+)$/u.exec(value))) {
    const state = translate(m[2]!) ?? (Object.hasOwn(labels, m[2]!) ? labels[m[2]!] : downloadState(m[2]!));
    if (state) return plural(m[1]!, "item") + " · " + state;
  }
  if ((m = /^正在下载 (\d+)%$/u.exec(value))) return "Downloading " + m[1] + "%";
  if (value.startsWith("已打包 ")) return downloadState(value);
  if ((m = /^(.+) (?:重试预览|点击查看大图（预览）)$/u.exec(value))) return (value.endsWith("重试预览") ? "Retry preview: " : "Enlarge preview: ") + m[1];
  if ((m = /^(.+) 点击查看大图(?:（(原图|超分版)）)?$/u.exec(value))) return "Enlarge " + m[1] + (m[2] ? (m[2] === "原图" ? " (original)" : " (upscaled)") : "");
  if ((m = /^(下载 · |查看)?图片 (\d+)(?: · 原图 (\d+))?$/u.exec(value))) {
    const prefix = m[1] === "查看" ? "View image " : m[1] ? "Download · Image " : "Image ";
    return prefix + m[2] + (m[3] ? " · Original " + m[3] : "");
  }
  if ((m = /^(\d+) 张图片$/u.exec(value))) return plural(m[1]!, "image");
  if ((m = /^(图片|切换画面) · (\d+) 张$/u.exec(value))) return (m[1] === "图片" ? "Images" : "Frames") + " · " + m[2];
  if ((m = /^选择角色图片，共 (\d+) 张$/u.exec(value))) return "Choose from " + plural(m[1]!, "image");
  if ((m = /^原图 (\d+)%，超分版 (\d+)%$/u.exec(value))) return `Original ${m[1]}%, upscaled ${m[2]}%`;
  if ((m = /^原图 (\d+ × \d+)　超分版 (\d+ × \d+)$/u.exec(value))) return `Original ${m[1]} · Upscaled ${m[2]}`;
  if ((m = /^谱师：(.+)$/u.exec(value))) return "Charter: " + m[1];
  if ((m = /^最大连击 (\d+)$/u.exec(value))) return "Max combo " + m[1];
  if ((m = /^(.+) 谱面资料来源$/u.exec(value))) return m[1] + " chart source";
  if ((m = /^(?:(.+) · )?(跨游戏同曲|曲师作品|画师作品) · (.+)$/u.exec(value))) {
    const count = /^(?:(.+) · )?(\d+) (项|款游戏)$/u.exec(m[3]!);
    const details = count ? [count[1], plural(count[2]!, count[3] === "项" ? "item" : "game")] : [m[3]];
    return [m[1], labels[m[2]!], ...details].filter(Boolean).join(" · ");
  }
  if ((m = /^已切换到 (Cloudflare|雨云) 线路。$/u.exec(value))) return "Switched to " + (m[1] === "雨云" ? "RainYun" : m[1]) + ".";
  if ((m = /^定位 (.+) 路径$/u.exec(value))) return "Go to path: " + m[1];
  if ((m = /^定位 (.+)$/u.exec(value))) return "Go to " + m[1];
  if ((m = /^(.+) 剧情地图$/u.exec(value))) return m[1] + " story map";
  if ((m = /^(.+) · 节点 (.+?)(?:，含 (\d+) 张 CG)?$/u.exec(value))) return m[1] + " · Node " + m[2] + (m[3] ? " · " + plural(m[3], "CG") : "");
  if ((m = /^路径：(.+)$/u.exec(value))) return "Path: " + m[1];
  if ((m = /^(.+) 的资源页（新标签页）$/u.exec(value))) return m[1] + " details (opens in a new tab)";
  if ((m = /^(下载原图|查看大图) (.+)$/u.exec(value))) return (m[1] === "下载原图" ? "Download original: " : "Enlarge ") + m[2];
  if ((m = /^(同节点其他画面|场景素材|同路径资料|路径资料|剧情插图|开篇插图|同图别名) · (.+)$/u.exec(value))) {
    const names: Record<string, string> = {
      "同节点其他画面": "Other images in this node", "场景素材": "Scene assets", "同路径资料": "From this path",
      "路径资料": "Path assets", "剧情插图": "Story art", "开篇插图": "Opening art", "同图别名": "Also known as",
    };
    return names[m[1]!] + " · " + m[2];
  }
  if ((m = /^(.+) · (\d+) 张$/u.exec(value))) return m[1] + " · " + plural(m[2]!, "image");
  return undefined;
}
