import fs from "node:fs";
import path from "node:path";
import { ArcaeaBrowseProjection, ArcaeaCategoryBrowseProjection, BrowseDiagnostics, BrowseManifest, PhigrosBrowseProjection, PhigrosCategoryBrowseProjection, RizlineBrowseProjection, RizlineCategoryBrowseProjection, validateBrowseProjectionSet, validateBrowsePublicData, validateCategoryBrowseProjection, validateRizlineBrowseProjection, type ArcaeaBrowseProjectionType, type PhigrosBrowseProjectionType, type RizlineBrowseProjectionType } from "@rhythm-archive/domain/browse.js";
import { InfalsusCategoryBrowseProjection } from "@rhythm-archive/domain/browse.js";
import { validateCatalog } from "@rhythm-archive/domain/validation.js";
import { catalogFileSignature, readCatalogPath } from "@rhythm-archive/domain/catalog-storage.mjs";
import type { Catalog } from "@rhythm-archive/domain/schema.js";
import { buildBrowseGalleryData, isBrowseGame } from "./browse-gallery";
import { applyCategoryBrowseSemantics, publicSearchNamesByResource, type CategoryBrowseProjections } from "./category-browse";
import { namePublicDownloads } from "./download-name";
import { projectCatalog } from "./catalog-projection";
import { loadRawUpdateHistory, projectUpdates } from "./update-history";
import { formatArcaeaAddedVersion } from "./public-display";
import { GAME_CONFIG, type GameId } from "./game-config";
import { sortPublicGames } from "./game-index";
import { publicContentVersion } from "./game-index";
import { ROS_BASE_URL } from "./site-config";
import type { PublicChart, PublicGameIndex, PublicSiteData } from "./types";

let cachedSiteData: PublicSiteData | undefined;
let cachedBrowseProjections: FormalBrowseProjections | undefined;
let cachedCategoryBrowseProjections: CategoryBrowseProjections | undefined;
let cachedBrowseGalleryBuild: ReturnType<typeof buildBrowseGalleryData> | undefined;
let cachedCatalog: Catalog | undefined;
let cachedManifest: ReturnType<typeof BrowseManifest.parse> | undefined;
let sourceStamp = "";
let catalogFiles = ["index.json"];
let cachedRosBaseUrl = "";

function currentSourceStamp(root: string, catalogStamp = catalogFileSignature(path.join(root, "catalog", "index.json"), catalogFiles)): string {
  const files = ["updates/index.json", "browse/manifest.json", "browse/diagnostics.json", "browse/arcaea.json", "browse/phigros.json", "browse/rizline.json", "browse/infalsus.json", "browse/arcaea-semantics.json", "browse/phigros-semantics.json", "browse/rizline-semantics.json"];
  return `${root}|${catalogStamp}|${files.map((file) => {
    const stat = fs.statSync(path.join(root, "catalog", file), { throwIfNoEntry: false });
    return stat ? `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}` : "missing";
  }).join("|")}|${process.env.RHYTHM_ARCHIVE_PREVIEW_STORY_CG ?? ""}`;
}

// One validated snapshot per source revision, shared by all projections.
function refreshSources(): void {
  const root = findWorkspaceRoot();
  if (process.env.NODE_ENV === "production" && sourceStamp.startsWith(`${root}|`)) return;
  const stamp = currentSourceStamp(root);
  if (stamp === sourceStamp) return;
  cachedCatalog = undefined;
  cachedSiteData = undefined;
  cachedBrowseProjections = undefined;
  cachedCategoryBrowseProjections = undefined;
  cachedBrowseGalleryBuild = undefined;
  cachedManifest = undefined;
  sourceStamp = stamp;
}

export type FormalBrowseProjections = {
  arcaea: ArcaeaBrowseProjectionType;
  infalsus: ReturnType<typeof InfalsusCategoryBrowseProjection.parse>;
  phigros: PhigrosBrowseProjectionType;
  rizline: RizlineBrowseProjectionType;
};

export function loadFormalCatalog(): Catalog {
  refreshSources();
  if (cachedCatalog) return cachedCatalog;
  const root = findWorkspaceRoot();
  const snapshot = readCatalogPath(path.join(root, "catalog", "index.json"));
  const validation = validateCatalog(snapshot.document);
  if (!validation.success) {
    const details = validation.issues.slice(0, 3).map((issue) => `${issue.path}: ${issue.message}`).join("; ");
    throw new Error(`Formal Catalog failed runtime validation: ${details}`);
  }
  catalogFiles = snapshot.files;
  sourceStamp = currentSourceStamp(root, snapshot.signature);
  cachedCatalog = validation.data;
  return cachedCatalog;
}

export function getSiteData(rosBaseUrl = ROS_BASE_URL): PublicSiteData {
  refreshSources();
  if (cachedRosBaseUrl !== rosBaseUrl) {
    cachedSiteData = undefined;
    cachedBrowseGalleryBuild = undefined;
    cachedRosBaseUrl = rosBaseUrl;
  }
  if (!cachedSiteData) {
    const catalog = loadFormalCatalog();
    const browse = loadFormalBrowseProjections();
    const publicData = projectPublicData(catalog, browse, loadCategoryBrowseProjections(), rosBaseUrl);
    const updates = projectUpdates(publicData, findWorkspaceRoot());
    const sourceVersions: Partial<Record<GameId, { sourceVersion: string } | undefined>> = cachedManifest?.games ?? {};
    const history = loadRawUpdateHistory(findWorkspaceRoot());
    const versionRecords = [...history.baselines, ...history.records]
      .sort((left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt));
    const games = publicData.games.map((game) => {
      const { contentVersion: _inferredVersion, ...entry } = game;
      // Prefer adopted sources, then dated content records (including initial baselines).
      // Build IDs and batch labels remain provenance, not game versions.
      const contentVersion = [
        sourceVersions[game.slug]?.sourceVersion,
        ...versionRecords.filter((record) => record.game === game.slug).map((record) => record.contentVersion),
      ].map((version) => publicContentVersion(typeof version === "string" ? version : undefined))
        .find((version) => /^\d+(?:\.\d+)+(?:[a-z])?$/iu.test(version));
      return { ...entry, ...(contentVersion ? { contentVersion } : {}) };
    });
    cachedSiteData = { ...publicData, games, updates };
  }
  return cachedSiteData;
}

/** The full public projection of a Catalog, before versions and the update timeline are attached. */
export function projectPublicData(catalog: Catalog, browse: FormalBrowseProjections, categoryBrowse: CategoryBrowseProjections, rosBaseUrl: string): PublicSiteData {
  const projected = enrichFormalBrowseMetadata(projectCatalog(catalog, rosBaseUrl), browse);
  const publicData = applyCategoryBrowseSemantics(projected, categoryBrowse, publicSearchNamesByResource(browse, catalog.resources));
  publicData.resources.forEach(namePublicDownloads);
  return publicData;
}

function enrichFormalBrowseMetadata(siteData: PublicSiteData, browse: FormalBrowseProjections): PublicSiteData {
  type MetadataValue = string | number | boolean;
  const valuesByResource = new Map<string, Map<string, Set<MetadataValue>>>();
  const chartsByResource = new Map<string, PublicChart[]>();
  const add = (resourceId: string | null | undefined, key: string, value: MetadataValue | null | undefined): void => {
    if (!resourceId || value === null || value === undefined || (typeof value === "string" && value.trim().length === 0)) return;
    const byKey = valuesByResource.get(resourceId) ?? new Map<string, Set<MetadataValue>>();
    const values = byKey.get(key) ?? new Set<MetadataValue>();
    values.add(value);
    byKey.set(key, values);
    valuesByResource.set(resourceId, byKey);
  };
  const addCharts = (resourceId: string | null | undefined, charts: PublicChart[]): void => {
    if (!resourceId || charts.length === 0) return;
    const previous = chartsByResource.get(resourceId) ?? [];
    const merged = new Map(previous.map((chart) => [chartKey(chart), chart]));
    for (const chart of charts) merged.set(chartKey(chart), chart);
    chartsByResource.set(resourceId, [...merged.values()]);
  };

  const arcaeaCharts = (charts: ArcaeaBrowseProjectionType["songs"][number]["charts"]): PublicChart[] => charts.map((chart) => ({
    difficulty: chart.difficultyClass,
    level: chart.displayLevel,
    ...(chart.title ? { title: chart.title } : {}),
    ...(chart.artist ? { artist: chart.artist } : {}),
    available: true,
    status: "available",
  }));
  const phigrosCharts = (charts: PhigrosBrowseProjectionType["tracks"][number]["charts"]): PublicChart[] => charts
    .filter((chart) => chart.structurallyPresent && !chart.errorVariant)
    .map((chart) => {
    return {
      difficulty: chart.difficultyClass,
      available: true,
      status: chart.difficultyClass === "Legacy" ? "legacy" : "available",
    };
  });

  for (const song of browse.arcaea.songs) {
    for (const artwork of song.artworks) {
      if (!artwork.resourceId) continue;
      add(artwork.resourceId, "sourceTitle", song.displayTitle);
      add(artwork.resourceId, "artist", song.artist);
      add(artwork.resourceId, "songId", song.songId);
      add(artwork.resourceId, "pack", song.pack.displayName);
      add(artwork.resourceId, "version", song.version);
      add(artwork.resourceId, "bpm", song.bpm);
      add(artwork.resourceId, "side", song.sideRaw);
      const chart = artwork.difficultyClass ? song.charts.find((candidate) => candidate.difficultyClass === artwork.difficultyClass) : undefined;
      add(artwork.resourceId, "difficulty", chart?.difficultyClass);
      add(artwork.resourceId, "difficultyTitle", chart?.title);
      add(artwork.resourceId, "difficultyArtist", chart?.artist);
      // A difficulty jacket owns only its chart; shared jackets exclude charts
      // whose artwork resolves to another Resource. Missing artwork still falls back.
      const artworkCharts = song.charts.filter((candidate) => artwork.difficultyClass
        ? candidate.difficultyClass === artwork.difficultyClass
        : !song.artworks.some((other) => other.role === "difficulty"
          && other.resourceId && other.resourceId !== artwork.resourceId
          && other.difficultyClass === candidate.difficultyClass));
      addCharts(artwork.resourceId, arcaeaCharts(artworkCharts));
    }
  }
  for (const special of browse.arcaea.specials) {
    for (const artwork of special.artworks) {
      if (!artwork.resourceId) continue;
      add(artwork.resourceId, "sourceTitle", special.specialTitle);
      add(artwork.resourceId, "specialYear", special.year);
      add(artwork.resourceId, "specialVersion", special.version);
      add(artwork.resourceId, "specialReleaseDate", special.releaseDate);
    }
  }
  for (const track of browse.phigros.tracks) {
    add(track.artwork?.resourceId, "sourceTitle", track.displayTitle);
    add(track.artwork?.resourceId, "artist", track.displayArtist);
    addCharts(track.artwork?.resourceId, phigrosCharts(track.charts));
  }
  for (const song of browse.rizline.songs) {
    for (const artwork of song.artworks) {
      add(artwork.resourceId, "sourceTitle", song.displayTitle);
      add(artwork.resourceId, "artist", song.musicArtist);
      add(artwork.resourceId, "musicArtist", song.musicArtist);
      add(artwork.resourceId, "songId", song.songId);
      add(artwork.resourceId, "illustrator", song.illustrator);
      add(artwork.resourceId, "disc", song.disc);
      add(artwork.resourceId, "trackSeries", song.trackSeries.map((series) => series.name).join(" · "));
    }
  }

  const unique = (byKey: Map<string, Set<MetadataValue>> | undefined, key: string): MetadataValue | undefined => {
    const values = byKey?.get(key);
    return values?.size === 1 ? [...values][0] : undefined;
  };
  const resources = siteData.resources.map((resource) => {
    const byKey = valuesByResource.get(resource.resourceId);
    const metadata = { ...resource.metadata };
    for (const key of ["artist", "pack", "version", "bpm", "side", "songId", "difficulty", "difficultyTitle", "difficultyArtist", "specialYear"]) {
      const value = unique(byKey, key);
      if (value !== undefined) metadata[key] = value;
    }
    const specialVersion = unique(byKey, "specialVersion");
    if (specialVersion !== undefined) metadata.version = specialVersion;
    const specialReleaseDate = unique(byKey, "specialReleaseDate");
    if (specialReleaseDate !== undefined) metadata.releaseDate = specialReleaseDate;
    if (resource.game === "arcaea" && typeof metadata.version === "string") metadata.version = formatArcaeaAddedVersion(metadata.version);
    const rawUpdateVersion = metadata.updateVersion;
    const updateDate = typeof metadata.updateDate === "string" ? metadata.updateDate : extractDateFromVersion(rawUpdateVersion);
    if (resource.game === "paradigm-reboot" && typeof rawUpdateVersion === "string") metadata.updateVersion = formatPublicVersion(rawUpdateVersion);
    if (resource.game === "paradigm-reboot" && updateDate) metadata.updateDate = updateDate;
    const formalCharts = chartsByResource.get(resource.resourceId);
    const charts = resource.game === "phigros" && formalCharts
      ? mergePhigrosCharts(resource.charts ?? [], formalCharts, resource.metadata.charter)
      : resource.game === "arcaea" && formalCharts
        ? formalCharts.map((chart) => ({ ...(resource.charts ?? []).find((base) => base.difficulty === chart.difficulty), ...chart }))
      : formalCharts ?? resource.charts ?? (resource.resourceType === "jacket" ? [] : undefined);
    const availableCharts = (charts ?? [])
      .filter((chart) => chart.available !== false && chart.status !== "error" && chart.status !== "legacy");
    const chartFacetValues = [...new Set([...availableCharts, ...(resource.specialCharts ?? []).filter((chart) => chart.available !== false && chart.status !== "error" && chart.status !== "legacy")].map((chart) => chart.difficulty))];
    const facets = { ...resource.facets };
    if (chartFacetValues.length > 0) facets.chart = chartFacetValues;
    const addFacetValue = (key: string, value: unknown): void => {
      if (value === null || value === undefined) return;
      const text = String(value).trim();
      if (!text) return;
      facets[key] = [...new Set([...(facets[key] ?? []), text])];
    };
    if (resource.game !== "dynamix") addFacetValue("pack", metadata.pack ?? metadata.packName);
    if (resource.game === "paradigm-reboot") {
      const versionValues = [...(facets.version ?? []), metadata.updateVersion ?? metadata.version]
        .flatMap((value) => paradigmVersionFacetValues(value));
      if (versionValues.length > 0) facets.version = [...new Set(versionValues)];
    } else {
      addFacetValue("version", metadata.updateVersion ?? metadata.version);
    }
    addFacetValue("bpm", metadata.bpm);
    addFacetValue("updateDate", updateDate);
    if (resource.resourceType === "jacket") {
      const levelFacetValues = [...new Set(availableCharts.map((chart) => chart.level).filter((value): value is string => Boolean(value)))];
      const constantFacetValues = [...new Set(availableCharts.map((chart) => chart.constant).filter((value): value is string => Boolean(value)))];
      if (levelFacetValues.length > 0) facets.level = levelFacetValues;
      if (constantFacetValues.length > 0) facets.constant = constantFacetValues;
    }
    const sourceTitle = unique(byKey, "sourceTitle");
    const difficulty = unique(byKey, "difficulty");
    const difficultyTitle = unique(byKey, "difficultyTitle");
    const displayTitle = resource.resourceType === "jacket"
      && typeof difficulty === "string"
      && typeof difficultyTitle === "string"
      ? difficultyTitle
      : sourceTitle;
    const artist = unique(byKey, "artist");
    return {
      ...resource,
      ...(resource.resourceType === "jacket" && typeof displayTitle === "string" ? { displayTitle } : {}),
      ...(typeof artist === "string" ? { artist } : {}),
      ...(resource.resourceType === "jacket" ? {
        charts: charts ?? [],
        chartDataStatus: (charts ?? []).length > 0 || (resource.specialCharts ?? []).length > 0 ? "available" as const : "unavailable" as const,
      } : {}),
      ...(Object.keys(facets).length > 0 ? { facets } : {}),
      metadata,
    };
  });
  const resourcesById = new Map(resources.map((resource) => [resource.resourceId, resource]));
  const galleries = Object.fromEntries(Object.entries(siteData.galleries).map(([key, items]) => [key, items.map((item) => resourcesById.get(item.resourceId) ?? item)]));
  // Search entries are produced once from the final Resources by applyCategoryBrowseSemantics.
  // Rebuilding them here as well would be a second implementation of the same keyword rule.
  return { ...siteData, resources, galleries };
}

function extractDateFromVersion(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const matches = [...value.matchAll(/(?:^|[^0-9])(20\d{2})[\/-](\d{1,2})[\/-](\d{1,2})(?:[^0-9]|$)/gu)];
  const match = matches.at(-1);
  if (!match) return undefined;
  return `${match[1]}-${match[2]!.padStart(2, "0")}-${match[3]!.padStart(2, "0")}`;
}

function formatPublicVersion(value: string): string {
  return value.split(",").map((part) => part.trim().replace(/^ver\.?\s*/iu, "").replace(/\s*\([^)]*\)$/u, "")).filter(Boolean).join(", ");
}

function paradigmVersionFacetValues(value: unknown): string[] {
  if (typeof value !== "string") return [];
  return value.split(",")
    .map((part) => part.trim().replace(/^ver\.?\s*/iu, "").replace(/\s*\([^)]*\)$/u, ""))
    .map((part) => {
      const match = /^(\d+)(?:\.(\d+))?/u.exec(part);
      if (!match) return undefined;
      return match[2] === undefined ? match[1] : `${match[1]}.${match[2]}`;
    })
    .filter((version): version is string => Boolean(version));
}

function chartKey(chart: PublicChart): string {
  return [chart.difficulty, chart.level ?? "", chart.notes ?? "", chart.constant ?? "", chart.title ?? "", chart.artist ?? "", chart.noter ?? "", chart.source ?? "", chart.status ?? ""].join("|");
}

function mergePhigrosCharts(base: PublicChart[], overlay: PublicChart[], charterValue: unknown): PublicChart[] {
  const merged = new Map<string, PublicChart>();
  for (const chart of base) merged.set(chart.difficulty, chart);
  for (const chart of overlay) {
    merged.set(chart.difficulty, { ...(merged.get(chart.difficulty) ?? {}), ...chart });
  }
  const charters = parsePhigrosCharters(charterValue);
  return [...merged.values()].map((chart) => {
    const noter = charters.get(chart.difficulty);
    return noter && !chart.noter ? { ...chart, noter } : chart;
  });
}

function parsePhigrosCharters(value: unknown): Map<string, string> {
  if (typeof value !== "string") return new Map();
  const charters = new Map<string, string>();
  for (const part of value.split(/\s*\/\s*(?=(?:EZ|HD|IN|AT|Legacy)\s*:)/u)) {
    const separator = part.indexOf(":");
    if (separator <= 0) continue;
    const difficulty = part.slice(0, separator).trim();
    const noter = part.slice(separator + 1).trim();
    if (noter) charters.set(difficulty, noter);
  }
  return charters;
}

export function loadCategoryBrowseProjections(): CategoryBrowseProjections {
  refreshSources();
  if (cachedCategoryBrowseProjections) return cachedCategoryBrowseProjections;
  const catalog = loadFormalCatalog();
  const arcaea = parseCategoryBrowseFile("arcaea-semantics.json", ArcaeaCategoryBrowseProjection);
  const infalsus = loadFormalBrowseProjections().infalsus;
  const phigros = parseCategoryBrowseFile("phigros-semantics.json", PhigrosCategoryBrowseProjection);
  const rizline = parseCategoryBrowseFile("rizline-semantics.json", RizlineCategoryBrowseProjection);
  const arcaeaValidation = validateCategoryBrowseProjection(arcaea, catalog);
  if (!arcaeaValidation.success) throw new Error(`Arcaea semantic Browse failed runtime validation: ${arcaeaValidation.issues.slice(0, 5).join("; ")}`);
  const phigrosValidation = validateCategoryBrowseProjection(phigros, catalog);
  if (!phigrosValidation.success) throw new Error(`Phigros semantic Browse failed runtime validation: ${phigrosValidation.issues.slice(0, 5).join("; ")}`);
  const infalsusValidation = validateCategoryBrowseProjection(infalsus, catalog);
  if (!infalsusValidation.success) throw new Error("In Falsus semantic Browse failed runtime validation: " + infalsusValidation.issues.slice(0, 5).join("; "));
  const rizlineValidation = validateCategoryBrowseProjection(rizline, catalog);
  const infalsusPublicDataIssues = validateBrowsePublicData(infalsus);
  if (infalsusPublicDataIssues.length > 0) throw new Error(`In Falsus semantic Browse contains local or sensitive data: ${infalsusPublicDataIssues.slice(0, 5).join("; ")}`);
  if (!rizlineValidation.success) throw new Error("Rizline semantic Browse failed runtime validation: " + rizlineValidation.issues.slice(0, 5).join("; "));
  const publicDataIssues = validateBrowsePublicData({ arcaea, phigros, rizline, infalsus });
  if (publicDataIssues.length > 0) throw new Error(`Semantic Browse contains local or sensitive data: ${publicDataIssues.slice(0, 5).join("; ")}`);
  cachedCategoryBrowseProjections = { arcaea, phigros, rizline, infalsus };
  return cachedCategoryBrowseProjections;
}

export function loadFormalBrowseProjections(): FormalBrowseProjections {
  refreshSources();
  if (cachedBrowseProjections) return cachedBrowseProjections;

  const catalog = loadFormalCatalog();
  const result = {
    infalsus: parseFormalBrowseFile("infalsus.json", InfalsusCategoryBrowseProjection),
    arcaea: parseFormalBrowseFile("arcaea.json", ArcaeaBrowseProjection),
    phigros: parseFormalBrowseFile("phigros.json", PhigrosBrowseProjection),
    rizline: parseFormalBrowseFile("rizline.json", RizlineBrowseProjection),
    manifest: parseFormalBrowseFile("manifest.json", BrowseManifest),
    diagnostics: parseFormalBrowseFile("diagnostics.json", BrowseDiagnostics),
  };
  const infalsusValidation = validateCategoryBrowseProjection(result.infalsus, catalog);
  if (!infalsusValidation.success) throw new Error("In Falsus Browse Projection failed runtime validation: " + infalsusValidation.issues.slice(0, 5).join("; "));
  const validation = validateBrowseProjectionSet({ arcaea: result.arcaea, phigros: result.phigros, manifest: result.manifest, diagnostics: result.diagnostics }, catalog);
  if (!validation.success) throw new Error(`Formal Browse Projection failed runtime validation: ${validation.issues.slice(0, 5).join("; ")}`);
  const rizlineValidation = validateRizlineBrowseProjection(result.rizline, catalog);
  if (!rizlineValidation.success) throw new Error("Rizline Browse Projection failed runtime validation: " + rizlineValidation.issues.slice(0, 5).join("; "));
  const publicDataIssues = validateBrowsePublicData(result);
  if (publicDataIssues.length > 0) throw new Error(`Formal Browse Projection contains local or sensitive data: ${publicDataIssues.slice(0, 5).join("; ")}`);

  cachedBrowseProjections = { arcaea: result.arcaea, phigros: result.phigros, rizline: result.rizline, infalsus: result.infalsus };
  cachedManifest = result.manifest;
  return cachedBrowseProjections;
}

export function getBrowseGalleryBuild(): ReturnType<typeof buildBrowseGalleryData> {
  refreshSources();
  cachedBrowseGalleryBuild ??= buildBrowseGalleryData(getSiteData(), loadFormalBrowseProjections());
  return cachedBrowseGalleryBuild;
}

export function getPublicNavigationGames(): PublicGameIndex[] {
  const siteData = getSiteData();
  const browseBuild = getBrowseGalleryBuild();
  const jacketCounts = Object.fromEntries(
    (Object.keys(GAME_CONFIG) as GameId[]).map((game) => {
      const count = isBrowseGame(game) ? browseBuild[game].items.length : siteData.galleries[game + "/jacket"]?.length ?? 0;
      return [game, count];
    }),
  ) as Record<GameId, number>;

  const navigationGames = siteData.games.filter((game) => game.count > 0).map((game) => {
    const categories = game.categories.map((category) => category.slug === "jacket"
      ? { ...category, count: jacketCounts[game.slug] }
      : category);
    return {
      ...game,
      categories,
      featuredCategories: game.featuredCategories.map((category) => categories.find((candidate) => candidate.slug === category.slug) ?? category),
    };
  });
  return sortPublicGames(navigationGames);
}

export function findWorkspaceRoot(): string {
  const candidates = [
    path.resolve(process.cwd()),
    path.resolve(process.cwd(), "..", ".."),
  ];
  const root = candidates.find((candidate) => fs.existsSync(path.join(candidate, "catalog", "index.json")));
  if (!root) throw new Error("Workspace root with catalog/index.json was not found.");
  return root;
}

function findWorkspaceFile(...parts: string[]): string {
  const root = findWorkspaceRoot();
  return path.join(root, ...parts);
}

function parseFormalBrowseFile<T>(filename: string, schema: { parse: (value: unknown) => T }): T {
  return schema.parse(JSON.parse(fs.readFileSync(findWorkspaceFile("catalog", "browse", filename), "utf8")) as unknown);
}

function parseCategoryBrowseFile<T>(filename: string, schema: { parse: (value: unknown) => T }): T {
  return schema.parse(JSON.parse(fs.readFileSync(findWorkspaceFile("catalog", "browse", filename), "utf8")) as unknown);
}
