# 授权范围

项目源码 Copyright © 2026 Rhythm Archive contributors。项目有权授权的源码随附 [GNU Affero General Public License 第 3 版](../LICENSE)，SPDX 标识为 [`AGPL-3.0-only`](https://spdx.org/licenses/AGPL-3.0-only.html)。

| 内容 | 授权 |
| --- | --- |
| 网站、共享模块、下载网关、统计 Worker、APK 更新器 | 项目有权授权的 Astro、HTML、CSS、JavaScript、TypeScript 和 SQL 源码，以及用于构建、测试、安装和部署的项目代码及配置，适用 AGPL-3.0-only。 |
| 资源数据库 | `catalog/` 中的 Catalog、Browse、更新条目和镜像清单，以及站点数据投影和生成的统计资源登记表，保留各自适用的权利。本仓库未对数据库或其汇编授予开放数据许可。 |
| 游戏素材 | 游戏名称与商标、曲绘、角色图、剧情文本与 CG、游戏图标、音视频及 APK 的权利归各自权利人。预览、裁剪、截图及超分辨率版本仍受其来源作品的权利约束。这也适用于 README 示例图和仓库内的游戏图片。 |
| 项目标识 | Rhythm Archive 的名称、标识、favicon 和包含标识的图形保留适用的品牌和标识权利。以本站名义运营或表示官方背书须另行获得许可。 |
| 站点及托管服务 | 源码许可的范围限于软件。线上 API、对象存储与 CDN、提醒和邮件服务、账号、配额、凭据、统计数据库记录及用户提交内容依各自适用的条款和权利处理。 |

各文件中已有的第三方权利与许可声明继续适用。上述范围以本仓库的许可采用版本为起点。历史提交中的第三方内容、贡献和署名仍由其原有权利和许可管辖。独立的私有管理仓库、资源生产工具和工作目录在本仓库的授权范围之外。

游戏素材的使用和传播仍须遵守相关权利人的政策与具体授权。例如，鸽游的《Phigros》社区工具规范明确要求，组织传播游戏素材及其他第三方内容须先获得授权。[《Phigros》同人创作及第三方项目规范（2026 版）](https://www.bilibili.com/opus/1243010548197490696)

## 第三方软件和字体

本仓库的[站点锁文件](../package-lock.json)、[Stats Worker 锁文件](../workers/stats/package-lock.json)和 [APK 更新器锁文件](../tools/arcaea-apk-updater/package-lock.json)记录各版本依赖及其声明的许可证。分发第三方代码、字体或二进制时，遵守随该版本发布的 LICENSE、NOTICE 及其他适用义务。

- Astro、Zod 和浏览器打包下载使用的 fflate 按 MIT 许可分发。AWS SDK、TypeScript 和 sharp 按 Apache-2.0 分发。Wrangler 可按 MIT 或 Apache-2.0 使用。
- 构建工具链中的 Lightning CSS 按 MPL-2.0 分发。sharp 的预构建原生依赖含 LGPL-3.0-or-later 的 libvips 等组件，具体组合随平台变化。工具链组件与浏览器分发的站点包分别适用其各自的许可。
- 仓库内的 Outfit 字体按 [SIL Open Font License 1.1](../apps/site/src/assets/fonts/OFL.txt) 分发。Pages 的「源代码与许可」页提供随站点分发的 Astro、Vite、fflate 和 Outfit 的许可证及版权声明，以及相应版本的第三方程序源码链接。

## 取得对应源码

官方站点页脚的「源代码与许可」通往当前 Pages 构建的源码版本。统计与下载 Worker 的 HTTP 响应以 `Link` 标头提供各自构建的源码版本。源码仓库包含构建及运行公开程序所需的项目脚本、配置和锁文件。

部署修改版本时，应按 AGPL 第 13 条向通过网络与该版本交互的用户显著提供免费取得其对应源码的方式，包括适用的构建和安装脚本，以及许可证要求提供的组合依赖源码。配置方式见[发布说明](maintainers/publishing.md#对应源码)。

游戏素材或权利相关问题可通过[意见反馈](https://rhythmarchive.github.io/feedback/)联系项目。
