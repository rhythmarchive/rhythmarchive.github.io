# Site design

**中文速览**：让访客尽快找到、看清并下载所需资源。优先复用现有卡片和导航，保留键盘焦点、返回位置及精简动效，避免在首屏预取原图和非必要数据。访客可见内容只写已确认的信息，未知的可选字段省略，核查过程不进入展示数据。修改前读[文案规则](#copy)和[共享实现](ui-foundation.md)，按[复核要求](#change-review)验证实际受影响的页面与设备。

FAST 指按改动范围检查，FULL 指完整检查；ROS 是雨云对象存储。Tooling 管理资源制作，Admin 管理私有运维，ReleaseManifest 是可选的私有发布清单，都不是本仓库正常构建的前置条件。

This document is the design contract for the public site: what must stay, which shared mechanisms to reuse, and what may evolve. Layout tokens and control specs are in [ui-foundation.md](ui-foundation.md); local development and checks are in [CONTRIBUTING](../CONTRIBUTING.md).

## Product principles

This is an image resource download site. Images are primary content; search, category discovery, preview, metadata and download outrank decoration. The interface is clear, restrained where it carries information and expressive where it carries identity: the home stage, game marks, jacket art, chapter maps and CG compositions are the visual signature.

Animation explains origin, destination and changed state. Expressive motion is welcome when it never delays an action, never requests extra images and always has a matching exit.

## Visual identity

- Palette: blue `--accent` / `--accent-strong`, cyan `--cyan`, and a sparing warm pink `--accent-warm` (hero glow, rhythm mark). Light archive background, deep navy dark theme; both from tokens on `:root`.
- Brand mark: the three-bar rhythm mark on `.section-kicker::before` (blue · cyan · pink, slanted end). Reuse it for new section kickers instead of new ornaments.
- Home stage: above 900px, local game icons fall along a tilted highway toward a judgement line. The floor, glows and note shadows use the light and dark `--stage-*` tokens. At 600–900px, the title, search and shortcuts form a centered group. On narrower screens the group is left-aligned. The stage is hidden from assistive technology. The desktop loop pauses offscreen and on hover, and reduced motion keeps it static.
- Cards: elevation on hover is a `::before` shadow layer whose opacity changes; a soft cursor spotlight (`--mx/--my`) appears on resource and game cards for fine pointers.

## Resource card grids

Every resource grid (`.gallery-grid`, `.resource-grid`: galleries, Browse, search, library, related, update detail) is a CSS grid whose cards stretch to the row height, and whose media boxes share one frame per list: `data-card-frame` = `tall` 3:4, `square`, `landscape` 4:3 (default) or `wide` 16:9. `lib/card-frame.ts` picks the frame whose typical image fills the most of it (geometric mean of the filled share over the list's preview sizes). Build-time lists compute it from the whole category, not the first batch; search sets it once per result set so “加载更多” never reshapes rows.

Each card carries its preview ratio as `--r` on `.resource-card-media`. An image within `CARD_CROP_TOLERANCE` (1.18, mirrored in `global.css`) of the frame fills it with at most ~15% cropped; any other shape keeps most of itself on a quiet mat. Character portraits are always contained. No shadows on card images (many covers are transparent PNGs), no extra image request, and the masonry column layout is gone. When adding a card list, put it in one of the two grid classes and give it a frame; do not add per-page aspect rules.

## Typography

Display text uses the bundled Outfit latin variable font (`src/assets/fonts`, OFL, preloaded, metric-matched `Outfit Fallback`) through `--display-font`. Reading text and all Chinese use local system fonts (`--font-reading`, `--font-cjk`); there are no CJK web-font requests. Weights: 400 reading, 500 controls, 600 resource titles, 700 headings. Tabular numbers for counts and dates; never split a Chinese title into animated characters; Chinese headings keep normal tracking.

Scale: caption 12px, meta 13px, control 14px, body 16px, lead 18px, sections 24–32px, page 32–52px, home display 36–69px. Form inputs stay 16px on phones.

## Search metadata and images

Each indexable page describes its own game, resource category or work in Chinese. Home introduces Rhythm Archive as an 音游曲绘下载站; category and work titles include the actual resource type and download intent. `BaseLayout` reuses each description for search and Open Graph, normalizes whitespace and caps it at 160 Unicode characters. This is an editorial limit, not a guarantee about search snippet length or ranking. Do not pad descriptions or add keyword lists.

Only the home page emits a `WebSite` JSON-LD node with the brand name Rhythm Archive, its canonical URL and description, consistent with `og:site_name` and the page title. The announcement panel and inline reminder carry static `data-nosnippet` attributes so release notices, history and changelog links do not compete with the site introduction in Google snippets; the content stays visible and functional. Google selects names and snippets automatically, and changes require recrawling. See [site names](https://developers.google.com/search/docs/appearance/site-names) and [snippet controls](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag#data-nosnippet-attr).

Content previews use `resourceImageAlt` for game, work and resource type; variant details add the variant label. SSR, noscript and client-rendered cards keep the same semantics. Repeated decorative game icons, the brand mark beside its wordmark and thumbnails already named by their controls retain empty `alt`; an empty attribute is intentional and differs from a missing attribute.

`src/pages/sitemap.xml.ts` already lists public category, resource and update URLs; `robots.txt.ts` advertises its absolute URL. Game root URLs redirect to their primary category and are deliberately omitted. Submit `/sitemap.xml` in search engine webmaster tools; do not invent `lastmod` from deployment time. IndexNow is not currently connected. It can notify participating engines about new/changed/deleted URLs, but needs a hosted ownership key and submission after successful deployment. If added later, reuse canonical URLs and the existing publication flow, submit only changed URLs, and keep it out of browser page loads. Sitemap remains useful for complete discovery; an IndexNow receipt does not prove indexing.

## Copy

Write like a person who runs the site: short, concrete, polite without ceremony. State the result and the next possible action (“刷新失败，下面仍是上次的热榜，可以重试。”). Avoid marketing claims, “一站式/海量/极致”-style phrases, SaaS dashboard words and internal terms (manifest, object key, extractor, ROS). Status text that only confirms a visible change is announced to screen readers, not shown.

This boundary applies to all public copy, including resource names and descriptions, galleries, search, detail pages, dialogs, tooltips, updates, downloads, stats, and announcements. Keep extraction notes, verification status, audit findings, evidence gaps, and implementation details in internal data, logs, tests, or developer documentation. Show confirmed facts that help visitors understand a resource. Omit optional details when the evidence is incomplete. Explain a failure or limit when it affects what visitors can do, and give an available next step.

| Situation | Keep in internal records | Passes in the UI | Fails in the UI |
| --- | --- | --- | --- |
| Five images belong to the Divine Oblivion path. The node and in-game use are unknown. | Node and use await verification. | Show the images under Divine Oblivion. Leave the node and use fields out of the gallery, detail page, and dialog. | “剧情节点待确认”, a “未归类” badge, or an explanation in a tooltip. |
| The original is temporarily unavailable and the preview works. | Download diagnostics and implementation details. | Show “原图暂不可下载”, keep the working preview, and offer retry if available. | “源对象校验失败”, or a download button that silently fails. |

## Selection

Operational chrome (labels, toolbars, chips, segmented controls, tabs, badges, trays, kickers, stats) is `user-select: none` via the list in `experience.css`. Titles, artists, metadata values, update notes and body text stay selectable. Add new operational containers to that list rather than scattering rules.

## Motion system

The settings panel in the header (theme + motion segmented radios) saves `rhythm-archive-theme` and `rhythm-archive-motion`; both apply before first paint, persist across client navigation, sync tabs and follow system changes. Storage failure leaves the session functional.

| Setting | Effective behavior |
| --- | --- |
| 跟随系统 (system, default) | Standard normally; reduced when prefers-reduced-motion requests it |
| 精简 (reduced) | Short opacity/color feedback only; no travel, stagger, shimmer, smooth scroll, hero animation or tap rings |
| 标准 (standard) | Fade-through page changes, anchored surfaces, list enter/exit, desktop thumbnail-to-viewer continuity, tap ring |
| 丰富 (rich) | Larger travel and stagger, directional page travel, retained-card sorting movement, tap sparks on non-touch |

Tokens (`global.css`, overridden per level): `--motion-fast/ui/surface`, `--motion-ease` (decelerate), `--motion-spring`, `--motion-exit-ease`, `--motion-rise/travel/lift/stagger`. Rich means more amplitude and choreography, not longer waits.

### Shared mechanisms (reuse, do not duplicate)

| Need | Use |
| --- | --- |
| Show/hide a popover, sheet, tray, row | `setSurfaceVisible(node, visible, mode)` in `scripts/motion.ts`; the surface declares its entry transform with CSS `--surface-enter`. Exit makes it inert immediately and hidden at the end; a reversal continues from the current frame |
| Chips, thumbs, small keyed lists | `reconcileList(container, nextNodes, key)` (keyed enter, exit ghost, FLIP for kept items); `chipKey` for filter chips |
| Re-sorted / filtered card grid | `captureCards` + `animateCards` (bounded to visible cards) |
| Status or panel text that changed | `revealContent(node)` |
| Settling everything on level change | `finishMotion` |
| Page lifecycle | `onPageLoad`, `pageSignal`, `onPageCleanup` in `page-lifecycle.ts` |
| Pointer feedback | `scripts/pointer-effects.ts`: one pooled tap layer (add selectors to `TAP_TARGETS`), spotlight, optional `/` shortcut for visible search fields, back-to-top, hero pause observer |

One owner per transition: ClientRouter owns page changes, the reconciler owns changed cards and chips, the surface helper owns visibility, the viewer image owns its geometry, CSS owns image readiness. Initial SSR/restore never replays list entrances; cached images do not fade again.

### Must keep

- Every element that animates in has an exit (or an explicit instant hide under reduced). Removing an exit is a regression.
- Rapid toggles and interrupted transitions start from the current visual frame; stale completions never hide a reopened surface.
- Motion never gates data, focus or interaction.
- No backdrop blur on scrolling or fixed chrome (header, batch tray, card badges); no animated `box-shadow`, `filter` or layout properties; no permanent `will-change` except on running loops; no scroll-driven animation work beyond one rAF-throttled check.
- No image request is added for an effect. Effects reuse already loaded images or local static assets.

### Focus during updates

When a retry needs to remain in place, keep the trigger focusable during the request and guard against repeat activation. After success, move focus to the result only if the retry still has focus. On failure, keep the same retry control. When keyboard activation appends results, focus the first new result, including when the last batch removes the load-more button.

## Range filters

Histogram axes and inclusive bins use the full gallery’s observed range. Other filters update the bucket counts while preserving the selected interval. Each resource or song contributes once per matching bucket. The server-rendered bars keep their identity and hit regions. Their visible height transitions through a bottom-anchored scale using the site’s motion settings. Reduced motion applies the new heights immediately. Draft cancellation, clear and URL restoration follow the same filter flow. Sorting and edits to the histogram’s own range keep its distribution and use the already loaded data.

Chart constant and BPM filters keep the two numeric fields and the dual slider as the source of truth (URL params, chips, clear). Chart levels have no separate dropdown. Dynamix uses its integer native levels for the “难度等级” histogram. Other games keep sourced constants, including fractional values; missing constants never fall back to display levels. Constant fields, ticks and chips use one decimal place. A build-time histogram (`lib/range-histogram.ts`, `RangeHistogram.astro`) sits on the same axis above the slider: tap a bar to select that bucket, drag across bars for a span, tap the only selected bucket again to reset. The histogram writes to the sliders and dispatches their normal events; it never filters on its own. Bars are `aria-hidden`; the keyboard path is the fields and sliders.

## Home information architecture

    Header -> hero (title, search, APK shortcut | wide-screen game icons) -> 收录游戏 -> 最近更新 -> 热榜 -> Arcaea APK -> 站点统计 -> Footer

The hero keeps “音游图片下载站”, a one-line description and the shared SearchBox. The game directory comes first. Recent updates show three batches. On wider tablets their preview rows align across cards. On phones the latest batch keeps its full summary and previews, while the other two give each batch one preview and compact category counts.

Home and the update timeline share a card renderer. The batch link identifies the game and collection version when one is known. Each preview links to its resource. Home shows up to two previews and the timeline shows up to four, with the fourth hidden on narrow screens. Mixed batches sample one preview per category before repeating a category. Filtered entries show the matching category count alongside the full batch total.

The update list gives each batch its own row in publication order, grouped visually by day. Batches on the same day show their local times. Desktop uses aligned date, summary, and preview columns. On phones every preview strip follows the batch information, with the same bounded thumb size for a single preview and a group of previews. Appending results keeps the existing rows and applies the same date grouping across the page boundary.

The hero's `Arcaea APK 下载` link jumps to the download card after the ranking. The card reads the public manifest once and uses the same response to fill the shortcut's version. The card shows the file size and date before download and offers a retry if the manifest fails.

## Site announcements

The persistent header's bell opens a non-modal notice panel through `setSurfaceVisible`. An unread latest notice with explicit `notify: true` appears inline below the header from first paint. It leaves focus and page controls available. Opening or dismissing the reminder marks that notice as read. The full panel opens only on request. Read IDs persist in browser storage and sync across tabs. A blocked local store falls back to session storage, then in-memory state. Announcement history is fetched through `loadStaticData` only when expanded.

Maintain `apps/site/src/data/announcements.ts`, newest first, with an `id`, title and plain-text paragraphs. Add a date once it has been confirmed. Only the latest entry is in page HTML; `/data/announcements.json` supplies older announcements on demand. Do not put images or private maintenance details in announcements.

- Publish a notice only for a significant release/upgrade, migration or access change, service disruption/important maintenance, or another matter users need to know promptly. Routine features, UI adjustments, fixes and game-resource additions do not create announcements.
- To actively notify users, deliberately add a new stable ID and `notify: true`. Omitted/false `notify` keeps a notice available for manual reading without automatic opening. Keep the ID when correcting wording; changing Git commits, deployment metadata, a date or title does not reset read state.
- Root `CHANGELOG.md` is the single website version history. At each formal version, summarize the main changes there; do not append every commit. Preserve known historical sources and leave unverified release dates unspecified. Never convert changelog entries into announcement data automatically.
- The panel's “版本更新日志” link opens that exact file on GitHub. A release announcement can link directly to its changelog heading with `changelogAnchor`. Keep the linked heading stable when adding the release date. Do not maintain a second full changelog, add a separate changelog webpage or fetch version history on page load. An announcement is a short user-facing summary, not a duplicate version record.

## Stats and ranking

With Stats configured, the home panel reserves four slots for total visits, today's visits, resource detail views and recorded downloads including Arcaea APK. Missing or invalid optional counts keep their dashes, and genuine zeroes display as zero. In standard and rich motion, an aria-hidden digit overlay rolls once on viewport entry without rewriting the live value. Five quick taps on the statistics heading trigger the optional celebration; both effects use the shared motion tokens. Card and detail counts reserve their line while pending. APK loading uses the final card structure.

Site totals use the existing `site_visit` response on direct entry. Coming to home through the router uses the existing totals read. Ranking (`ResourceRanking.astro` on home with 6 rows, `/ranking/` with 30) uses one `/v1/resources/ranking` request per period with the existing session cache, then loads the card shards needed for those IDs from `data/ranking/<xx>.json` (128 shards by the UUID's random tail, `rankingShardKey`; ~4 KB gzip each).

Rows are server-rendered as placeholders and replaced through `reconcileList`. Rows that stay keep their node and thumbnail as they move to the new rank. The homepage uses compact cards with heat bars scaled to the leader's views. `/ranking/` aligns counts in a continuous list, with the top three distinguished by tinted badges. Both use the existing small previews and defer their requests until visible. The status and retry control are above the results. When a switch fails, the last rows retain their actual period label and the selected period is available to retry. When stats are not configured the home section hides.

## Shared game index and navigation

The homepage lists the public games in compact icon-and-text cards. The grid uses two to five columns as the available width grows and adds rows for new games. “全部游戏” leads to the dedicated library. The decorative stage uses at most ten games.

`PublicGameIndex` may expose `contentVersion` and `lastUpdatedAt` (max public `lifecycle.updatedAt`; `contentVersion` only from a unique `provenance.gameVersion` of that update, never the official latest version). Home and `/games/` share the game card and link to each game's primary category; default order is `lastUpdatedAt DESC`. The header has one “游戏库” popover; at narrow widths primary nav moves into a menu while search and settings stay visible.

## Resource discovery

Home offers the shared keyword search, a link to the resource directory, and direct game shortcuts. The game library keeps one card per game. Its main link opens the primary gallery, a second category can have a direct link, and larger category lists open on request. The resource library switches between game and resource type directories on the same route. A type shared across games opens a filtered result set. A type held by one game links straight to its gallery.

The search box carries an optional game/category preset when browsing. The preset updates the URL and the existing search suggestions without loading results. “查看资源” applies the preset with or without a keyword. Search results apply filter changes immediately. The directory view, criteria, and prior list position are preserved when switching views or returning from a resource.

## Local favorites and history

`/library/` holds favorites (cap 500, no eviction) and history (dedup, cap 200, 90 days), browser-only. Records store identity, category, title and time, not URLs. The page reads category card indices for its visible slice and reuses the viewport image loader, card renderer, list navigation and batch tray.

Favorites retain the image grid. History groups entries by local date and reads newest first. Within each date, the visual sequence, keyboard sequence, and detail sequence agree. On a wide screen the date sits beside two columns of records. On a phone the date sits above one column. Removing a record restores focus to its neighbor or the selected tab when the list becomes empty.

Returning from a detail restores the list position and link focus. History also keeps the displayed day groups and ordering for that visit. Activity timestamps are still recorded immediately, and a fresh visit shows the latest order.

## Browser bookmarks and GitHub Star

The footer exposes browser bookmark help and the project repository on every route. Resource 收藏 remains a separate action in the local library. Bookmark help uses the browser’s public platform and user-agent hints, including touch-capable iPad desktop mode and known embedded browsers, and falls back to general menu steps. It links to the configured canonical homepage when the active address is a subpage or has a query or fragment. The site observes neither bookmark creation nor GitHub Stars.

Only the homepage can insert the inline invitation, below the ranking and above the APK section. Eligibility requires a previous browsing visit with two distinct non-video resource details. Star requires two such prior visits. A new browsing visit starts after eight hours without a page visit. Each kind has a two-exposure limit. Both share one exposure per browsing visit and a 14-day cooldown. Later defers both for 28 days, permanent dismissal mutes both, and the footer can re-enable reminders. When both are eligible, a recorded exposure or explicit dismissal gives the other kind the next chance. Opening bookmark help or the GitHub project link suppresses future reminders of that type locally.

The homepage only inserts during a quiet start, below the viewport, after the ranking has settled or before a short wait expires. It skips history traversal and initial fragment links. It confirms an exposure only after at least half the row stays visible for 700 ms in the focused foreground document while priority UI is clear. The controller rechecks eligibility using the same-origin Web Lock at confirmation. Page lifecycle cleanup cancels pending work, and storage events synchronize tabs. Without writable shared storage, Web Locks or IntersectionObserver the footer still works. These interactions do not emit Stats events or contact GitHub until the visitor follows the link.

## What may evolve

The current site is the baseline. Preserve the visual, interaction and motion choices that serve the user well. A proposal can rethink hierarchy, layout or how a task is performed to make discovery, reading, preview or download easier. Section compositions, the hero stage, card ornament, copy wording, breakpoints, color balance and motion amplitudes may evolve within that scope. Changes to the brand, logo, global theme or unrelated modules require explicit authorization.

Routes, URL/filter state, search core, card semantics, download/original/upscale paths, lazy image loading, traffic boundaries and the shared mechanisms above are product contracts. Preserve the meaning of all motion settings. Keep the current design when a candidate cannot demonstrate a worthwhile improvement in the affected user flow.

## Change review

The [Public UI review workflow](../AGENTS.md#frontend-ui-changes) sets the browser coverage, use of professional Skills and acceptance evidence for each scope of change.

- For redesigned flows, exercise relevant phone and desktop widths, light and dark themes, keyboard and touch, and affected motion settings. When changing breakpoints, include a width near the change. Distinguish viewport emulation from actual touch input. For shared changes, choose affected routes with different resource types and include overflow, focus and return-state checks.
- For async views such as details, home totals and ranking, exercise values and transitions that can affect the layout or next action. Include delay, failure and recovery when relevant. Use [the local Stats mock](development.md#本地模拟统计) or isolated browser interception with the real response shape and public resource IDs. Block production calls for the simulated flow, including retries. A hidden or indefinitely loading section leaves the populated state unverified.
- For independent design review, start on the original route and identify useful behavior before repeating the same task on the candidate. Use comparable data and browser settings. Include the original as an option when it meets the task.
