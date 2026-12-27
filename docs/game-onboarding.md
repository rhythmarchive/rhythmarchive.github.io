# 接入新游戏

面向维护者与 Coding Agent。目标是让一款新游戏可访问、可搜索、可下载、可统计、可更新。资源提取与对象上传在公开仓库之外完成，先备齐已核实的资源与来源。

## 需要修改的地方

每款游戏都要改这五处：

| 位置 | 内容 |
| --- | --- |
| [`schema.ts`](../packages/domain/src/schema.ts) 的 `Game` | 游戏标识，用于 URL、数据和统计，发布后不再更改。资源来自新的提取方式时，同时在 `SourceType` 登记 |
| [`game-config.ts`](../apps/site/src/lib/game-config.ts) 的 `GAME_CONFIG` | 显示名、备用图标字母、分类顺序、难度顺序和元数据标签 |
| `apps/site/public/game-icons/` | `<标识>.png` 与 `<标识>.webp`。图标已在对象存储时，改在 [`game-icon-source.ts`](../apps/site/src/lib/game-icon-source.ts) 登记 |
| [`version-sources.ts`](../workers/stats/src/version-sources.ts) | 已核实的版本来源。没有可靠来源时，在 `UNMONITORED_GAMES` 写明原因 |
| `catalog/` | 游戏分片与对象，以及更新时间线中的 baseline。写法见 [Catalog](catalog.md) 和[更新记录](update-timeline.md)。`browse/manifest.json` 中的 Catalog 摘要由导入工具同步更新 |

然后运行 `npm run update:fast -- --allow-full`。它先生成 Stats registry 和下方能力表，列出还缺少的步骤，接入完整后再运行一次 `npm run ci:check`。新增标识属于共享契约改动，不带 `--allow-full` 时命令会停止。首次运行前安装 Worker 依赖：`npm ci --prefix workers/stats`。

以下内容由上述数据推导，不需要登记游戏名：路由、游戏列表、搜索与联想、筛选与排序、批量下载、榜单、Stats 与更新提醒的游戏范围、提醒结算、每日报告和构建 smoke。

## 标准数据格式

曲绘遵循以下格式时，投影不需要为新游戏加代码：

- `metadata.charts` 按游戏内顺序排列。每项的 `difficulty` 使用 `difficulties` 中的名称，`level`、`constant`、`notes`、`noter` 有可靠来源时填写。
- `metadata.chartDataVersion` 与时间线中的 `contentVersion` 相同，表示谱面资料按哪个版本核对。没有公开版本号时，两处都写来源的构建标识，游戏卡片不会把它显示为版本。
- `metadata.orderHint` 为游戏内曲目顺序，`artist`、`pack`、`bpm`、`jacketIllustrator` 为公开元数据。
- `aliases` 会进入全站搜索，其中 `kind: "title"` 的别名也用于图库内搜索。不放内部 ID。
- `downloadFilename` 写成访客可读的文件名。

定数和等级没有可靠来源时留空，不互相代替，见[谱面资料](chart-metadata.md)。

原生数据格式不同时，优先在导入阶段转换。确有游戏特有的展示时，再参照下方例外在对应位置添加。

## 自动检查

[`game-onboarding.ts`](../apps/site/src/lib/game-onboarding.ts) 对 `Game` 中的每款游戏核对配置、图标、分类、难度、谱面、标签、预览、下载、搜索、时间线、registry 和版本来源。它随内容检查和站点测试运行。遗漏时会指出游戏和缺少的步骤。

`startup`、`story-texture` 等类型默认不公开。需要展示时，先在 [`catalog-projection.ts`](../apps/site/src/lib/catalog-projection.ts) 确认公开规则，再加入分类顺序。

检查不判断资料是否正确。来源、画幅、特殊排序和像素图效果仍要在真实页面核对。

## 能力表

此表随内容更新命令生成，不手动修改。分类或能力变化时，将本文件与内容一起提交。所有公开游戏共有游戏页、分类页、详情、搜索、单张与批量下载、更新记录、统计和更新提醒，原图都在雨云。

<!-- game-capabilities:start -->
| 游戏 | 公开分类 | 曲绘浏览 | 谱面难度 | 数值筛选 | 高清图 | R2 副本 | 版本来源 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Arcaea `arcaea` | 曲绘、曲包封面、角色立绘、头像、剧情 CG、游玩背景、LinkPlay、LinkPlay 贴纸、世界模式 | 专属 Browse | 6 档 | 定数 | 部分 | 部分 | 有 |
| Berry Melody `berrymelody` | 曲绘 | 通用图库 | 7 档 | 定数 | 无 | 无 | 有 |
| Dynamix `dynamix` | 曲绘、角色 | 通用图库 | 6 档 | 整数等级 | 无 | 无 | 有 |
| In Falsus `infalsus` | 曲绘 | 专属 Browse | 4 档 | 定数 | 无 | 无 | 有 |
| Milthm `milthm` | 曲绘 | 通用图库 | 5 档 | 定数 | 无 | 无 | 有 |
| Orzmic `orzmic` | 曲绘 | 通用图库 | 4 档 | 定数 | 无 | 无 | 有 |
| 范式：起源 `paradigm-reboot` | 曲绘 | 通用图库 | 5 档 | 定数 | 全部 | 无 | 有 |
| Phigros `phigros` | 曲绘、剧情 CG、视频演出、头像、曲包封面、April Fools | 专属 Browse | 5 档 | 定数 | 无 | 部分 | 有 |
| Rizline `rizline` | 曲绘、特殊插画、精选集、Rizcard、角色头像、贴纸、视频演出 | 专属 Browse | 4 档 | 定数 | 无 | 部分 | 有 |
| Rotaeno `rotaeno` | 曲绘、曲包封面、驾驶员立绘、剧情 CG、启动页面 | 通用图库 | 5 档 | 定数 | 无 | 无 | 有 |
| vivid/stasis `vividstasis` | 曲绘 | 通用图库 | 4 档 | 定数 | 无 | 无 | 无 |
<!-- game-capabilities:end -->

“专属 Browse”指曲绘按游戏自己的曲目结构浏览，数据在 `catalog/browse/`。“R2 副本”指原图另有 R2 副本，线路选择规则见[发布说明](maintainers/publishing.md)。

## 保留的例外

| 例外 | 原因 | 位置 |
| --- | --- | --- |
| Arcaea、Phigros、Rizline、In Falsus 使用专属 Browse | 一曲多图、剧情图谱、Disc 等结构无法用通用图库表达 | `browse-gallery.ts` 的 `BROWSE_GAMES` |
| 八款较早接入的游戏各自解析谱面 | 原生字段格式不同，已有资源沿用 | `catalog-projection.ts` 的 `CUSTOM_CHART_GAMES` |
| 上述八款的别名不进图库内搜索，Rotaeno 的别名也不进全站搜索 | 部分别名是内部 ID，例如 Rotaeno 的 `pop-1` | 同上 |
| Arcaea 与 Phigros 的 Browse 筛选使用自己的难度顺序 | Arcaea 在此处将 BYD 排在 ETR 之前，沿用已发布的顺序 | `browse-gallery.ts` |
| Rotaeno 与 Berry Melody 的难度按钮分组显示 | 将特殊谱面与常规难度分开 | `GalleryDifficultyField.astro` |
| Dynamix 按整数等级筛选 | 没有可靠定数，不能虚构 | `category-browse.ts` |
| 旧版搜索索引只含九款游戏 | 供更早打开的页面读取，名单已封闭，新游戏不加入 | `search-projection.ts` 的 `SEARCH_V1_GAMES` |
| 部分游戏的下载名统一改写，其余沿用 Catalog | 已发布的文件名保持不变 | `download-name.ts` |
| vivid/stasis 100 像素曲绘按像素显示 | 保留原始画幅与像素边缘 | `global.css` |
