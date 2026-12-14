# Rhythm Archive stats Worker

这是站点统计的独立 Cloudflare Worker，使用 D1 存储计数。`visitorId` 是客户端提供的匿名去重标识。对 Catalog 资源的统计事件仅接受当前公开 registry 中的 ID。

本文介绍公开 API、统计口径和本地运行。生产发布和运维入口见[维护者文档](../../docs/maintainers/README.md)。

## 成就统计

发布前先应用 `0011_achievements.sql`。成就 ID 与站点 `apps/site/src/data/achievements.ts` 的永久编号对应。有效编号由 `packages/domain/src/achievement-ids.ts` 定义。下架的编号保留旧记录，不复用，也不计入进度。

`POST /v1/achievements` 接受允许来源的匿名 `visitorId`、已获得的 `ids` 和待上报子集 `pending`。服务端按成就和访客摘要去重，按第一次成功写入的顺序分配名次。只返回本次访客已获得的名次与对应总数。客户端申报不代表身份验证，清除浏览器数据或切换设备可能重复计数。

每次请求共用现有限流机制，独立额度为每分钟 30 次。业务查询按请求的编号查个人记录及该成就最大名次。待上报时另执行一次批量插入，每个新解锁写一行及其唯一索引，重复上报不追加记录。名次只追加，不删除或重排。纯查询不写成就表。浏览器在解锁时合并请求，打开成就册时补报并按需刷新，整册结果复用 60 秒。

## API

- `GET /health` 返回健康状态、与 registry 对应的 Catalog 生成时间 `catalogGeneratedAt` 和 `registryHash`，不查询 D1。
- `GET /v1/site/stats` 返回累计与今日来访。带 `?downloads=1` 时还会尝试返回 `totalViews` 和 `totalDownloads`。首页也可在 `site_visit` 中传 `includeDownloads: true`，通过同一响应获取总计。
- `POST /v1/events` 接受 `site_visit`、`resource_detail`、`resource_download` 和 `apk_download`。资源详情和资源下载事件必须提供 registry 中的 UUIDv7 `resourceId`。格式有效但不公开的 ID 返回 `resource_not_public`。`apk_download` 无需 Catalog 资源 ID，计入首页下载总计，不进入榜单。资源下载事件可带线路及逻辑字节数。
- `POST /v1/resources/stats` 接受最多 100 个公开资源 ID，只读资源统计。
- `GET /v1/resources/ranking?period=7d|all&limit=N` 默认返回最多 12 项，`limit` 上限为 50。响应含 `period`、`date`、`entries`，`7d` 另含 `startDate`。每项包含 `resourceId`、`views` 和 `downloads`，只保留当前公开资源。
- `POST /v1/update-reminders` 接受当前公开投影中的游戏。有效提醒返回 202。同一 `visitorId` 对同一游戏在 10 分钟内再次提交返回 409，且不延长去重窗口。再次计入仍受验证、限流和邮件额度约束。可附单行文字 `note`，最多 160 个 UTF-16 代码单元。空白说明视为未填，说明随该条通知保存和发送。

## 行为语义

累计浏览和下载包含后来下架的资源。累计浏览按资源详情或下载触发的浏览事件去重计数。累计下载包含从首页记录的 Arcaea APK 下载，批量操作按资源计数。首页总计共用 60 秒缓存。聚合失败时，Worker 仍返回访问计数并省略 `totalViews` 和 `totalDownloads`。

公开接口有 body 上限和短期限流。限流键是 Cloudflare edge client 的短期哈希，不保存原始 IP、UA、地理位置或页面轨迹；visitorId 用于去重，不能绕过限流。原生 RATE_LIMITER 对每个 scope 前置拦截 120 次/60 秒；通过后，D1 仍执行独立接口额度：events 和 resource-stats 各 60 次/分钟，update-reminders 20 次/10 分钟，site stats 与 ranking 共用 stats-read 120 次/分钟。没有原生绑定时也执行 D1 窗口；绑定或持久限流失败返回 503。

站点访问按匿名 visitorId 的 30 分钟窗口去重。资源详情和直接下载共享一个 30 分钟 view 去重键，下载另有 10 秒窗口。重复事件不延长窗口；Cron 延迟不影响到期后恢复计数。

7d/all 榜单缓存 60 秒，每次请求仍先限流，浏览器响应为 no-store。缓存按日期、registry、period 和 limit 隔离，缓存故障回源，D1 故障返回 503；统计写入立即生效，榜单展示最多滞后 60 秒。SQL、缓存实现与清理策略见 [D1 热路径与用量](../../docs/maintainers/d1-usage.md)。

更新提醒按游戏归入当前待处理周期。每次有效提醒创建独立通知记录。Turnstile 默认必需，服务端验证 `success`、`hostname` 和 `action`。缺少验证配置时返回 `503 turnstile_unavailable`，验证码缺失或验证不通过时返回 `403 turnstile_failed`。

提醒和资源反馈共享每个 UTC 自然日 80 次发信尝试额度，失败和重试也计入。提醒送达失败时会有限退避重试，每封最多尝试 5 次。超额时提醒仍返回 202 并累计计数，邮件不补发。

## 本地开发

以下命令在仓库根目录运行。`workers/stats` 是独立 npm 模块，先安装其依赖，再初始化本地 D1 并启动 Worker：

~~~
npm ci --prefix workers/stats
npm --prefix workers/stats run migrate:local
npm --prefix workers/stats run dev
~~~

wrangler.toml 允许 rhythmarchive.github.io、localhost 和 127.0.0.1，没有开放通配 Origin。

本地 Astro 使用 PUBLIC_STATS_API_URL=http://127.0.0.1:8787；没有配置时静态站点仍可构建，统计展示保持隐藏。提醒入口还需要 Pages 构建变量 PUBLIC_UPDATE_REMINDERS_ENABLED=true；若启用 Turnstile，还要设置 PUBLIC_UPDATE_REMINDERS_TURNSTILE_SITE_KEY。
本地测试更新提醒时，可在被忽略的 `workers/stats/.dev.vars` 中设置 `TURNSTILE_REQUIRED=false` 并省略 `TURNSTILE_SECRET_KEY`。资源反馈表单仍须验证。

## 资源反馈与下载异常

接口、去重窗口与下载计数见[资源反馈与下载异常](RESOURCE_REPORTS.md)。
