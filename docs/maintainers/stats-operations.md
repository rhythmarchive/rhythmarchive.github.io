# Stats Worker 运维

面向生产维护者。API 和本地开发见 [Stats Worker README](../../workers/stats/README.md)，内容发布流程见[发布说明](publishing.md)。

## D1 与部署

本地安装和迁移命令见 [Stats Worker README](../../workers/stats/README.md#本地开发)。生产 Worker 依赖 [D1 migrations](../../workers/stats/migrations/) 定义的表和字段。部署使用新增表或字段的版本前，维护者先对目标数据库应用对应迁移。Pages 工作流不会自动执行远程迁移。

运行行为以 [`wrangler.toml`](../../workers/stats/wrangler.toml) 和当前代码为准。`/health` 用于核对 registry 指纹，不查询 D1。数据库和限流绑定、发信配置、平台权限及验收由维护者管理。SQL 查询与数据清理见 [D1 热路径与用量](d1-usage.md)。

## 提醒、反馈与运营报告

更新提醒默认要求 Turnstile 验证。部署时，客户端 action、Worker 的预期 action 和允许的站点域名要一致。站点构建只使用公开的 site key。资源反馈使用独立的 `resource-feedback` action。接口和计数口径见[资源反馈与下载异常](../../workers/stats/RESOURCE_REPORTS.md)。

每日运营报告和版本监测复用 Stats Worker 的定时任务。报告数据口径与留存见[每日运营邮件与游戏版本监测](../../workers/stats/DAILY_OPERATIONS.md)。基础设施采样、私有报告和平台凭据由维护者管理。


## 统计和管理接口的隐私边界

- 生产建议单独绑定 `RATE_LIMIT_HASH_SECRET`（至少 32 字节独立随机值，用 Secret 管理）。未设置时，现有部署使用服务端管理密钥与独立命名空间计算每日 HMAC，避免公开固定盐。两者皆缺失的本地环境只有实例内随机密钥，不提供跨实例限流一致性；轮换会刷新当期限流键。不要向客户端、日志或仓库写入任何原值。
- 来自边缘的资源统计在访客去重之外，按短期网络摘要、资源增加 30 分钟内 60 次请求上限，避免将同一校园出口的所有用户视为一个人；每次有效资源事件额外执行一条带索引的原子限流语句。该限制不影响文件本身的传输。管理、运维和快照接口共享认证失败限流，成功请求不消耗失败额度。
- 提醒附言及旧表目前未自动清理。涉及个人数据的历史清理先核对使用方和备份保留范围，测试恢复，取得维护者授权后再单独迁移。无需为常规代码发布清空历史数据。
