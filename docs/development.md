# 架构与本地开发

Rhythm Archive 以 Astro 生成静态页面。浏览器执行搜索、筛选、收藏和 ZIP 打包。独立的 Stats Worker 提供统计、更新提醒和站内反馈 API。

## 目录与数据流

| 目录 | 职责 |
| --- | --- |
| `catalog/` | 资源 Catalog、Browse 语义和更新记录的公开源数据 |
| `packages/domain/src/` | Zod 数据契约、身份、校验和对象 URL 规则 |
| `apps/site/src/` | Astro 页面、共享组件、公共投影与浏览器脚本 |
| `apps/site/scripts/` | 数据生成、内容校验、流量预算和构建 smoke |
| `workers/stats/` | Worker 路由、公开资源 registry、D1 migrations 和测试 |
| `tools/` | 公开 Browse 校验与独立 Arcaea APK 更新器 |
| `.github/workflows/` | PR 检查、Pages 发布、APK 自动更新及用量采集 |

[Catalog 索引与分片](catalog.md#文件布局)经 `site-data.ts` 与 `catalog-projection.ts` 转为 `PublicSiteData`，再结合 `catalog/browse/` 的游戏语义与 `catalog/updates/index.json` 的时间线。`generate-public-data.ts` 将图库、搜索、榜单卡片及批量下载数据写入 `apps/site/public/data/`；Astro 构建生成 `apps/site/dist/`。

图库卡片使用预览图，原图和高清图在详情或明确下载操作中提供。批量下载元数据按分类拆分并延迟读取，ZIP 在浏览器打包，图片由公开对象存储或下载网关提供。相关预算由 `traffic:check` 检查实际构建产物。

`generate-stats-resource-registry.ts` 从公开投影生成 Worker 使用的资源与游戏 registry。Worker 仅接受当前公开资源的统计写入；Catalog 中存在的 ID 不必然出现在公开投影中。

## 本地环境

启动、构建和预览见[贡献指南](../CONTRIBUTING.md#本地运行)。静态站点可用公开仓库和默认图片源独立运行。

| 变量 | 用途 |
| --- | --- |
| `PUBLIC_ROS_BASE_URL` | 公开图片对象存储地址；默认值见生成器 |
| `PUBLIC_STATS_API_URL` | 统计 API 地址，本地 Worker 通常为 `http://127.0.0.1:8787`；未配置时隐藏统计展示 |
| `PUBLIC_UPDATE_REMINDERS_ENABLED` | 更新提醒入口开关 |
| `PUBLIC_UPDATE_REMINDERS_TURNSTILE_SITE_KEY` | 更新提醒和站内反馈使用的公开 Turnstile site key |

`PUBLIC_*` 只填写可公开的值。需要运行真实 Worker 时，见 [Stats Worker 本地开发](../workers/stats/README.md)。

### 本地模拟统计

在仓库根目录开两个终端。第一个启动仅监听本机的模拟服务。

```sh
node --import tsx apps/site/scripts/mock-stats.mjs
```

在第二个终端指定模拟地址，再打开 `http://127.0.0.1:4321`。以下分别为 PowerShell 和 Bash 命令。

```powershell
$env:PUBLIC_STATS_API_URL = 'http://127.0.0.1:4322'
npm run site:dev -- --host 127.0.0.1 --port 4321
```

```sh
PUBLIC_STATS_API_URL=http://127.0.0.1:4322 npm run site:dev -- --host 127.0.0.1 --port 4321
```

- 默认 `--scenario mixed` 按资源 ID 返回稳定的普通值、零值、极大值或缺失记录。`--scenario normal` 只返回普通值。
- `--scenario failure` 让资源统计批量查询和热榜持续返回 503。`--scenario fail-once` 让两类查询各自第一次有效请求失败，后续可验证重试。`--delay-ms 2000` 可观察数据延迟到达时的排版。
- 热榜使用当前公开资源 ID，支持近 7 天和总榜。首页汇总请求包含资源浏览和下载数。需要验证旧 Worker 缺少浏览总数时，加 `--legacy-site-stats`。
- 如需换端口，同步调整模拟服务的 `--port` 和 `--site-port`、Astro 端口与 `PUBLIC_STATS_API_URL`。模拟服务只接受指定的本地页面来源，事件使用固定响应。

检查结束后停止两个进程。在同一个 PowerShell 窗口继续开发时，可用 `Remove-Item Env:PUBLIC_STATS_API_URL` 清除本次设置。

## 验证与测试

页面交互和数据投影的测试在 [`apps/site/tests/`](../apps/site/tests/)。单文件可用 `node --import tsx --test apps/site/tests/<文件名>` 运行。Worker 测试在 [`workers/stats/tests/`](../workers/stats/tests/)。首次运行 `npm run worker:check` 或 `npm run ci:check` 前，从仓库根运行 `npm ci --prefix workers/stats` 安装 Worker 自己的锁定依赖。下载网关可单独运行 `node --test workers/download/gateway.test.mjs`。

[贡献指南](../CONTRIBUTING.md#验证改动)按改动列出检查。已发布内容和生产环境相关操作见[维护者文档](maintainers/README.md)。


## 交互回归与样式检查

`npm run lint` 检查 CSS 的错误属性、颜色、选择器和重复声明，不强制重排样式。提交交互改动时优先验证可见结果，不用正则锁定组件源码写法。运行 `npm run site:build` 后使用 `npm run test:browser`，测试只从构建目录读取站内页面，并替代外部图片和下载请求，不发送生产统计。需要本机安装 Chrome 或 Chromium；非标准路径可设置 `CHROME_PATH`。
