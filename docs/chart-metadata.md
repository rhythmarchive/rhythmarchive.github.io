# 谱面资料与版本复核

Berry Melody 首次采用 3.3.7 分包内原生 `SongPackage/*/Info`：245 首、766 张谱面。`Level` 保留显示等级，常规难度及 VOID 的 `DLevel` 作为定数，署名来自 `Artist` / `Painter` / `Charter`。DREAMY / FOOL 的 0、0.001 不参与定数筛选；特殊显示等级照原文保留。原生 `/enter`、`/slash` 与 `/"` 转义在提取时解码。曲绘通过 Resources / Addressables 的精确 Header 引用关联，不采用谱面文件中的占位曲名。今后更新须重新核对全表。

Catalog 的 `metadata.charts` 是详情页和筛选的共同来源。继续使用现有详情区块、Gallery/Browse 筛选和 RangeHistogram，不建立第二套组件或浏览器端第三方查询。卡片投影只携带筛选需要的字段；物量、署名、来源留在详情页。

## 字段与更新规则

- `difficulty` 是谱面档位；`level` 是游戏显示等级；`constant` 是有来源的定数，显示一位小数。三者不能互相代替。Phigros 原始小数 `level` 来自原生定数，投影时分离显示等级和定数；Orzmic 原生 `difficulty` 是显示等级、`level` 是定数。
- Orzmic 的原生 `MusicDatas.Difficulties` 四个槽位依次为 EASY、NORMAL、HARD、SPECIAL；Catalog 的 `difficultyName` 保留档位名，公共投影以它作为 `difficulty`，原有显示等级和定数保持独立。空槽位不会使后续档位前移；未知槽位阻止提取，不猜名称。本次为 223 项曲绘的 665 张谱面补齐名称，等级、定数及物量均与保留的 3.17.0 原生快照逐行核对。
- `notes` 是来源声明的物量。Rizline 的击打数与 `combo` 最大连击分开；Dynamix 客户端 `CMap.combo` 记作最大连击，Wiki 物量与其不一致时不合并。
- `noter` 是谱师，Rotaeno 旧字段 `artist` 的谱师语义在投影中归并。`fieldSources` 保存逐字段来源，`sourceUrl` 提供可访问的社区资料链接；一个社区链接不代表所有字段都由社区提供。
- `metadata.chartDataVersion` 是**本次核对所针对的资源版本**，不是新增曲目的加入版本，也不是抓取日期。`chartDataUpdatedAt` 记录核对日期。`gameVersion` 等原有加入版本保留。
- 每次游戏更新都重新核对**已有谱面**和新增谱面；比较完整的定数值，不以等级未变、物量相同、网页刚抓取或网页最近修改为“定数未变”的证据。注意区服、平台、重制/Legacy/特殊谱面以及同名不同曲师。
- 优先采用目标版本客户端原生字段。社区来源需核对其适用版本、当前汇总表和改定数历史；旧页面不能优先于已更新的汇总表。无法证实现行、身份不唯一或来源冲突的定数留空，保留已确认的其他字段。存在精确定数的游戏不得用等级填补缺值，不得把未定级填成 0。经原生数据确认仅有整数等级的 Dynamix 使用等级数值生成“谱面定数”柱状图，按 `.0` 显示；这是筛选规则，不向 Catalog 写入虚构精确定数。
- 内容检查将 `chartDataVersion` 与既有 Browse manifest 的 `sourceVersion` 对齐；没有正式 Browse 的游戏采用 Updates 的最新版本（含 baseline）。升级版本后，旧标记会使 `content:check` / `check:fast` 失败。完成上述复核或移除未确认定数后才能推进标记，不能只改版本字符串消除失败。
- 定数变更写入 Catalog 后，详情、范围边界和直方图从同一快照生成。按现有流程刷新 Browse 的 Catalog 哈希绑定和公共投影；无需新增资源对象、ROS 上传或运行时请求。

## 历史复核记录

以下记录保留当时核对的版本、来源和结论。当前规则见[字段与更新规则](#字段与更新规则)。

### 2026-12-13 曲绘关联与谱面资料复核

- Arcaea 7.3.1c 按 songId 和难度档位补入[定数表](https://wiki.arcaea.cn/Template:ChartConstant.json)已收录的 9 首歌、34 张谱面，跳过空档和旧值。UNDERTALE 追加包的 Spider Dance、Spear of Justice 和 ASGORE 各有两种排版，按 APK 文件哈希对应到现有资源。默认图使用 1080_base.jpg，另一版保留 1080_base_256.jpg。随机选曲与新手教程是功能图，不计入普通歌曲。Phigros 的 Random 有多种谱面，共用曲绘，六条来源记录不代表缺六张图。
- 旋转音律 3.0.0 按[星际航行 S1 公告](https://www.taptap.cn/moment/878054904671764573)和[曲目表](https://wikiwiki.jp/rotaeno/楽曲一覧)核对《晨風》和《Creature》。同批两首中，creature 对应同名曲，aubade 据此对应《晨風》。另补《芙蓉之夢》两版的第四章归属。上述航行曲和《花たちに希望を》《Karashidane》《Synthesis.》的显示等级取自曲目表，不据此推算定数。
- 旋转音律另有四张旧曲绘。先从 3.0.0 曲目表排除已匹配曲名，再将各单曲页封面与 APK 内的 Cover Hd 逐一比对，并核对音频节拍。hyun-jrpg 对应《Eclipse》，kenka 对应《献花》，kouen 对应《紅煙》，the-golden-heaven 对应《至高天海 ペル・オケアノス》。加入日期采用[曲目表](https://wikiwiki.jp/rotaeno/楽曲一覧)的版本日期。《献花》《紅煙》的单曲页年份与版本时间不符。仅采用单曲页与[定数表](https://wikiwiki.jp/rotaeno/譜面定数表)一致的 III、IV 定数，汇总表标注收录至 2.99.0，未覆盖这四首的 I、II。
- 范式：起源 5.0 的 Reincarnate、Akhirah、Microcosmic Evolution 属于[焚き火の箱庭](https://wikiwiki.jp/paradigm_/)活动。沿用站内日文分类，按[活动曲公告转载](https://xitter.gq/owothetomato/reposts)核对署名，Akhirah 的曲师为 ZxNX。
- Dynamix 3.20.01 的 124 条曲绘按资源计数，同曲不同难度图可分别计入。54 条对应[未收入活动包的歌曲](https://w.atwiki.jp/dynamix2ch/pages/486.html)，57 条按基础曲名对应[Rank 或分享解锁表](https://w.atwiki.jp/dynamix2ch/pages/25.html)，11 条对应 Wave Test，RE:IGNITE-Republic of Gamers 属于[特别联动](https://w.atwiki.jp/dynamix2ch/pages/37.html)。解锁方式不写入曲包字段。剩余《星の王子様と「僕」》的独立 MEGA 资源为 _song_StarPrince_2，[Fantasy 曲包表](https://w.atwiki.jp/dynamix2ch/pages/36.html)仅列基础三档，暂不继承原曲归属。

### 2026-11-20 Rizline 2.8.0 复核

国服 2.8.0 对应资源版本 `v146_2_8_0_fda1c11c76P`。按 v146 原生 `Default.charts` 逐项核对 v145 的 453 条谱面记录，档位、定数与谱师原始字段一致。新增「篇章 - 边际线」六首曲目的 18 张谱面及《Daydream》SP，击打数沿用 Tap、Catch 各一次和 Hold 首尾各一次的计数规则。SP 采用原生难度文字「砖」，定数留空；原生谱师字段是本地化键，等待可核实署名。

### 2026-11-20 Phigros 4.1.0 复核

从本版 APK 的 `GameInformation.SongBase.difficultyRaw` 逐首比对 328 首既有曲目。唯一的定数变化是《Inverted World》新增 AT，定数 16.5。新增《OMG》和《STARGAZERS》的定数、谱师和画师来自同一原生对象，八张新增谱面的物量按原生谱面的 `notesAbove` 和 `notesBelow` 合计。vivid/stasis 精选集的曲目归属和顺序来自同版章节清单。

### 2026-11-17 Arcaea 7.3.0c 复核

按正式 Browse 的资源 ID 与 APK songId 关联，逐一复核 1,864 个已采用定数。当前中文维基完整定数数据中，felys PST 为 3.0、INTERNET YAMERO FTR 为 10.0，修正此前的 3.5、9.9；后者同时得到单曲改定数说明及本版原生显示等级 10 的支持。其余已采用定数一致。这是当前资料复核与纠正，不据此声称这两项在 7.3 才发生调整。

新增九首曲目的 34 张谱面使用本版原生等级、曲师和谱师，并按 songId 及难度绑定当前中文维基 ChartNotes.json 的物量。同名 Renegade 分别以 renegade 与 renegadeark 保持独立，免费曲 renegadeark 属于 Arcaea 曲包。当前 ChartConstant.json 尚未列出九首新曲，时长与曲绘画师也未获得可核实字段，继续留空；逐曲缺项和本次来源快照保留于 Workspace input/source/20261117-arcaea73，供后续补齐。chartDataVersion 为 7.3.0c，旧曲加入版本保留。

### 2026-12-06 Paradigm: Reboot 5.0

D188 清单中的 3,296 个下载包均存在。相较 D176，2,697 个既有曲目资源包的 SHA-256 一致，新增 12 首并有 5 首旧曲的谱面新增或变更。曲名来自 D188 的 LFS 路径，BPM、偏移及档位存在性来自原生谱面，新曲时长来自完整音轨 `AudioClip.m_Length`，显示值四舍五入到秒。`SFAKE`、`SQFAKE` 和 `EFAKE` 已按原始结构核验，不从这些事件推算物量。

未变化谱面沿用已采用的历史字段。GIGANTO MACHINA RBT 更换了谱面，原有等级、定数、物量和谱师等待新版本资料核验。APK 中查到 `SongMeta` 脚本类型和部分曲目的本地文本，未找到对应的逐曲署名、曲包归属或谱面定数记录。曲绘与谱面来源、审核通过的四倍图及候补资料清单保留在私有 Workspace 的 `input/source/20261206-paradigm-50`。

### 2026-11-14 Paradigm: Reboot 新曲资料补齐

现行维护资料表已补入 4.13 五首新曲的曲风与时长：GRG REMIX 为 HARD RENAISSANCE／2:53，LucaProject Remix 为 ETHNIC WALTZ／2:55，ぴれんどらー Re：mix 为 FULLFLAVOR／3:16，REDALiCE & aran Remix 为 HARDCORE／2:26，Re：Beyond the End of a Dream 为 EUROBEAT／3:07。按标题与 Remix 曲师逐首匹配，来源快照及哈希保留于原 provenance 的 `20261114-source.xlsx`，公开字段记录来源。显示等级尚未获得可核实字段，继续留空；不从定数推导。此次只补元数据，沿用 4.13 更新 ID 与原时间，曲绘和既有谱面值不变。

### 2026-11-13 Paradigm: Reboot 4.13 复核

4.13（D176）新增《Re：Endless Dreams》五首曲目。按歌曲标题与曲师匹配当前维护资料表，逐一核对 436 首旧曲的 1,331 个已采用定数，均未变化；Indelible Scar MSV 的既有等级冲突尚未解决，定数继续留空。新增五首的 15 张谱面采用同表定数、物量与谱师，BPM 和 offset 来自本版原生谱面。显示等级、时长和曲风未获可靠来源确认，继续留空，逐曲缺项与待复查来源保存在私有 provenance。

原图、经所有者确认的 Real-ESRGAN x4 候选、正式 JPEG、预览、原生谱面以及 D176 清单和维护表快照保存在私有 Workspace 的 `input/source/20261113-paradigm-413`，用于下一版比对及元数据补齐。`chartDataVersion` 为 `4.13`，旧曲加入版本保持原值。纯元数据补充沿用本次更新 ID 与时间。

### 2026-10-31 Arcaea 时长补齐

中文维基当前模板已补入七首 7.1 新曲时长：Voyage to the Future 02:49、Ran 02:46、Ether Drive 02:22、Schra Go (Uchina Time) 02:32、Fatality 02:32、Parallax 02:40、Tr!cK Ma?tEr 02:32。逐项补入现有 length 字段并保留来源链接。五首画师仍标为未显示，继续留空等待可核实署名，跟进清单仅保留这五处。定数、物量、原图、超分与更新记录均保持原值。

### 2026-10-30 Arcaea 新曲资料补齐

采用 Arcaea 中文维基当前页面，补齐 7.1.0c 新增七首曲目的 28 个谱面定数及 28 个物量，并补入现已署名的 Parallax（PAN.D）、Tr!cK Ma?tEr（nonokuro）曲绘画师。当前 APK 的等级、曲师与谱师保持优先，逐谱核对 Wiki 等级后才合并；合并的定数和物量逐字段记录对应页面修订链接。此前暂缺的 undefined PST/PRS、~_+ PST、Château de cartes 四档共七个定数也已从可访问的中文单曲页恢复，同时补齐 Château de cartes 的四档物量。另补入上述旧曲页面已确认的画师与时长，曲包展示使用可读名称，原有资源和超分关联不变。

Wiki 仍将七首新曲的时长标为空，五首的画师标为未显示；这些字段继续留空并记录具体缺项以供后续复查。更新时缺少新曲元信息须在发布后主动复查补齐，不能以初次留空或访问失败永久结案。元数据补充沿用已有更新记录与时间，不新增更新动态。

### 2026-12-11 Rotaeno 3.0.0 更新复核

Rotaeno 3.0.0 重新读取 Journey map 原生 SongDataSO / StandardChartDataSO，覆盖 62 首（2.99.0 为 48 首）。与 2.99.0 相比，已有曲目仅三处定数变化：Oldschool Tentacles IV 13.6→13.7、SEQ Unleash Knockout IV 13.9→13.7、Silver Linings IV 12.5→12.9；其余已采用定数不变。Silver Linings IV 的显示等级仍为社区表的 12，等现行定数表确认后再调整。

新增 14 首的定数与谱师来自本版原生字段，显示等级来自 [Wiki 楽曲一覧](https://wikiwiki.jp/rotaeno/楽曲一覧)（ver.3.0.0），两者四档全部吻合；其中 cotton-rose-dream 与 sketchpad11 也借此对应到《芙蓉之夢》《sketchpad!! ♬˚.★》。AIR 不在本地地图数据中，显示等级仅来自 Wiki。花たちに希望を、Synthesis.、Karashidane 只有曲名与曲包得到确认；aubade、creature 的曲名、曲师未得到任何来源确认，保持“曲目信息待核实”。新曲画师除 AIR 外 Wiki 均未列出，继续留空。

本次视觉小说（Naninovel）内容的大部分 CG、背景与立绘不在 APK 本地包中，只收录了本地可读的 Far away 主视觉 CG。Hoppe 湖畔默认款立绘同样只存在于远程包，暂缺；黑色款已收录。原图、预览、原生谱面清单保留于私有 Workspace 的 `input/source/20261211-rotaeno-300`。

### 2026-10-30 Rotaeno / Paradigm: Reboot 更新复核

Rotaeno 2.99.0 重新读取 12 个 Journey map bundle 及本版共享 bundle 的原生 SongDataSO / StandardChartDataSO。233 个已有曲绘绑定定数与本版数据一致；另有 737 个旧定数未得到本版原生数据或现行社区表确认，暂时留空，保留显示等级、已知物量、谱师与原有加入版本。九张尚未核实档位绑定的图片仍不附上整首歌曲的谱面。新增 Orb Theme、Silvano Theme、The Promised Land (New Era Remix) 的定数来自本版原生字段；OCCHOCO-REST-LESS、Terrasphere 已确认实装，尚缺可靠谱面字段的部分留空。仅有曲绘、未获得本版实装依据的 Doppelganger、-1、+ERABY+E CONNEC+10N 三项包内候选暂不发布。

Paradigm: Reboot 4.12.1（D174）按客户端 song_id 与歌曲、曲师身份复核当前维护资料表的全部 434 首旧曲，已采用定数均未变化；Indelible Scar MSV 的等级冲突仍未解决，定数继续留空。新增 ln(guis·tics)、Remnath 两首曲目的定数、物量与谱师采用同一现行维护表，BPM 和客户端时序事实取自本版谱面。重新读取思春期AI Syndrome MSV 与 Indelible Scar RBT 两个变动的客户端谱面，更新对应原生诊断事实。新曲显示等级与时长等未获独立确认的字段留空，不用定数或音频猜测填补。

本次原图、Real-ESRGAN x4 候选、正式下载图、原生安全元数据及维护表快照保留于私有 Workspace 的 `input/source/20261030-rotaeno-paradigm`，供下次更新重新比对。当前维护资料表来源仍为 [Paradigm 曲目资料表](https://docs.google.com/spreadsheets/d/17cZ63khqX81K0bQ98qSJpwWH_0aTgy5hzjrvp-CRemM/edit)。

### 2026-10-29 APK 更新复核

Orzmic 3.18.0 逐首重读原生 MusicDatas，224 首的显示等级、档位、定数、谱师与物量采用本版数据；旧曲曲绘均未变化，新增《炳烛志·斩邪》。Berry Melody 3.4.1 采用单 APK 的原生 Info 与精确 Resources/AssetBundle 容器引用，当前 245 首、771 张谱面；新增六首 WeBeat 曲目，以及 CATACLYSM (feat. ricono)、c.s.q.n. 的 RUIN（均为 13.1）。已有在包曲目的定数未变。此前六首 Milthm 曲目未出现在本版原生清单，保留历史图片与已知字段，撤下无法确认本版适用性的 21 个定数。重新压缩的旧曲绘继续使用已发布原图。

Phigros 4.0.1.2 将旧 data.unity3d 内的序列化资源改为 APK 内独立文件。本次定位 level0 的 GameInformation（path ID 50），复用已验证的序列化边界核对全部 328 首原生记录：Exoplanetary Mirage 的 IN 定数由 16.8 调整为 16.9，其余定数、谱师和曲目身份未变。对象原始数据仅此浮点值的三个字节以及脚本引用的一个字节不同。Addressables 的 436 项曲绘/头像没有新增身份，新包将原 RGB 图片改为 ETC2 压缩，保留画质更好的已有原图。元数据调整、重新压缩及版本标记不生成内容更新动态。

Arcaea 7.1.0c 将现行高低等级定数表与全部已有谱面重新比对，成功确认的数值均未变化；未被当前汇总表或可访问单曲来源确认的 undefined PST/PRS、~_+ PST、Château de cartes 四档共七个定数暂留空。新七首曲目的等级与谱师采用本版 songlist，未确认的精确定数留空。新旧 Story ordering、Entry 与 story2 CSB 均未变化，不重建剧情布局或派生图；Android 图标相关 426 个资源也与旧版一致。新增来源、原生清单及本批上传源保留在私有 Workspace 的 input/source/20261029-four-games，源 APK 保持只读。

### 2026-10-23 Rizline CDN 版本复核

官方配置确认客户端仍为 **2.7.1**，资源版本为 **v145_2_7_1_3e1bee4b02P**。本批从官方 CDN 的 Addressables 目录定位 `Default` AssetList，逐一核对全部 148 首旧曲的曲名、曲师、画师，以及 444 张旧谱面的完整 `difficulty` 和 `designer`；已有值均未变化。定数与谱师的逐字段来源及 `chartDataVersion` 推进至 v145，原有加入版本、显示等级和社区物量来源保留。

新增 Mind Disorder、DiVE↓FUTURE 两首曲目及六张谱面，歌曲署名、谱师和精确定数均取自该版原生数据。六张谱面的定数依次为 4.0／8.0／13.9 和 5.5／9.0／14.1。击打数从对应 CDN 谱面 JSON 的 `lines[].notes` 计算：Tap、Catch 各计一次，Hold 首尾共计两次；最大连击采用现有 Rizkit 计数规则 `4 × 击打数 − 24`。使用 419kB 的 EZ／HD／IN 原生谱面交叉核对，得到 317／612／914 次击打和 1244／2424／3632 最大连击，均与已有资料一致；全部 444 张旧谱面的已有击打数与最大连击也符合该关系。

当前公开曲库共 150 首、450 张常规谱面，每张都有显示等级、定数、谱师、击打数和最大连击。新曲物量来源标为客户端谱面计算，不采用尚未填写的 Wiki 占位值。AssetList 来源 bundle 的 SHA-256 为 `9378768f37cfc1f8edfa50f8c7edbcaaac9555fa053174e546433029be67404c`，Addressables 目录 SHA-256 为 `a40af8d2c1b2bdc5d634e3ea6ec95a988e9217c25d22914be750c223ebbc4540`；可复核原生清单、六张新谱面与高清曲绘保留在私有 Workspace 的本版 provenance，共享 bundle 缓存用于后续更新复用。

### 2026-10-22 In Falsus 本地版本复核

游戏数字版本为 **1.0.7**。本机 Steam 的 `steamapps/appmanifest_3971950.acf` 记录 build `26126718`，与本批 Browse 来源一致；同一安装的 `infalsus_Data/globalgamemanagers` 中，`PlayerSettings`（path ID 1）对象内唯一的三段版本字符串为 `1.0.7`。游戏库和本批 Updates 使用这个数字版本，Browse 快照及 `chartDataVersion` 保留精确 build 标识。可执行文件的 `ProductVersion` 是 Unity 引擎版本，不能用作游戏版本；旧资源的 `gameVersion` 记录其加入版本，也不能代表当前客户端版本。后续导入应核对这两个本地来源，并通过现有 `--source-version` 参数传入已确认的游戏版本，不采用导入器的历史 `1.0.3` 默认值。

本批采用 Steam build `26126718`（Depot manifest `2074612446327118683`）的原生 `SongData.ChartInfos.Rating`，新增 Disruptor Array、空間創造理論、Megameteor、TECHNOPOLIS 2085、Yume no hajimari 五首曲目的曲绘与 20 张谱面资料。逐一核对已有 297 张公开可用谱面的完整定数，均未变化；原有公开可用性保持不变。当前客户端 320 张可用谱面的原生 Rating 均为整数，公开曲库中的 317 张可用谱面采用已核实的原生定数。谱师仅采用客户端已解析的实际署名，未解析的映射键与未知物量不补写。

`chartDataVersion` 更新为 `Steam build 26126718`，已有资源的加入版本保持原值。原生 SongData 快照和完整歌曲语义清单留在私有 Workspace，供后续版本重新核对；公开字段记录本次原生定数来源。

### 2026-10-21 定数类型复核

“游戏实际使用小数数值”和“官方公开了完整定数表”是两个判断。客户端原生字段可证明小数值存在；社区表中的逆算值不是官方发布的表。不能把资料缺失判断为游戏没有小数定数。

| 游戏 | 已核对的依据 | 筛选规则 |
| --- | --- | --- |
| Arcaea | 当前高、低等级定数表及漏项单曲页；低等级表虽然页头仍标 6.16.0，但已含 DREAD AREA、un、Riven Pilgrimage 等 7.0 曲目，不能整表弃用。定数与 APK 的 `rating` / `ratingPlus` 显示等级不同。 | 保留真实一位小数，PST/PRS 同样参与。 |
| Phigros | 4.0.1 原生 `GameInformation.SongBase.difficultyRaw`，1,042 个正值中 817 个带小数。 | 保留原生定数。 |
| Rizline | 当前官方资源版本 `v144_2_7_1_346654b724P` 的 `Default.charts[].difficulty`，444 个值中 256 个带小数；原生值包括 13.4 等，不只是 `+` 转换。 | 保留原生定数。 |
| Rotaeno | 原生 `StandardChartDataSO.v2InnerDifficulty`。本次重读已有 APK 提取的 242 个值，其中 122 个带小数；这是对原生数值类型的复核，不以旧快照覆盖当前 2.27.0 数值。 | 保留已核实的精确定数。 |
| Orzmic | 3.17.0 `assets/gamedatas` 的 `MusicDatas.Difficulties[].Rating`，623 个正值中 375 个带小数。原生 `Difficulty` 是显示等级。 | 保留原生定数。 |
| Paradigm: Reboot | [全曲表维护者](https://wikiwiki.jp/paradigm_/全曲ソート表)明确区分 `.0` / `.5` 与高等级的 `.0`–`.9`；Rating [研究与计算实现](https://github.com/PRProber/paradigm-reboot-prober-backend#数据来源及计算方式参考)使用这些数值。这是社区测算依据，本次未获得官方公开的完整定数表或原生逐谱定数导出。 | 保留带来源的小数定数，不按整数替代；不宣称维护表由官方发布。 |
| In Falsus | Steam build 25594228 原生 `ChartInfos.Rating` 的保留提取中，300 张可用谱面均为整数 1–15。提取器保留原始数值，不做取整；`LevelSectionIndicator` 另存为显示等级。 | 当前原生整数 Rating 显示为 `.0`；不声称未来版本永远没有小数。 |
| Dynamix | 3.20.01 / CDN 03200101 官方 `_songlist` 的 1,818 个正等级均为整数；保留的原生类型证据声明 `CSongList.MapData.level` 为 `int`。未发现另一个可核实的小数定数字段。 | 恢复整数柱状图，`13` 按 `13.0` 筛选和显示，不新增等级下拉框。 |

Arcaea 本次补入 1,049 个 Resource 谱面定数，562 项曲绘元数据受影响；源曲目清单按歌曲去重后，1,834 张常规谱面的精确定数全部具有明确来源。高等级表已有值与本次完整匹配结果没有差异。低等级表缺少的 `undefined` PST/PRS、`~_+` PST，以及 Château de cartes PRS/FTR/ETR 使用各自单曲页明确值；un PRS 的 7.8 由汇总表和单曲页交叉确认，保留原有显示等级字段。

[Château de cartes 的中文单曲页](https://wiki.arcaea.cn/Ch%C3%A2teau_de_cartes)明确列出 PST/PRS/FTR/ETR 为 4.5/7.8/9.4/10.3。日文页仍将 PST 标为“未判明”，因此最后一项采用中文页的 4.5，并逐字段保存该来源；不是由等级 4 推导成 4.0。

本次读取高等级表 HTML 的 SHA-256 为 `3d25a5e4eb4bcb295a4baa9c841c8e58395fe2b7526a9a6ef8cfca52b1039078`，低等级表为 `addd80ce7793477fc4a2028fbc26e767f510252b14bb71d8d0c9c04ee3b56b25`。来源链接保存在各谱面的 `fieldSources.constant`；下载副本为可清理的任务临时数据。

### 2026-10-19 采用来源

下面的版本是复核目标。社区资料是可变快照，不构成游戏官方对全部定数的保证。

| 游戏 | 目标版本 | 定数与补充字段依据 |
| --- | --- | --- |
| Arcaea | 7.0.260c | 当前 [高等级定数表](https://wikiwiki.jp/arcaea/譜面定数表)（收录批次标为 7.0.0）与 [7.x 更新记录](https://wikiwiki.jp/arcaea/アップデート履歴/v7.0.0～)核对；谱师优先目标 APK 的 songlist，物量来自 [物量表](https://wikiwiki.jp/arcaea/ノーツ数順)。高等级表是社区现行表，并非补丁逐谱重测。低等级表仍标 6.16.0，本批不采用其定数。 |
| Phigros | 4.0.1 | 同版 APK 的 GameInformation 定数/谱师和实际谱面 JSON。1,042 张有效谱面已计数；不采用旧 gameinfo combo 缓存。明鏡烈火 HD 实际 JSON 计数 566，不能按其旧声明 564 覆盖。 |
| Rizline | v144_2_7_1_346654b724P（2.7.1） | 当前官方资源 Default.charts 的原生 difficulty/designer，覆盖全部 444 张常规谱面；击打数/最大连击来自 [Wiki](https://wikiwiki.jp/rizline/)各单曲页，来源逐行保存。包括 Wiki 缺定数的 Authentic 三档，定数采用原生值。 |
| Rotaeno | 2.27.0 | 当前 APK 的原生 chart manifest（58 首、242 谱）与明确标注 2.27.0 的 [定数表](https://wikiwiki.jp/rotaeno/譜面定数表)交叉核对；谱师优先同版原生覆盖字段，其余来自 [谱师表](https://wikiwiki.jp/rotaeno/譜面製作者一覧)。旧 2.26 来源中未被当前证据确认的值撤下。两份当前来源相互冲突时也不采纳定数。 |
| Paradigm: Reboot | 4.12（D166） | Wiki 链出的 [维护资料表](https://docs.google.com/spreadsheets/d/17cZ63khqX81K0bQ98qSJpwWH_0aTgy5hzjrvp-CRemM/edit)，已包含 4.11/4.12 曲目；不把仍标 4.9 的 Wiki 全曲页当作最新快照。沿用已审核的 songId/Wiki 名称映射，同名曲再按曲师区分。Indelible Scar MSV 的 Catalog 等级 16+ 与日文资料等级 16 不同，定数暂留空。 |
| In Falsus | VSingers DLC（v1.0.5 / Steam build 25594228） | [中文维基曲目列表](https://infalsuswiki.org/wiki/曲目列表)及单曲页明确的定数/署名/物量。物量基于该 build 的游戏判定代码，来源未声称逐谱实机对账；原有 297 张有效公开谱面保持身份和可用性。 |
| Orzmic | 3.17.0 | 同版 APK MusicDatas 的 623 个正定数。未能证明适用当前版的 8 个社区补值不采用，未定级特殊谱面保持空值。 |
| Dynamix | 3.20.01 / CDN 03200101 | 当前 `_songlist` 对应谱面等级和 CMap.combo；[Wiki](https://w.atwiki.jp/dynamix2ch/)补物量与谱师。没有可靠小数定数，范围控件明确筛“难度等级”。 |

Rotaeno 对比发现的旧值修正包括 Beat Rise IV 12.8→12.9、Elyqiria III 10.4→10.5、LINK x LIN#S IV 12.7→12.9 等。悔_ I／II／III、Snapdragon IV、Uchronia III、Neural Rewind Protocol III 存在原生值/社区表或等级冲突，保留等级，定数留空。不得将“只补空值”当作以后版本更新的处理方式。

#### 曲绘对应范围

Arcaea、Phigros 和 Paradigm 沿用已有独立曲绘关联：共享图排除由独立图拥有的档位，切图同步谱面区块。Rotaeno 本批补查原生 `StandardChartDataSO.overrideResources._coverHdRef`，无覆盖时回落 `SongDataSO.resources._coverHdRef`：

- Centimental：`71982ff4-5564-7e7d-b820-fc0e1521c896` 对应 I／II／III，`da2dc38b-ff66-71cc-9992-c2ffbf54affd` 对应 IV。前者文件名虽然带 IV，原生引用却相反；不能按图片文件名推断档位。依据 `side_261map` bundle（SHA-256 `943b047c9da52da13f9451debeaff2ba715ba79ac6feb355f002b59518f7a021`），Song path ID `6638661777455848737`。
- Quadruplicity：四档均使用 `602048e0-917b-7754-9b38-5d058fa8dfa1`；fake 图 `67a818a8-6135-76f7-9541-ddab39e1e988` 未找到谱面引用，保留图片、清空谱面关联。依据 `side_sc1mapview` bundle（SHA-256 `9329dc50c7bc5189c8ca126c3c0fea6ce49c210f5371c2d235410634b845bc78`），Song path ID `6208461640678116070`。
- めんどくさいモード、Re：End of a Dream、Rush E 的 9 张图片尚无已核实的原生档位绑定。本批保留图片，以 `chartArtworkStatus: unresolved` 记录，暂不显示或匹配整首歌的谱面。后续拿到明确引用后再恢复对应行，不能按名称、图片序号或猜测补齐。

#### 可复核的快照指纹

这些指纹用于区分本批实际读取的数据与后来变化的上游页面，不需要在公共仓库保留下载副本：

| 来源 | SHA-256 |
| --- | --- |
| Arcaea 7.0.260c APK | `2ccc879de95932d47ff62fc1bc18acbbeb43f43671302e4240498005f6e2b9e2` |
| Arcaea 高等级表 HTML | `2b8040f7fe55d9f91a11d3f3e46ee34b0173370978ea5ac4a02b07b1e71c520c` |
| Phigros 4.0.1 APK | `f59a041f5bc02d0f3eb51a67739ec0271590ac412e68cf6cc6b43621cdf08985` |
| Rizline 当前 Default 资源 bundle | `e16b6c751c354e18fe319c8b6bd6f9e016a0e8d05111be7adf383a5d4ad7811c` |
| Rotaeno 2.27.0 定数表 HTML | `fbcdb225120f54a037f6a576cd090c57e98fb7f8c030ad83c4daed7f1c3d4891` |
| Rotaeno 2.27.0 原生 chart manifest | `415691bebebfaa7de1c8be5f4b51f2a34f46b9a272acefe1346c878044a9a28d` |
| Rotaeno 2.27.0 APK | `93b0916854b246b90b36d65529019d30d801b25dc87e5e7917b8f9d9dbf63fc5` |
| Paradigm 资料表 XLSX | `130621cd824b111f61038a341766ecf9785c97936a8101403378f63f76bbe050` |

缺失项仍以 `—` 显示；启用定数范围时，没有已确认定数的谱面不会命中。无筛选时仍可浏览这些曲绘和已知谱面资料。
