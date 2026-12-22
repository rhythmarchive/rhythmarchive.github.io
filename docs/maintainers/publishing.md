# 内容发布与维护

本文面向正式站点维护者。第三方贡献通过分支和 PR 参与，见[贡献指南](../../CONTRIBUTING.md)。提取、ROS 上传、私有运维应用与源输入由维护者在公开仓库之外管理。

## 日常流程

日常低风险维护使用 `main`：确认子仓库和 Git 状态 → `git fetch` / `git pull --rebase origin main` → 集中修改 → 必要检查 → 一个逻辑提交 → 一次 `git push origin main` → 自动部署 → 简短线上确认。保留无关改动，只暂存明确路径。高风险评审或明确要求时使用分支和 PR；保护规则拒绝推送时，查看实际错误及 Settings → Rules → Rulesets，不绕过保护或强推。

标准 Git 凭据独立于 gh、插件和浏览器登录；日常发布使用正常 Git 流程。维护者的私有工作区与 scratch 生命周期由工作区规则管理，不是公共项目的安装前提。

## 检查范围

| 变更 | 本地检查 |
| --- | --- |
| 文档 | `git diff --check` 与链接检查 |
| 页面、样式、小功能或修复 | `npm run check:fast`，行为变化补相关测试 |
| 普通资源、元数据、Browse、Updates | `npm run update:fast`；私有 Tooling 仅核验本批新增 ROS 对象 |
| 仅公开 registry 数据 | `npm run stats:registry:check` |
| Worker 逻辑、配置或 D1 | `npm run worker:check` |
| 共享契约、生成器、构建、Actions、基础设施、ROS/发布机制、大规模数据或明确全面审计 | `npm run ci:check` 一次 |

检查深度由实际改动决定。普通内容维护不要求历史对象全量校验、Admin 同步或独立发布证据包；后续文档修改不使已有代码验证失效。

## 内容与部署顺序

Catalog、Browse、Updates 与 `publishedAt` 在首次正式提交前一起准备。时间线规则见[更新记录模型](../update-timeline.md)。`publishedAt` 是内容更新时间，Pages 完成时间只用于验证；成功发布后不因时间戳、记录、审计字段或 Admin 副本再次提交。第二次推送用于真实部署失败、线上内容错误或明确要求。

常规文档推送仍会构建 Pages，并运行流量检查和 smoke。`workers/download/` 或 `catalog/r2-downloads.json` 变更时，先部署下载网关。公开 registry、Stats Worker 代码或配置、共享 UUID 或提醒运行代码变更时，先部署 Stats Worker 并核对 `/health.registryHash`，再发布 Pages。仅 registry 变更时执行数据检查。一般页面、Browse、Updates 或 Catalog 时间戳改动不会单独触发 Stats Worker 部署。具体条件见 [Pages 工作流](../../.github/workflows/pages.yml)。

registry 与对应 Catalog 一起提交。registry 和公共投影由生成器维护。

内容检查逐文件检查 Catalog 索引和分片的大小。达到 30 MiB 时提醒，超过 45 MiB 时停止校验。需要检查暂存的实际字节数时，运行 `git cat-file -s :catalog/<文件>`。待推送范围中的历史 blob 也适用 [GitHub 文件大小限制](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github)。

## 对应源码

Pages 工作流把本次检出的公开提交 URL 作为 `SOURCE_URL` 传给站点构建和实际部署的 Worker。Pages 许可页和各 Worker 响应的 `Link` 标头公布各自的源码版本。新增链接不查询 D1、R2 或外部服务。浏览器仅在访问许可页时读取完整许可证。

自行部署时，使用能够免费取得当前构建完整对应源码的 URL。Pages 构建从环境读取 `SOURCE_URL`，Worker 发布通过 Wrangler 的 `--var "SOURCE_URL:$SOURCE_URL"` 传入该值。分开发布时分别设置对应版本，部署后检查许可页的源代码链接与 Worker 响应标头。

## 更新提醒周期收尾

仅 `main` 的 push 在 Pages 构建和部署成功后执行 `resolve-reminders`。收尾脚本比较推送前后的 `catalog/updates/index.json`，按游戏处理新增 ID、`kind=update`、`items` 非空且 `publishedAt` 晚于该游戏已有时间线的记录。

收尾范围是 Stats Worker 接受的全部公开游戏，取自生成的 [registry](../../workers/stats/src/public-resource-registry.ts)，接入新游戏时无需另改名单。新增记录的游戏不在 registry 中，或缺少 ID、时间无效时，收尾任务会在关闭任何周期前报错。

仅修改元数据、代码、样式、baseline 或旧记录不会关闭周期。补录较早的记录也不会关闭周期。失败部署、没有比较基线的推送和 `workflow_dispatch` 不自动收尾。

收尾以该次工作流所有尝试中首次成功部署 Pages 的完成时间为界，只结算截至该时间的提醒。同一周期内在此之后收到的提醒转入新周期，保持待处理并继续发送通知。收尾失败会单独标记，已发布的 Pages 继续提供服务。

发布失败，或收尾因网络、凭据等临时原因失败时，修复后重跑原来的 push 工作流。重跑使用原提交的脚本，因此脚本自身有缺陷时，先发布修复，确认该次发布的 Pages 和 Stats Worker 任务（如有）都已成功，再手动运行 [Settle update reminders](../../.github/workflows/settle-reminders.yml)，填写原 Pages 运行的 ID。游戏、比较基线和截止时间都从该次运行读取。默认只报告将发生的变化，确认后勾选 `apply` 再执行。重复执行不会关闭之后的周期。

关闭周期后，下一次有效提醒建立新周期，周期计数从 1 开始，游戏累计有效提醒数保留。Worker 配置与迁移见[运维说明](stats-operations.md)。


## 网站正式版本

版本以 [CHANGELOG.md](../../CHANGELOG.md) 为准，正式发布时同步根包名下的版本和锁文件。确认 Pages 对应的提交上线并通过检查后，再为该提交建立同名注释标签（例如 `v5.0.0`），GitHub Release 说明指向对应版本记录。补历史标签前先用发布记录核对提交，不以当前 HEAD 替代，不覆盖现有标签。网站版本不同于 APK 标签；日常资源与修复不自动打标签或发公告。
