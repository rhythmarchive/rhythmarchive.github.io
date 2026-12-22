import fs from "node:fs";
import path from "node:path";
import { Game } from "../../../packages/domain/src/schema.js";
import { UNMONITORED_GAMES, VERSION_SOURCES } from "../../../workers/stats/src/version-sources.js";
import { GAME_CONFIG } from "../src/lib/game-config.js";
import { REMOTE_GAME_ICONS } from "../src/lib/game-icon-source.js";
import { gameCapabilityTable, gameOnboardingIssues, type OnboardingSources } from "../src/lib/game-onboarding.js";
import { findWorkspaceRoot, getSiteData, loadFormalCatalog } from "../src/lib/site-data.js";
import { loadRawUpdateHistory } from "../src/lib/update-history.js";

const TABLE = /(<!-- game-capabilities:start -->\n)[\s\S]*?(<!-- game-capabilities:end -->)/u;

export async function loadOnboardingSources(): Promise<OnboardingSources> {
  const root = findWorkspaceRoot();
  // Loaded late: an onboarding run regenerates this file moments earlier.
  const { PUBLIC_GAME_DISPLAY_NAMES } = await import("../../../workers/stats/src/public-resource-registry.js");
  const history = loadRawUpdateHistory(root);
  const r2 = JSON.parse(fs.readFileSync(path.join(root, "catalog/r2-downloads.json"), "utf8")) as Record<string, number>;
  return {
    configs: GAME_CONFIG,
    catalog: loadFormalCatalog().resources,
    site: getSiteData(),
    timelineGames: new Set([...history.baselines, ...history.records].map((batch) => batch.game)),
    registry: PUBLIC_GAME_DISPLAY_NAMES,
    monitoredGames: new Set(VERSION_SOURCES.map((source) => source.game)),
    unmonitoredGames: UNMONITORED_GAMES,
    hasIcon: (game) => Boolean((REMOTE_GAME_ICONS as Record<string, string | undefined>)[game])
      || ["png", "webp"].every((type) => fs.existsSync(path.join(root, "apps/site/public/game-icons", `${game}.${type}`))),
    isInR2: (download) => new URL(download.url).pathname.slice(1) in r2,
  };
}

/** Fails on an incomplete game, then checks or refreshes the capability table in the onboarding guide. */
export async function checkGameOnboarding(update = false): Promise<void> {
  const sources = await loadOnboardingSources();
  const issues = gameOnboardingIssues(Game.options, sources);
  if (issues.length) throw new Error(`Game onboarding is incomplete, see docs/game-onboarding.md:\n${issues.join("\n")}`);
  const file = path.join(findWorkspaceRoot(), "docs/game-onboarding.md");
  const current = fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  if (!TABLE.test(current)) throw new Error("docs/game-onboarding.md lost its capability table markers");
  const expected = current.replace(TABLE, (_match, start: string, end: string) => `${start}${gameCapabilityTable(Game.options, sources)}\n${end}`);
  if (expected === current) return;
  if (!update) throw new Error("The capability table in docs/game-onboarding.md is stale: run npm run update:fast");
  fs.writeFileSync(file, expected);
}
