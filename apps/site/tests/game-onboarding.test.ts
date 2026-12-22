import assert from "node:assert/strict";
import test from "node:test";
import type { Catalog } from "@rhythm-archive/domain/schema.js";
import { checkGameOnboarding, loadOnboardingSources } from "../scripts/game-onboarding.js";
import { getCategoryBrowseConfig } from "../src/lib/category-browse.js";
import { GAME_CONFIG, type GameConfig, type GameId } from "../src/lib/game-config.js";
import { gameOnboardingIssues, type OnboardingSources } from "../src/lib/game-onboarding.js";
import { rankSearchEntries } from "../src/lib/search.js";
import { searchIndexV1 } from "../src/lib/search-projection.js";
import { loadCategoryBrowseProjections, loadFormalBrowseProjections, projectPublicData } from "../src/lib/site-data.js";

// A game that exists only in this file. It never enters the schema, Catalog, registry or build.
const FIXTURE = "fixture-game" as GameId;
const fixtureConfig: GameConfig = {
  displayName: "Fixture Game", iconLetter: "X",
  categoryOrder: ["jacket", "story-cg"], featuredCategories: ["jacket"],
  difficulties: ["Low", "High"],
  metadataLabels: { artist: "曲师", pack: "曲包", bpm: "BPM" },
};

type FixtureResource = { title: string; type?: string; metadata?: Record<string, unknown>; aliases?: string[] };

function fixtureCatalog(resources: FixtureResource[]): Catalog {
  const id = (kind: number, index: number) => `0000000${kind}-0000-7000-8000-${String(index).padStart(12, "0")}`;
  const hash = (index: number, size: number) => String(index * 10 + size).padStart(64, "0");
  const at = "2026-01-01T00:00:00.000Z";
  const types = ["original", "thumbnail-320"] as const;
  return {
    generatedAt: at,
    resources: resources.map(({ title, type = "jacket", metadata = {}, aliases = [] }, index) => ({
      id: id(1, index), game: FIXTURE, resourceType: type, title, metadata, provenance: [], lifecycle: { status: "published", createdAt: at, updatedAt: at },
      aliases: aliases.map((value) => ({ value, kind: "title" })),
    })),
    variants: resources.map((_, index) => ({ id: id(2, index), resourceId: id(1, index), variantKey: "default", semanticStatus: "confirmed", preferred: true })),
    renditions: resources.flatMap((_, index) => types.map((renditionType, size) => ({
      id: id(3 + size, index), variantId: id(2, index), objectId: `sha256:${hash(index, size)}`, renditionType, publishable: true, downloadFilename: `fixture-${index}.png`,
    }))),
    objects: resources.flatMap((_, index) => types.map((_type, size) => ({
      id: `sha256:${hash(index, size)}`, objectKey: `objects/${hash(index, size)}/png`, mime: "image/png", width: 320, height: 320, sizeBytes: 100,
    }))),
  } as unknown as Catalog;
}

const complete: FixtureResource[] = [
  { title: "Second Song", aliases: ["第二首"], metadata: { orderHint: 2, artist: "Composer", pack: "Pack A", bpm: "180", charts: [{ difficulty: "Low", level: 3 }, { difficulty: "High", level: "12+", constant: "12.7" }] } },
  { title: "First Song", metadata: { orderHint: 1, artist: "Composer", pack: "Pack B", bpm: "90", charts: [{ difficulty: "Low", level: "2", constant: "2.0" }] } },
  { title: "Ending", type: "story-cg" },
];

function fixture(change: { resources?: FixtureResource[]; config?: Partial<GameConfig> | null; sources?: (sources: OnboardingSources) => Partial<OnboardingSources> } = {}) {
  const configs = GAME_CONFIG as Record<string, GameConfig>;
  const config = { ...fixtureConfig, ...change.config };
  configs[FIXTURE] = config;
  try {
    const catalog = fixtureCatalog(change.resources ?? complete);
    const site = projectPublicData(catalog, loadFormalBrowseProjections(), loadCategoryBrowseProjections(), "https://assets.example.test");
    const base: OnboardingSources = {
      configs: change.config === null ? {} : { [FIXTURE]: config }, catalog: catalog.resources, site,
      timelineGames: new Set([FIXTURE]), registry: { [FIXTURE]: config.displayName },
      monitoredGames: new Set([FIXTURE]), unmonitoredGames: {}, hasIcon: () => true, isInR2: () => false,
    };
    const sources = { ...base, ...change.sources?.(base) };
    return { site, issues: gameOnboardingIssues([FIXTURE], sources), filters: getCategoryBrowseConfig(FIXTURE, "jacket", site.galleries[`${FIXTURE}/jacket`] ?? []),
      search: (query: string) => rankSearchEntries(site.searchIndex, query).map((entry) => entry.title) };
  } finally {
    delete configs[FIXTURE];
  }
}

test("every public game is fully connected and the capability table is current", async () => {
  await checkGameOnboarding();
  const { site, registry } = await loadOnboardingSources();
  assert.deepEqual(site.games.map((game) => game.slug).sort(), Object.keys(registry).sort());
  assert.ok(!(FIXTURE in GAME_CONFIG) && !(FIXTURE in registry));
});

test("a new game works from its config and data alone, without game-specific code", () => {
  const { site, issues, filters, search } = fixture();
  assert.deepEqual(issues, []);
  const jackets = site.galleries[`${FIXTURE}/jacket`]!;
  assert.deepEqual(jackets.map((item) => item.displayTitle), ["First Song", "Second Song"], "follows the game's own order");
  assert.deepEqual(jackets[1]!.charts?.map((chart) => [chart.difficulty, chart.level, chart.constant]), [["Low", "3", undefined], ["High", "12+", "12.7"]]);
  assert.deepEqual(filters.facets.map((facet) => facet.key), ["chart", "pack", "constant", "bpm"]);
  assert.deepEqual(filters.facets[0]!.options.map((option) => option.value), ["Low", "High"]);
  assert.deepEqual(filters.facets.find((facet) => facet.key === "constant")?.range, { min: 2, max: 12.7, step: 0.1 });
  const partial = fixture({ resources: [{ title: "Unknown Level", aliases: ["别名"], metadata: { charts: [{ difficulty: "Low", constant: "3.1" }, { difficulty: "High", level: "" }] } }] });
  assert.deepEqual(partial.issues, [], "an unknown level is not an error");
  assert.deepEqual(partial.site.resources[0]!.charts?.map((chart) => [chart.difficulty, chart.level, chart.constant]), [["Low", undefined, "3.1"], ["High", undefined, undefined]]);
  assert.ok(jackets[1]!.searchTerms?.includes("第二首"), "aliases also work in the gallery's own search");
  assert.deepEqual(site.games.find((game) => game.slug === FIXTURE)?.categories.map((category) => category.slug), ["jacket", "story-cg"]);
  assert.deepEqual(search("第二首"), ["Second Song"]);
  assert.equal(search("Fixture Game").length, 3);
  assert.deepEqual(searchIndexV1(site.searchIndex), [], "pages older than this game never receive it");
});

test("each skipped onboarding step fails by name", () => {
  const withMetadata = (metadata: Record<string, unknown>): FixtureResource[] => [{ title: "Song", metadata }, ...complete];
  const cases: Array<[string, Parameters<typeof fixture>[0], RegExp]> = [
    ["config", { config: null }, /no GAME_CONFIG entry/u],
    ["icon", { sources: () => ({ hasIcon: () => false }) }, /no icon/u],
    ["resources", { resources: [] }, /no public resource/u],
    ["category", { config: { categoryOrder: ["jacket"] } }, /category story-cg is missing from categoryOrder/u],
    ["featured category", { config: { featuredCategories: ["video"] } }, /featured category video/u],
    ["chart format", { resources: withMetadata({ charts: [{ name: "Low", rating: 3 }] }) }, /1 resources have source charts that the projection drops/u],
    ["part of the charts", { resources: withMetadata({ charts: [{ difficulty: "Low", level: 3 }, { name: "High", level: 9 }] }) }, /1 resources have source charts that the projection drops/u],
    ["hidden type", { resources: [{ title: "Boot", type: "startup" }, ...complete], config: { categoryOrder: ["jacket", "story-cg", "startup"] } }, /category startup has published resources but the site hides this type/u],
    ["difficulty order", { resources: withMetadata({ charts: [{ difficulty: "Extra", level: "15" }] }) }, /difficulty Extra is missing from difficulties/u],
    ["label", { config: { metadataLabels: { artist: "曲师" } } }, /metadata pack has no label/u],
    ["preview", { sources: ({ site }) => ({ site: { ...site, resources: site.resources.map((item) => ({ ...item, preview: { small: null, medium: null, large: null } })) } }) }, /3 resources have no preview image/u],
    ["download", { sources: ({ site }) => ({ site: { ...site, resources: site.resources.map(({ original: _original, ...item }) => item) } }) }, /3 resources have no original download/u],
    ["search", { sources: ({ site }) => ({ site: { ...site, searchIndex: [] } }) }, /3 resources are missing from the search index[\s\S]*searching its display name finds nothing/u],
    ["timeline", { sources: () => ({ timelineGames: new Set() }) }, /no baseline or update/u],
    ["registry", { sources: () => ({ registry: {} }) }, /Stats registry does not list it/u],
    ["version source", { sources: () => ({ monitoredGames: new Set() }) }, /no version source and no reason/u],
    ["outdated exemption", { sources: () => ({ unmonitoredGames: { [FIXTURE]: "reason" } }) }, /still listed in UNMONITORED_GAMES/u],
  ];
  for (const [step, change, expected] of cases) {
    const { issues } = fixture(change);
    assert.match(issues.join("\n"), expected, step);
    assert.ok(issues.every((issue) => issue.startsWith(`${FIXTURE}: `)), step);
    assert.ok(issues.length <= 2, `${step}: ${issues.join("; ")}`);
  }
});
