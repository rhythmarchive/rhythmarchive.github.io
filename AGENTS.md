# Public Rhythm Archive repository

Owns Pages/Astro, public Catalog/schema/domain/Browse, Stats Worker and Arcaea APK automation. Private extraction/ROS tooling belongs in Tooling; operator controls/evidence belong in Admin. Never copy them into Public.
When working inside the private Rhythm Archive workspace, also follow its parent AGENTS.md for Git, production and scratch. A standalone clone uses this file, [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/development.md](docs/development.md). Preserve unrelated changes and stage exact paths.

## Executable defaults

- Ordinary content: prepare Catalog/Browse/Updates together, run npm run update:fast. This generates the Stats registry and validates schema/references, timeline invariants, Browse and registry. No Worker business tests or local full site build.
- Ordinary pages/styles/small bugfix: npm run check:fast; choose one affected test for behavior changes. No resource/ROS/Admin work.
- Reuse existing components, lib projections and generated public data before adding a page, script or parallel data path. Defer non-essential reads until needed and keep the change off the runtime path of unrelated pages; adding a runtime dependency, an eager global script or a blocking third-party request needs a concrete reason.
- First-screen load, mobile behavior, request count and ROS/Cloudflare consumption are part of the change. Use the existing shared, lazy and per-page/classification loading paths; the existing traffic and site behavior checks cover the boundary, so do not add new budgets or measurement frameworks.
- Worker code: npm run worker:check. Registry-only data: npm run stats:registry:check.
- Docs: git diff --check and status.
- Explicit shared contracts/generators/build/Actions/infrastructure/major data changes: npm run ci:check once. Never use final acceptance or publication consistency as an escalation reason.
- check:changed -- --pr --base <commit> runs PR quality checks, including the affected download gateway tests. Documentation-only PRs check the diff. check:changed -- --ci --base <commit> also produces the Pages artifact. The publishing workflow verifies the download gateway before deploying it. FULL already includes a Pages build.

Stats registry uses public resource IDs plus game identity/display names. Catalog generatedAt alone is not registry change. /health registryHash verifies a changed deployment. A display/Browse/Updates change does not deploy Worker. Worker core/config/shared UUID runtime changes do.
Generate formal outputs; never hand-edit registry or public/data. Public cards stay preview-only; originals/upscales are explicit detail/download paths.

Catalog is public source of truth. ReleaseManifest is optional private production input, not an Admin synchronization or ordinary publication blocker. Prepare publishedAt before first commit; never replace it with Pages success time afterward.
On every game update, review existing chart constants as well as new charts against the adopted version, even when displayed levels are unchanged. Follow docs/chart-metadata.md; chartDataVersion must match the current Browse/Updates version. Never advance that marker without reviewing constants or removing unverified values. Keep original display levels, field sources, and unavailable values distinct.
For authorized content publication, follow the workspace Git sequence. No gh/plugin/browser/PR for routine publish. If protection rejects push, report it; never bypass or silently create PR.

To onboard a game, follow [docs/game-onboarding.md](docs/game-onboarding.md). Do not add its name to other lists: npm run update:fast -- --allow-full reports what is missing.
When changing update records, read the [update-timeline Skill](.agents/skills/update-timeline/SKILL.md) if your harness has not loaded it.
Arcaea APK updater is independent: tools/arcaea-apk-updater package and tools/arcaea-apk-update.ts remain public; its check-only mode is read-only. Credentials come from Workspace config/.dev.vars or CI Secrets, never public files.

## Frontend UI changes

Start from the current Astro route, including unpushed work. Use the [product contract](docs/site-design.md), [shared UI implementation](docs/ui-foundation.md) and existing components to prototype and verify the affected flow.

Before a focused or major redesign, record the user task, the useful behavior of the current screen and the observable change needed. Check those against a representative case and a boundary case before expanding the comparison. Ask about a product choice when its answer would change the design.

When changing visitor-facing wording, including text from Catalog, follow the [site-wide copy rules and examples](docs/site-design.md#copy).

### Multi-game design and development

For shared changes, inspect the relevant Catalog and projections across games, then verify real representative and boundary resources. Reuse existing domain distinctions and shared interactions. Use a game-specific presentation when the data or user task calls for it.

### Review by scope

Choose the smallest scope that covers the impact. Keep the executable FAST/FULL gates above. Browser and design review requirements do not promote FAST to FULL.

| Scope | Evidence before local acceptance |
| --- | --- |
| Ordinary UI fix | Run the affected checks and exercise the fix in a real browser. Compare the before/after rendering where appearance changes and check affected widths, themes or motion settings. |
| Focused redesign | Run a relevant professional Skill evaluation, compare the existing and proposed experiences on the same route, and exercise the affected flow and adjacent states in a browser. Use an independent review when a primary flow changes or the design tradeoff materially affects users. |
| Major UX or visual redesign | Research the user problem and design directions with relevant professional Skills before editing. Build a real Astro candidate when the research supports a change, obtain independent browser review, and let the user choose among viable options before final integration. Include the original as an option when it holds up. Build multiple candidates only for a meaningful design tradeoff. |

Use the [browser evidence guide](docs/site-design.md#change-review) to select affected states, input modes and routes. Content-only and documentation-only changes skip the visual pass.

### Professional Skills and independent review

Choose a professional Skill for the actual design problem and follow its installed procedure. Use a real browser and record the route, environment, state and observed behavior. Report missing capabilities or evidence explicitly.

Brief an independent reviewer with the baseline, candidate, constraints and neutral reproduction steps. The reviewer compares both in a separate context before reading the implementer's conclusions. Fix and recheck actionable issues. Distinguish actual Skill execution, browser observations and agent judgment.

Keep experiments local. Before an authorized release, check the whole outgoing commit range so it cannot carry unrelated local UI work.

## Announcements

Announcements are explicit editorial decisions, never generated from commits, deployments, routine features/fixes or game-resource updates. Notify only for significant releases, migrations/access changes, service disruptions/maintenance or other urgent user-facing information. Only a new announcement ID with explicit `notify: true` may auto-open; keep IDs when correcting wording. Root CHANGELOG.md is the single website version history, grouped by formal releases, not commits; do not backfill historical releases as announcements. See docs/site-design.md for maintenance.
