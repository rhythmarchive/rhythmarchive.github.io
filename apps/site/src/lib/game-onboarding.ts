import type { Resource } from "@rhythm-archive/domain/schema.js";
import { gameCategoryLabel, isMilthmStoryDifficulty, type GameConfig, type GameId, type ResourceTypeId } from "./game-config";
import { isBrowseGame } from "./browse-gallery";
import { CUSTOM_CHART_GAMES } from "./catalog-projection";
import { getCategoryBrowseConfig } from "./category-browse";
import { rankSearchEntries } from "./search";
import type { PublicDownload, PublicSiteData } from "./types";

/** Everything a public game is built from. Plain inputs, so a fixture can stand in for a real game. */
export type OnboardingSources = {
  configs: Readonly<Record<string, GameConfig | undefined>>;
  catalog: ReadonlyArray<Pick<Resource, "id" | "resourceType" | "lifecycle" | "metadata"> & { game: string }>;
  site: Pick<PublicSiteData, "games" | "resources" | "searchIndex">;
  timelineGames: ReadonlySet<string>;
  /** Slug to display name, as accepted by the Stats Worker and by reminder settlement. */
  registry: Readonly<Record<string, string | undefined>>;
  monitoredGames: ReadonlySet<string>;
  unmonitoredGames: Readonly<Record<string, string | undefined>>;
  hasIcon: (game: string) => boolean;
  isInR2: (download: PublicDownload) => boolean;
};

// Metadata that detail pages show only when the game's config names it, with accepted substitutes.
const LABELLED_METADATA = [["pack"], ["jacketIllustrator"], ["illustrator"], ["bpm", "bpmRange"]] as const;

function sourceCharts(resource: OnboardingSources["catalog"][number]): number {
  const charts: unknown[] = resource.resourceType === "jacket" && Array.isArray(resource.metadata.charts) ? resource.metadata.charts : [];
  // Milthm deliberately keeps its story charts out of the site.
  return charts.filter((chart) => !isMilthmStoryDifficulty((chart as { difficulty?: string } | null)?.difficulty ?? "")).length;
}

/** Steps that would otherwise be missed without any error. Empty when every game is fully connected. */
export function gameOnboardingIssues(games: readonly string[], sources: OnboardingSources): string[] {
  const issues: string[] = [];
  const rawById = new Map(sources.catalog.map((resource) => [resource.id, resource]));
  const searchable = new Set(sources.site.searchIndex.map((entry) => entry.resourceId));
  for (const game of games) {
    const report = (issue: string): void => { issues.push(`${game}: ${issue}`); };
    const config = sources.configs[game];
    if (!config) {
      report("no GAME_CONFIG entry");
      continue;
    }
    const resources = sources.site.resources.filter((resource) => resource.game === game);
    const categories = sources.site.games.find((entry) => entry.slug === game)?.categories ?? [];
    if (!resources.length || !categories.length) report("no public resource");
    if (!sources.hasIcon(game)) report("no icon in public/game-icons (png and webp) or REMOTE_GAME_ICONS");
    for (const { slug } of categories) if (!config.categoryOrder.includes(slug as ResourceTypeId)) report(`category ${slug} is missing from categoryOrder`);
    for (const slug of config.featuredCategories) if (!config.categoryOrder.includes(slug)) report(`featured category ${slug} is missing from categoryOrder`);

    const count = (issue: string, affected: readonly unknown[]): void => { if (affected.length) report(`${affected.length} resources ${issue}`); };
    count("have no preview image", resources.filter(({ preview }) => !preview.small && !preview.medium && !preview.large));
    count("have no original download", resources.filter((resource) => !resource.original));
    count("are missing from the search index", resources.filter((resource) => !searchable.has(resource.resourceId)));
    count("have source charts that the projection drops", resources.filter((resource) => {
      const source = rawById.get(resource.resourceId);
      const expected = source ? sourceCharts(source) : 0;
      const published = resource.charts?.length ?? 0;
      // Custom parsers skip placeholders on purpose, so only a jacket losing every chart is an error there.
      return CUSTOM_CHART_GAMES.has(game) ? expected > 0 && published === 0 : published < expected;
    }));
    const hidden = config.categoryOrder.filter((type) => !categories.some(({ slug }) => slug === type)
      && sources.catalog.some((resource) => resource.game === game && resource.resourceType === type && resource.lifecycle.status === "published"));
    for (const type of hidden) report(`category ${type} has published resources but the site hides this type`);
    const difficulties = new Set(resources.flatMap((resource) => (resource.charts ?? []).map((chart) => chart.difficulty)));
    for (const difficulty of difficulties) if (!config.difficulties.includes(difficulty)) report(`difficulty ${difficulty} is missing from difficulties`);
    for (const [key, ...substitutes] of LABELLED_METADATA) {
      if (![key, ...substitutes].some((name) => config.metadataLabels[name]) && resources.some((resource) => resource.metadata[key] !== undefined)) report(`metadata ${key} has no label, so detail pages hide it`);
    }
    if (resources.length && !rankSearchEntries(sources.site.searchIndex, config.displayName).some((entry) => entry.game === game)) report("searching its display name finds nothing");

    if (!sources.timelineGames.has(game)) report("no baseline or update in catalog/updates/index.json");
    if (sources.registry[game] !== config.displayName) report("Stats registry does not list it under its display name");
    const monitored = sources.monitoredGames.has(game);
    if (monitored === Boolean(sources.unmonitoredGames[game])) {
      report(monitored ? "has a version source but is still listed in UNMONITORED_GAMES" : "no version source and no reason in UNMONITORED_GAMES");
    }
  }
  return issues;
}

const share = (part: number, whole: number): string => (part === 0 ? "无" : part === whole ? "全部" : "部分");

/** What each game offers beyond the shared identity, routes, search and statistics. Derived, never edited by hand. */
export function gameCapabilityTable(games: readonly string[], sources: OnboardingSources): string {
  const rows = [...games].sort().map((game) => {
    const config = sources.configs[game]!;
    const resources = sources.site.resources.filter((resource) => resource.game === game);
    const jackets = resources.filter((resource) => resource.resourceType === "jacket");
    const charts = jackets.flatMap((resource) => resource.charts ?? []);
    const slugs = sources.site.games.find((entry) => entry.slug === game)?.categories.map((category) => category.slug) ?? [];
    const filters = new Set(getCategoryBrowseConfig(game as GameId, "jacket", jackets).facets.map((facet) => facet.key));
    const numeric = filters.has("constant") ? "定数" : filters.has("level") ? "整数等级" : "无";
    return [
      `${config.displayName} \`${game}\``,
      slugs.map((slug) => gameCategoryLabel(game as GameId, slug as ResourceTypeId)).join("、"),
      isBrowseGame(game) ? "专属 Browse" : "通用图库",
      charts.length ? config.difficulties.length + " 档" : "无",
      numeric,
      share(resources.filter((resource) => resource.upscaled).length, resources.length),
      share(resources.filter((resource) => resource.original && sources.isInR2(resource.original)).length, resources.length),
      sources.monitoredGames.has(game) ? "有" : "无",
    ];
  });
  const header = ["游戏", "公开分类", "曲绘浏览", "谱面难度", "数值筛选", "高清图", "R2 副本", "版本来源"];
  return [header, header.map(() => "---"), ...rows].map((cells) => `| ${cells.join(" | ")} |`).join("\n");
}
