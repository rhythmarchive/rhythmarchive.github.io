# 参与贡献

- 资源纠错、下载问题或网站使用建议，可以通过[意见反馈](https://rhythmarchive.github.io/feedback/)提交。资源纠错请附页面链接、游戏版本和可核对的来源。
- 代码问题或改进建议请在 [GitHub Issues](https://github.com/rhythmarchive/rhythmarchive.github.io/issues) 讨论。请附页面和复现步骤，并说明预期结果与实际结果。较大的功能、数据模型或部署改动，建议先开 Issue 讨论范围。

## 本地运行

需要 Node.js 和 npm，建议使用 Node.js 24（如用 22.x，至少 22.13）。先 fork 仓库、克隆自己的 fork，再到仓库根目录运行：

```sh
npm ci
npm run site:dev
```

打开终端显示的本地地址。启动时会从 Catalog 生成站点数据。默认图片来自公开对象存储，浏览器需要网络访问图片。静态页面可以独立运行。需要验证浏览量等统计交互时，使用[本地模拟服务](docs/development.md#本地模拟统计)。

需要验证构建结果时，在根目录依次运行 `npm run site:build` 和 `npm run site:preview`。

## 找到修改位置

| 内容 | 入口 |
| --- | --- |
| Astro 页面、共享组件和浏览器交互 | [`apps/site/src/`](apps/site/src/) |
| Catalog、Browse 和更新记录 | [`catalog/`](catalog/) |
| 共享类型、数据校验和对象 URL | [`packages/domain/src/`](packages/domain/src/) |
| 统计与提醒 API、D1 | [`workers/stats/`](workers/stats/) |

[开发文档](docs/README.md)按主题提供入口。纠正资源数据时，请尽量保留既有 ID，附上可核对的来源。`apps/site/public/data/` 和 `apps/site/dist/` 可重建，请改对应源数据或代码。提交前检查 diff，排除游戏安装包、个人存档、凭据、本机路径和临时报告。

例如，纠正曲目在游戏中的上线日期时，按版本或资源 ID 找到 `catalog/games/<game>.json` 中的记录。若只改 `metadata.updateDate`，在 `npm run update:fast` 前运行 `npm run browse:check -- --refresh-catalog-dates` 同步 Browse 摘要。`catalog/updates/index.json` 的 `publishedAt` 记录本站收录时间，纯元数据纠错无需新建收录批次。其他字段按 [Catalog 数据说明](docs/catalog.md#数据变更)处理。

## 验证改动

| 改动 | 检查 |
| --- | --- |
| Markdown 文档 | `git diff --check`，检查相对链接 |
| 页面、样式、小功能或修复 | `npm run check:fast`，交互变化补相关测试 |
| Catalog、Browse 或更新记录 | `npm run update:fast` |
| Stats Worker 逻辑或配置 | `npm run worker:check` |
| 仅公开 registry 数据 | `npm run stats:registry:check` |
| 共享契约、构建、Actions、基础设施或大规模数据变更 | `npm run ci:check` |

测试位置和单文件运行方式见[开发说明](docs/development.md#验证与测试)。

## 提交 Pull Request

新提交采用 `类型(范围): 摘要`，范围可省略。类型选 `feat`、`fix`、`content`、`docs`、`ci`、`test`、`chore` 或 `refactor`。例如 `fix(search): 保留返回列表时的查询词`。每次提交只做一件事，不重写已有历史。

在自己的 fork 建分支，完成改动后向本仓库的 `main` 提交 PR。每个 PR 聚焦一个问题，说明改动、效果和已执行的验证。界面改动请附合适的截图，数据纠错请附来源。

提交适用范围内的原创源码时，请确保你有权依 [AGPL-3.0-only](LICENSE) 提交，并按该许可证提供贡献。引入第三方代码须说明来源与许可证，并保留适用的声明。资源数据和游戏素材依各自的权利和许可处理，详见[授权范围](docs/licensing.md)。

合并后的发布由维护者负责。发布流程和 Coding Agent 的规则在[文档导航](docs/README.md)中有独立入口。
