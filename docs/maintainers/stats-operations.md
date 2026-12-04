# Stats Worker 运维

面向生产维护者。API 和本地开发见 [Stats Worker README](../../workers/stats/README.md)，内容发布流程见[发布说明](publishing.md)。

## D1 与部署

本地安装和迁移命令见 [Stats Worker README](../../workers/stats/README.md#本地开发)。生产 Worker 依赖 [D1 migrations](../../workers/stats/migrations/) 定义的表和字段。部署使用新增表或字段的版本前，维护者先对目标数据库应用对应迁移。Pages 工作流不会自动执行远程迁移。

运行行为以 [`wrangler.toml`](../../workers/stats/wrangler.toml) 和当前代码为准。`/health` 用于核对 registry 指纹，不查询 D1。数据库和限流绑定、发信配置、平台权限及验收由维护者管理。SQL 查询与数据清理见 [D1 热路径与用量](d1-usage.md)。

## 提醒、反馈与运营报告

更新提醒默认要求 Turnstile 验证。部署时，客户端 action、Worker 的预期 action 和允许的站点域名要一致。站点构建只使用公开的 site key。资源反馈使用独立的 `resource-feedback` action。接口和计数口径见[资源反馈与下载异常](../../workers/stats/RESOURCE_REPORTS.md)。

每日运营报告和版本监测复用 Stats Worker 的定时任务。报告数据口径与留存见[每日运营邮件与游戏版本监测](../../workers/stats/DAILY_OPERATIONS.md)。基础设施采样、私有报告和平台凭据由维护者管理。
