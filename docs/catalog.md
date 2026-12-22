# Catalog 与公开数据

`catalog/` 保存公开资源的正式源数据。字段定义在 [`schema.ts`](../packages/domain/src/schema.ts)，跨记录引用校验在 [`validation.ts`](../packages/domain/src/validation.ts)。候选提取清单与私有发布输入不是网站的直接数据源。

## 文件布局

- `catalog/index.json` 保存 Catalog 全局字段、`storageVersion`、游戏清单和各数组的顺序。逻辑 schema 保持 `1.0`。
- `catalog/games/<game>.json` 保存该游戏的 Resource 及其 Variant 和 Rendition。
- `catalog/objects/0.json` 至 `catalog/objects/f.json` 以 SHA-256 首位分片，保留共享及尚无 Rendition 直接引用的 Object。

索引的四条顺序序列以逗号分隔 `分片:条数` 片段。读取每个片段时从对应分片继续取记录，恢复完整数组的既有顺序。维护脚本统一使用 [Catalog 存储模块](../packages/domain/src/catalog-storage.mjs)，并兼容旧提交的单文件格式。改动数量、分片归属或顺序时使用维护脚本更新索引和分片。只纠正现有记录字段时可原位置编辑游戏分片。

写入器先暂存变更，再替换分片并最后写入索引。读者遇到活跃或中断写入的锁文件会停止读取。若进程在写入时中断，先确认写入进程已停止，通过 Git 与备份核对并恢复一份完整快照，再移除锁文件。

## 数据模型

| 实体 | 表达内容 | 身份与关联 |
| --- | --- | --- |
| Resource | 游戏中的逻辑资源、名称、别名、来源与生命周期 | 稳定 UUIDv7 |
| Variant | 同一资源的难度、活动等语义变体 | UUIDv7，引用 `resourceId` |
| Rendition | 某变体的原图、高清图、缩略图等文件用途 | UUIDv7，引用 `variantId` 和 `objectId` |
| AssetObject | 实际文件字节、格式、尺寸、大小及出处 | `sha256:<digest>`，含不可变 `objectKey` |

关联链为 Resource → Variant → Rendition → AssetObject。逻辑资源身份、字节身份、文件用途、下载文件名与公开 URL 各有职责：修改标题或下载名不需要更换资源 ID；相同文件可被多个 rendition 引用。UUID 保持详情链接稳定，SHA-256 标识内容，存储 URL 由对象键和公开存储地址构造。

`provenance` 记录来源及证据；来源不明确的版本或变体含义不应被当作已确认元数据。游戏标识受 `Game` 枚举与站点配置约束，新增游戏的步骤见[接入新游戏](game-onboarding.md)。

## Browse 与公共投影

`catalog/browse/` 补充游戏特有的曲目、分类、排序及展示语义。站点在构建时把这些数据与 Catalog 结合成 `PublicSiteData`、搜索索引、图库和下载投影，入口见 [`site-data.ts`](../apps/site/src/lib/site-data.ts)。浏览器消费投影，不直接消费提取器输出。

几个常见的玩家侧名称对应如下；这些值用于 schema 的 `resourceType`，也用于站点分类 `category`：

| 玩家侧名称 | 代码值 |
| --- | --- |
| 曲绘 | `jacket` |
| 角色立绘 | `character-portrait` |
| 剧情 CG | `story-cg` |

分类显示名由 [`game-config.ts`](../apps/site/src/lib/game-config.ts) 定义，个别游戏会使用专属名称，例如 Rotaeno 的 `character-portrait` 显示为“驾驶员立绘”。

公共投影只包含可展示的资源、名称、别名、预览、下载和经确认的元数据。生成目录 `apps/site/public/data/` 与 `apps/site/dist/` 可以重建；数据纠错发生在源数据或投影逻辑中。

页面隐藏不等于保密：Git 中的 Catalog 本身公开，已知对象键也不能充当访问控制。绝对本机路径、凭据、私人输入和内部存储诊断不属于公开数据。真正私密的输入和对象位于公开仓库之外。

## 数据变更

元数据纠错尽量保留资源、变体及文件身份。新增资源需要可核对的出处和完整引用，避免为清理名称重新生成 UUID 或移动不可变对象键。现有检查覆盖 schema、稳定详情路由、Object/Rendition 引用、公共 URL、下载文件名与 Browse 投影。

只修改 Resource 的 `metadata.updateDate` 时，从仓库根运行 `npm run browse:check -- --refresh-catalog-dates`。此命令核对与 HEAD 的差异并验证现有 Browse，只有日期字段发生变化时才同步关联的 Catalog 摘要。提交对应游戏分片与 Browse manifest 的差异。涉及标题、曲师、分类、资源增删等字段时，先核对对应 Browse 来源和投影。

Phigros 曲绘的正式标题使用已核实的原生 `GameInformation.SongBase.songName`，曲师保存在独立的 `composer` 字段。历史文件名可作为来源或搜索别名。

常见数据类贡献可以从已有资源的标题、别名、出处纠错或 Browse 分类与排序问题开始：先定位对应 `resourceId`，附上游戏版本和可核对证据，再提交 Issue 或聚焦的 PR。正式新增游戏由维护者协调契约适配、来源整理与发布；第三方可以提出建议和证据，无须执行私有提取、ROS 上传或生产凭据操作。

Catalog/Browse/更新记录改动使用 `npm run update:fast`；仅检查公开 registry 使用 `npm run stats:registry:check`。时间线的批次语义见[更新记录](update-timeline.md)，上传和正式发布见[维护者发布说明](maintainers/publishing.md)。
