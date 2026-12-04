# Public Rhythm Archive repository

Owns Pages/Astro, public Catalog/schema/domain/Browse, Stats Worker and Arcaea APK automation. Private extraction/ROS tooling belongs in Tooling; operator controls/evidence belong in Admin. Never copy them into Public.
Follow workspace-root AGENTS.md for risk, boundaries, Git and scratch. Preserve unrelated changes and stage exact paths.

## Executable defaults

- Ordinary content: prepare Catalog/Browse/Updates together, run npm run update:fast. This generates the Stats registry and validates schema/references, timeline invariants, Browse and registry. No Worker business tests or local full site build.
- Ordinary pages/styles/small bugfix: npm run check:fast; choose one affected test for behavior changes. No resource/ROS/Admin work.
- Reuse existing components, lib projections and generated public data before adding a page, script or parallel data path. Defer non-essential reads until needed and keep the change off the runtime path of unrelated pages; adding a runtime dependency, an eager global script or a blocking third-party request needs a concrete reason.
- First-screen load, mobile behavior, request count and ROS/Cloudflare consumption are part of the change. Use the existing shared, lazy and per-page/classification loading paths; the existing traffic and site behavior checks cover the boundary, so do not add new budgets or measurement frameworks.
- Worker code: npm run worker:check. Registry-only data: npm run stats:registry:check.
- Docs: git diff --check and status.
- Explicit shared contracts/generators/build/Actions/infrastructure/major data changes: npm run ci:check once. Never use final acceptance or publication consistency as an escalation reason.
- check:changed -- --ci --base <commit> is the remote change-aware gate: content checks when needed, Worker gate only for Worker code, one Pages build/traffic/smoke. FULL includes its own build, never builds twice.

Stats registry uses public resource IDs plus game identity/display names. Catalog generatedAt alone is not registry change. /health registryHash verifies a changed deployment. A display/Browse/Updates change does not deploy Worker. Worker core/config/shared UUID runtime changes do.
Generate formal outputs; never hand-edit registry or public/data. Public cards stay preview-only; originals/upscales are explicit detail/download paths.

Catalog is public source of truth. ReleaseManifest is optional private production input, not an Admin synchronization or ordinary publication blocker. Prepare publishedAt before first commit; never replace it with Pages success time afterward.
On every game update, review existing chart constants as well as new charts against the adopted version, even when displayed levels are unchanged. Follow docs/chart-metadata.md; chartDataVersion must match the current Browse/Updates version. Never advance that marker without reviewing constants or removing unverified values. Keep original display levels, field sources, and unavailable values distinct.
For authorized content publication, follow the workspace Git sequence. No gh/plugin/browser/PR for routine publish. If protection rejects push, report it; never bypass or silently create PR.

Repository skills are in .agents/skills. update-timeline is tracked; other development skills are local. Read only the skill needed by the task.
Arcaea APK updater is independent: tools/arcaea-apk-updater package and tools/arcaea-apk-update.ts remain public; its check-only mode is read-only. Credentials come from Workspace config/.dev.vars or CI Secrets, never public files.

## Frontend UI changes

Read [site-design.md](docs/site-design.md) for the product contract and [ui-foundation.md](docs/ui-foundation.md) for shared implementation and behavior. This section governs the agent workflow. Start from the current local implementation, including unpushed work. Observe the affected routes and user flows before proposing design changes. Prototype and verify in the real Astro routes with the existing components and rendering paths. Standalone HTML cannot substitute for this evidence.

Before editing anything visitors read, including Catalog fields shown on the site, follow the [site-wide copy rules and examples](docs/site-design.md#copy).

### Multi-game design and development

Rhythm Archive is a multi-game archive. For shared components, UI/UX, information architecture and feature changes, start with the current Catalog and public projections across all supported games. Identify meaningful differences in resource categories, image proportions, chart and special difficulties, variants, metadata, naming and download options. Do not treat the richer Arcaea or Phigros records as a default contract for the rest of the site.

Keep the site's language and shared interactions consistent, but use a game-specific presentation when it serves a verified data or user need. Reuse existing domain distinctions; avoid game-name exceptions when the same behavior follows from the data, and do not add abstractions for hypothetical cases. Choose real, representative and boundary resources for the affected behavior, and record which cases were covered. Reviewing the relevant data across games does not require a browser pass for every game on every small change.

### Review by scope

Choose the smallest scope that covers the impact. Keep the executable FAST/FULL gates above. Browser and design review requirements do not promote FAST to FULL.

| Scope | Evidence before local acceptance |
| --- | --- |
| Ordinary UI fix | Run the affected checks and exercise the fix in a real browser. Compare the before/after rendering where appearance changes and check affected widths, themes or motion settings. |
| Focused redesign | Run a relevant professional Skill evaluation, compare the existing and proposed experiences on the same route, and exercise the affected flow and adjacent states in a browser. Use an independent review when a primary flow changes or the design tradeoff materially affects users. |
| Major UX or visual redesign | Research the user problem and design directions with relevant professional Skills before editing. Build a real Astro candidate when the research supports a change, obtain independent browser review, and let the user choose among viable options before final integration. Include the original as an option when it holds up. Build multiple candidates only for a meaningful design tradeoff. |

Cover function, visual quality and user-facing cost at every level. For redesigned flows, check desktop and phone, light and dark, keyboard and touch where relevant, and reduced and rich motion. Check intermediate widths when breakpoints change. Check standard behavior and system reduced-motion preference when motion changes. Exercise critical transitions such as rapid reversal or viewer/back restore when affected. Check unintended overflow and browser errors. Shared layout or interaction changes also sample affected routes such as home, games, search, galleries including range filters, detail and updates. Content-only and documentation-only changes skip the visual pass.

### Professional Skills and independent review

Resolve Skills from the current session and read the installed instructions. Choose by problem rather than running the entire catalog. For major work, ground research in the site's users, tasks, current screens and product contract before adapting external guidance.

- Use Impeccable for direction, critique or technical audit. Follow the installed playbook, including `context`, `detect` and rendered evidence where required. Its web critique calls for isolated design and detector/browser assessments when available and authorized. Follow its ordering and disclose any supported degraded run.
- Use UI UX Pro Max for focused UX research and applicable stack guidance. Run its bundled searches when the selected workflow calls for them and adapt results to the existing product. Use Microsoft Frontend Design Review for component, accessibility and design-system review. Check real states against the project docs and shared components, and report unavailable Figma or Storybook comparisons as such.
- For Emil Kowalski-inspired motion guidance, use `review-animations` for a concrete implementation and `improve-animations` for a read-only motion audit and plan. Respect the selected mode's delegation and evidence requirements. Use `ui-animation` for targeted design, implementation or measurement when applicable.
- Use an available real browser tool such as Playwright or Codex Chrome for interaction, visual and runtime evidence. Record the route, browser, viewport, state and what was exercised. Where touch behavior matters, distinguish viewport emulation from an actual touch or gesture test. For browser tooling required by a Skill, follow its supported workflow and fallbacks.

The lead agent owns the brief, design and integration. A Skill executor applies an installed workflow and returns its actual results. An independent reviewer works in a separate context, with project constraints and neutral reproduction steps but without the implementer's verdict or other reviewers' findings before forming a judgment. A general subagent prompted to play a role contributes feedback with that provenance. Claim a third-party Agent or a formal Skill execution only when that agent or workflow actually ran. Choose reviewers by the needed perspectives and the installed workflow, subject to the session's delegation permissions.

For independent review, provide the local baseline and candidate revision or route. Ask the reviewer to walk the original first, identify what should be retained, then perform the same tasks on the candidate with comparable data and browser settings. Keep observed evidence, differing verdicts and tradeoffs. The reviewer may reject every candidate. Fix actionable issues and have the affected interactions re-reviewed. Record Skill requirements, executed checks and agent judgments separately. If a required agent, detector, browser or data state is unavailable, report the concrete blocker and any explicitly supported fallback. Mark the missing acceptance evidence pending. Technical checks alone do not establish design quality.

### Async data and release boundary

For affected async views such as resource detail, home stats and ranking, exercise normal, zero, missing and large values or long text, delay, failure and arrival or refresh. Verify placeholders, layout stability and recovery through the real client and render code. If Workers data is unavailable or requests could affect production, point the local `PUBLIC_STATS_API_URL` at a localhost stub or intercept requests in an isolated browser test context. Use fixtures matching actual response shapes and existing public resource IDs where needed. Keep simulations dev/test-only, with production API calls blocked for the simulated flow, including retries. A view hidden by missing configuration or stuck on placeholders cannot support a final design verdict about the populated state.

Local experiments, local integration/commits, pushes and Pages builds/deployment are separate steps. Keep experiments local and integrate or commit within the authorized scope. Require explicit release authorization before pushing or dispatching a build or deployment. Check the whole outgoing commit range so an authorized content release cannot accidentally carry unreleased local UI changes. A local commit does not itself trigger Pages.

## Announcements

Announcements are explicit editorial decisions, never generated from commits, deployments, routine features/fixes or game-resource updates. Notify only for significant releases, migrations/access changes, service disruptions/maintenance or other urgent user-facing information. Only a new announcement ID with explicit `notify: true` may auto-open; keep IDs when correcting wording. Root CHANGELOG.md is the single website version history, grouped by formal releases, not commits; do not backfill historical releases as announcements. See docs/site-design.md for maintenance.
