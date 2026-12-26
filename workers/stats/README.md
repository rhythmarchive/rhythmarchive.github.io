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

## 自动下载选线

`POST /v1/download-route` 仅接受白名单 Origin。请求体为 `{"bytes":1048576}`，仅允许 1 字节到 300 MiB 的整数。响应为 `{"line":"ros"}` 或 `{"line":"r2"}`，不缓存。仅当边缘提供的 `request.cf.country` 为 `CN` 时才尝试分配雨云。请求头、语言和时区均不能指定地区。每客户端独立限流 60 次/分钟。选线不需要访客 ID、资源 ID 或文件 URL，沿用已有的短期限流摘要，不保存地区。

- 仅双源文件的自动模式申请。ZIP 按双源文件去重后的传输字节一次申请，单源文件按原地址下载。大包不拆分，余额不足时整包的双源部分首选 R2。显式选择、预览、视频播放与 APK 不申请。
- 浏览器最多等待 800 ms。无配置、数据不全、接口失败或限流时先用 R2。失败暂避接口 30 秒，正常拒绝只抑制同等或更大的请求 30 秒。雨云首选出现网络错误、403、429 或 5xx 时暂避 120 秒，手动检测成功可解除网络避让。成功建议仅用于本次请求。
- 首选线路失败后仍按原规则换线。统计继续以实际完成下载的来源为准。自动首选雨云归入日报的「其余 ROS」，`automatic` 仍表示从 R2 回退到雨云。下载文件大小、选线预留和服务商计费各有不同。

### 预算与运维

`AUTO_ROS_ROUTING="true"` 时，在现有 5 分钟 Cron 的整点和半点经只读 `OPERATOR_ROS.snapshot()` 获取套餐、周期、已用字节与服务商采样时间。复用日报的同周期近 7 天趋势，历史不足时使用本周期均速。再与 1 至 4 小时实测速率取较大值作为每日消耗估算。采样跨度超过 4 小时就重设短期速率的计算起点，保留上一次实测速率，直到积累至少 1 小时的新数据。

同一周期调整套餐额度时，首次发现变更会清空余额并暂停发放。下一个半小时任务必须再次读到相同的新额度，且采样时间前进、累计用量未倒退，才会按新额度重新计算本轮预算。重复样本、漏采或确认中断都需要重新取得连续两次有效采样。变更前的余额不结转，近期高峰仍参与限额。

1. 从总量预留 10%，扣除真实已用量和自采样至今的估计消耗。将剩余额度除以距重置的天数，最后不足一天也按一天分摊。
2. 从上述日均可用量扣除估计日耗，正差额的一半作为每日可新增的文件字节预算。留出的余量用于覆盖计费偏差和未经过选线的流量。估计日耗包含已经分配的自动下载，持续增长时会压低后续预算。
3. 每轮只发放每日预算的 1/48，最多积存 6 小时。以 D1 条件更新一次性扣减，超时与中止不退款。跨周期、过期或无效时清空，漏跑不追补。每份预算至多有效 1 小时，且截止于采样满 2 小时、周期重置或实例到期三者中最早的时刻。

前端沿用 `PUBLIC_STATS_API_URL` 和已发布的双源清单。先更新 Stats Worker，再发布 Pages。Worker 未就绪、绑定缺失或首次成功刷新前均可先用 R2。关闭 `AUTO_ROS_ROUTING` 可停用自动分配，无需修改手动选线或资源清单。无需新密钥或手动迁移。维护者可在 `INFRASTRUCTURE_DB.download_route_budget` 检查唯一一行的 `refreshed`、`valid_until`（毫秒时间戳）、`balance`（字节）和最近刷新状态 `status`。

| 状态 | 含义 |
| --- | --- |
| `ready` / `limited` | 本轮有新预算 / 可用余量或速率信息不足。当前能否分配还取决于有效期和余额 |
| `plan_pending` | 同周期的套餐额度发生变化，`total` 记录待确认的额度，暂停发放 |
| `monitor_missing` / `invalid_snapshot` | 未确认监控可用，或快照、实例、周期、套餐不符合要求 |
| `stale_sample` / `expiry_invalid` | 采样时间异常、已过重置时间，或到期信息无效 |
| `out_of_order` / `refresh_failed` | 采样或用量倒退、周期冲突、套餐确认样本重复，或刷新异常 |

预算表初始化、读取或更新失败时，任务会尝试清零余额并标记 `refresh_failed`，跳过已由同一轮或更新轮次写入的记录。若连暂停状态也无法写入，Cron 会报告 `download_budget_pause_failed`，其他定时任务继续运行。这种情况下旧余额可能在有效期内仍可用，需检查基础设施库的读写状态。

此预算只能控制网站建议的雨云首选流量。文件直链、手动选择、单源、回退、失败重试和计费延迟仍会影响实际余额。请以服务商用量与重置时间核对，结合日报和异常反馈评估保留比例。[D1 用量说明](../../docs/maintainers/d1-usage.md) 列出了额外读写。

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
