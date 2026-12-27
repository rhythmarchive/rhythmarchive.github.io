# Rhythm Archive 前端维护入门

2026 年 12 月复核基线为 `e7814fa`。这里记录本地开发和前端回归方法。仓库协作规则见 [AGENTS.md](AGENTS.md)，公共项目的贡献与检查流程见 [CONTRIBUTING.md](CONTRIBUTING.md)，界面约定见 [站点设计](docs/site-design.md) 与 [UI 基础](docs/ui-foundation.md)。先读这些文件再改对应实现。版本和命令以当前检出的文件为准。

## 开始开发

使用 Node.js 24 的近期小版本。当前锁定的 Stylelint 要求 24.x 至少为 24.15.0。使用 npm 和已提交的锁文件，Windows 若限制 npm.ps1，改用 npm.cmd。

```powershell
git status --short --branch
npm ci
npm ci --prefix workers/stats
npm run site:dev -- --host 127.0.0.1 --port 4321
```

第二个安装命令用于 Worker 和完整检查。端口占用时选择其他空闲端口，不终止他人进程。开发服务器会先生成公开数据。修改数据、投影或生成器后重新运行，单改样式时热更新即可。

```powershell
npm run site:build
npm run site:preview -- --host 127.0.0.1 --port 4321
```

预览读取已有的 `apps/site/dist/`。修改后需要重新构建，构建过程中避免预览正在写入的同一目录。若生产图片无法加载，分别检查静态数据、图片来源和网络错误，勿直接据此判断生产服务故障。统计和提醒在本地默认关闭。真实 API、发布密钥和私有资源处理工具均非本地前端开发的前提。模拟不同统计状态请按 [开发文档](docs/development.md) 启动本地 mock。

## 页面与数据

站点采用 Astro 7、TypeScript 和原生 DOM。下表路径相对于 `apps/site/src/`。

| 工作内容 | 主要入口 | 要保留的行为 |
| --- | --- | --- |
| 全站与导航 | layouts/BaseLayout.astro、components/SiteHeader.astro、scripts/site-header.ts、navigation.ts | 三态主题、四档动效、无脚本链接、跳到正文、焦点与移动端退出 |
| 首页和游戏库 | pages/index.astro、pages/games/index.astro、components/GameCard.astro、styles/home.css | 搜索与收录游戏优先，装饰轨道不重复进入键盘顺序，保留图标回退 |
| 卡片和图库 | components/CardShell.astro、lib/card-view-model.ts、scripts/render-resource-card.ts、gallery.ts、browse-gallery.ts | 服务端首屏与浏览器追加一致，普通资源和按曲目聚合的筛选语义分开 |
| 全站搜索 | pages/search/index.astro、scripts/search-entry.ts、search-page.ts、lib/search.ts、search-projection.ts | 中文输入法、联想、状态 URL、跨游戏目录、无结果与重试 |
| 图片详情 | pages/r/[id]/index.astro、components/VariantPanel.astro、DownloadActions.astro、scripts/detail.ts | 图片、谱面和下载版本同步，键盘关闭、触摸、返回来源列表，不预取相邻原图 |
| 收藏、历史和批选 | pages/library/index.astro、lib/local-library.ts、scripts/local-library-page.ts、batch-tray.ts | 本地记录兼容、存储不可用降级、跨标签同步、下载取消、重试和文件限额 |
| 同曲、曲师和画师 | components/RelatedCredits.astro、pages/credits/index.astro、pages/data/credits.json.ts、lib/credits.ts | 完整署名、同名异曲、无结果、按需加载及返回定位 |
| 多图详情和对比 | components/ImageTools.astro、scripts/image-tools.ts、scripts/image-picker.ts | 变体链接、不预取原图、同变体多原图、部分失败只重试失败项 |
| 英文界面 | scripts/interface-english.ts、lib/interface-english.ts、lib/english-*.ts | 仅英文模式加载词典。保留作品名、署名、分组名和故事文本，检查动态生成的选项 |
| 故事与媒体 | scripts/arcaea-story-atlas.ts、story-composition.ts、video-gallery.ts | 章节定位、图库切换、触控、局部语言、剧透提示和失败恢复 |

- 颜色、字体和间距优先用 `styles/global.css` 的变量。专用样式由对应路由加载，动画复用 motion.ts，兼容减少动效。保留画框比例与透明图的完整轮廓。
- Astro ClientRouter 在页面间切换时会复用脚本。页面初始化用 `onPageLoad`，通过 `pageSignal` 或 `onPageCleanup` 释放监听、异步任务和观察器。不要覆盖路由器保存在 history.state 中的其他字段。
- 路径使用 lib/url.ts 和 lib/site-urls.ts，兼容 PUBLIC_BASE_PATH。公开配置见 lib/site-config.ts 及 Pages 工作流。生成器由 tsx 单独执行，需与 Astro 使用一致的环境变量。禁止将秘密放入 PUBLIC_*。
- Catalog、Browse 和更新记录经过 lib/site-data.ts 与 catalog-projection.ts 校验投影，由 apps/site/scripts/generate-public-data.ts 生成图库、搜索、榜单和批量下载数据。不要将内部字段复制到客户端，勿手改或提交 public/data、dist、.astro 等生成目录。public/generated 中已跟踪的故事素材应保留。
- 图库只用预览，批量清单按需读取。新游戏按 [接入指南](docs/game-onboarding.md) 检查 GAME_CONFIG。正式资源更新和网站改版分开处理，涉及发布批次时先读 [时间线规则](docs/update-timeline.md) 和对应技能。网站版本记录在 CHANGELOG.md，公告需单独编辑决策。

### 常见修改与边界

- **版式**　先对比 `/`、`/games/` 的同一视口，再调整变量、容器或断点。动效用现有偏好控制。卡片由 Astro 与脚本分别创建，首批和追加内容都要验证。按钮的可见图形可小于触控区域。首页保留上游的响应式网格，分类入口和继续浏览不挤占游戏标题。资源卡片在鼠标悬停或键盘聚焦时显示收藏，触屏和已收藏项常显。可在支持的画廊和搜索页通过「设置 → 卡片大小」检查三种密度，标准档沿用原版布局。
- **发现资源**　用 `/search/?game=arcaea&category=jacket&q=tpazolite` 和 `/arcaea/jacket/?q=tpazolite` 对照。前者按资源展示，后者可以聚合为曲目。查找范围相同时检查目标作品是否都能找到。联想精确选择另有曲目身份。没有关键词时，从「筛选」直接选原图比例或长边。搜索结果页通过「图片筛选」展开这两项及色调工具，收起时保留筛选状态。尺寸筛选读取原图尺寸，色调工具只分析已加载的预览，跨域读取失败时保留普通搜索。
- **公开数据**　`lib/related.ts` 的推荐索引按单次构建使用。跨游戏同曲以曲名与完整署名匹配，作者入口只在有多项作品时出现。搜索和详情之间保留返回位置。默认路径与子路径都要能打开变体链接。若修改生成器，核对 `apps/site/scripts/smoke.ts` 中的公开投影和旧版客户端契约。
- **浏览器记录**　收藏及浏览历史继续使用已有 v1 格式。「管理收藏」展开后可筛选、分组和备份，检查收起后生效条件数及选择状态。日期按北京时间划分，删除前核对匹配条数。跨标签刷新只剔除失效选择。JSON 备份仅含收藏，HTML 离线清单不包含图片，不缓存原图。下载记录表示已交由浏览器保存，不能确认磁盘写入结果。游戏关注只显示公开批次，不发送通知。
- **下载**　`lib/batch.ts` 定义批量选择与大小限制。列表批选每项取默认文件，详情可按原图勾选。模拟线路失败、取消及恢复时核对 ZIP 实际条目及未成功的选择。测试勿直连生产统计服务。

配置以 `lib/site-config.ts` 为准。站点、子路径和图源对应 `PUBLIC_SITE_ORIGIN`、`PUBLIC_BASE_PATH`、`PUBLIC_ROS_BASE_URL`。下载镜像由 `PUBLIC_R2_DOWNLOADS_ENABLED` 控制。统计与提醒另需 `PUBLIC_STATS_API_URL`、`PUBLIC_UPDATE_REMINDERS_ENABLED` 和按需设置的 `PUBLIC_UPDATE_REMINDERS_TURNSTILE_SITE_KEY`。本地测试不要使用生产私钥。部署与资源发布由维护者单独授权。

### 维护英文界面

固定文案在原有元素上加 `data-ui-key`，例如 `<h1 data-ui-key="info.updates">更新记录</h1>`。在对应模块的 `keys` 中维护英文。链接前后有多段文字时，按非空直接文本节点的顺序写多个键，用空格分隔。`-` 跳过相应文本，保留原值。嵌套的链接或按钮单独处理。

动态文案在模块的 `controls` 中限定元素，短标签用 `labels`，计数和状态用 `format`。把作品名和用户输入当作原文保留。构造筛选条件、缓存重试提示时，使用原始值或独立数据字段，避免从已翻译的显示文字反推状态。新增页面时检查 `pageMessages()` 是否加载相应的词典。

在浏览器中执行一次「中文 → English → 操作控件或切页 → 中文」，核对按钮、辅助标签、页面标题、已选值和输入内容。用 `node --import tsx --test "apps/site/tests/english-*.test.ts" apps/site/tests/interface-english.test.ts` 检查键、计数、日期、原文边界和成就 ID。

## 验证与评审

| 变更 | 上游常用检查 |
| --- | --- |
| 文档 | git diff --check、git status 并核对链接 |
| 常规页面、样式、小修复 | npm run check:fast 和针对行为的测试 |
| 内容 | npm run update:fast |
| Worker | npm run worker:check |
| 共享契约、生成器、构建和跨模块变动 | npm run ci:check |
| 浏览器交互 | 构建完成后 npm run test:browser，需要 Chrome 或设置 CHROME_PATH |

本地协作另有完整检查要求时一并执行。根目录完整检查包含样式、类型、站点单测、内容、Worker、Astro、构建、流量与产物检查。浏览器测试仍需单独运行。可用 `node --import tsx --test apps/site/tests/文件名.test.ts` 单跑相关测试。

上游会按变更范围选择检查。评估 PR 范围可参照 `npm run check:changed -- --pr --base <commit>`，将占位符替换为实际基线。正式提交遵循 [贡献指南](CONTRIBUTING.md) 的提交格式、分支及授权要求，按问题拆分提交，并附浏览器对照与可复现步骤。勿执行推送、部署和 APK 发布流程来验证本地前端。

每次改动明确用户要完成的动作、原版有效行为和可观察的验收结果。先检查代表资源与边界资源，再扩大范围。重点改版按上游要求进行独立复查，在批准前保留原版方案。

- 对比同一数据、主题与视口的基线和候选版。覆盖桌面、手机、断点附近、长标题、浅深色、减少动效、触控和键盘。模拟触控与真机结果分开记录。
- 交互检查搜索、筛选、清除、排序、加载更多、返回、预览、下载与失败重试。使用本地模拟或拦截请求，不向生产发送测试统计、反馈、提醒或成就。
- 共享逻辑用固定随机种子验证边界，失败保留输入和复现方法。逐项移除或关闭新功能进行对照，核实回退路径。不可删除流量和泄露检查来换取通过。
- 核对 git diff、未跟踪文件及构建结果，审核时单列限制。提交前检查 git var GIT_AUTHOR_IDENT 与 git var GIT_COMMITTER_IDENT，按本次授权范围操作，切勿将本地运行记录、备份或个人凭据带入提交。
