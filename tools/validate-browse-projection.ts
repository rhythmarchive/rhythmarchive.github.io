import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { open, readFile, realpath, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import {
  ArcaeaBrowseProjection,
  ArcaeaCategoryBrowseProjection,
  BrowseDiagnostics,
  BrowseManifest,
  PhigrosCategoryBrowseProjection,
  PhigrosBrowseProjection,
  RizlineBrowseProjection,
  RizlineCategoryBrowseProjection,
  InfalsusCategoryBrowseProjection,
  browseProjectionSha256,
  catalogSha256FromValue,
  validateBrowsePublicData,
  validateCategoryBrowseProjection,
  validateRizlineBrowseProjection,
  validateBrowseProjectionSet,
  type BrowseProjectionBuildResult,
} from "../packages/domain/src/browse.js";
import { validateCatalog } from "../packages/domain/src/validation.js";
import { Catalog } from "../packages/domain/src/schema.js";
import { findWorkspaceRoot, loadFormalCatalog } from "../apps/site/src/lib/site-data.js";
import { fileURLToPath } from "node:url";

function argument(argv: string[], name: string, fallback: string): string {
  const index = argv.indexOf(name);
  return index >= 0 && argv[index + 1] ? argv[index + 1]! : fallback;
}

async function json(filePath: string): Promise<unknown> {
  return JSON.parse(await readFile(filePath, "utf8")) as unknown;
}

async function loadCatalogFile(filePath: string): Promise<Catalog> {
  if (filePath === path.resolve("catalog/index.json")) return loadFormalCatalog();
  const validation = validateCatalog(await json(filePath));
  if (!validation.success) throw new Error("Catalog could not be read or validated: " + validation.issues.slice(0, 3).join("; "));
  return validation.data;
}

function withoutUpdateDates(catalog: Catalog): Catalog {
  return {
    ...catalog,
    resources: catalog.resources.map(resource => {
      const { updateDate: _updateDate, ...metadata } = resource.metadata;
      return { ...resource, metadata };
    }),
  };
}

async function verifyDateRefreshPaths(catalogPath: string, manifestPath: string): Promise<void> {
  for (const filePath of [catalogPath, path.dirname(manifestPath), manifestPath]) {
    if (await realpath(filePath) !== filePath) {
      throw new Error("Refresh Catalog dates using the Public repository's real Catalog and Browse paths.");
    }
  }
}

export async function validateBrowseFiles(): Promise<void> {
  const argv = process.argv.slice(2);
  const refreshDates = argv.includes("--refresh-catalog-dates");
  const root = refreshDates ? await realpath(findWorkspaceRoot()) : process.cwd();
  if (refreshDates && (argv.includes("--catalog") || argv.includes("--output") || await realpath(process.cwd()) !== root)) {
    throw new Error("Refresh Catalog dates from the Public repository root using its default Catalog and Browse paths.");
  }
  const catalogPath = path.resolve(root, argument(argv, "--catalog", "catalog/index.json"));
  const outputDirectory = path.resolve(root, argument(argv, "--output", "catalog/browse"));
  const manifestPath = path.join(outputDirectory, "manifest.json");
  if (refreshDates) await verifyDateRefreshPaths(catalogPath, manifestPath);
  const catalogSnapshot = refreshDates ? await stat(catalogPath) : undefined;
  const catalog = await loadCatalogFile(catalogPath);
  const arcaea = ArcaeaBrowseProjection.parse(await json(path.join(outputDirectory, "arcaea.json")));
  const phigros = PhigrosBrowseProjection.parse(await json(path.join(outputDirectory, "phigros.json")));
  const arcaeaSemantics = ArcaeaCategoryBrowseProjection.parse(await json(path.join(outputDirectory, "arcaea-semantics.json")));
  const phigrosSemantics = PhigrosCategoryBrowseProjection.parse(await json(path.join(outputDirectory, "phigros-semantics.json")));
  const manifestText = await readFile(manifestPath, "utf8");
  let manifest = BrowseManifest.parse(JSON.parse(manifestText));
  const catalogHash = catalogSnapshot ? catalogSha256FromValue(catalog) : manifest.catalog.catalogSha256;
  let updatedManifest: string | undefined;
  if (manifest.catalog.catalogSha256 !== catalogHash) {
    const previous = Catalog.parse(JSON.parse(execFileSync("git", ["show", "HEAD:catalog/index.json"], {
      encoding: "utf8", maxBuffer: 128 * 1024 * 1024,
    })));
    if (manifest.catalog.catalogSha256 !== catalogSha256FromValue(previous) ||
        catalogSha256FromValue(withoutUpdateDates(previous)) !== catalogSha256FromValue(withoutUpdateDates(catalog))) {
      throw new Error("Date refresh requires the HEAD Browse digest and changes limited to Resource metadata.updateDate.");
    }
    const oldHash = manifest.catalog.catalogSha256;
    const target = `"catalogSha256": "${oldHash}"`;
    if (manifestText.split(target).length !== 2) throw new Error("Expected a single Catalog digest in the Browse manifest.");
    updatedManifest = manifestText.replace(target, `"catalogSha256": "${catalogHash}"`);
    manifest = BrowseManifest.parse(JSON.parse(updatedManifest));
  }
  const rizlineFile = manifest.files.rizline;
  const rizlineSemanticsFile = manifest.files.rizlineSemantics;
  const rizlineManifest = manifest.games.rizline;
  if (!rizlineFile || !rizlineSemanticsFile || !rizlineManifest) throw new Error("Browse manifest does not register Rizline projections.");
  const rizline = RizlineBrowseProjection.parse(await json(path.join(outputDirectory, rizlineFile)));
  const rizlineSemantics = RizlineCategoryBrowseProjection.parse(await json(path.join(outputDirectory, rizlineSemanticsFile)));
  const infalsusFile = manifest.files.infalsus;
  const infalsusSemanticsFile = manifest.files.infalsusSemantics;
  const infalsusManifest = manifest.games.infalsus;
  if (!infalsusFile || !infalsusSemanticsFile || !infalsusManifest) throw new Error("Browse manifest does not register In Falsus projections.");
  const infalsus = InfalsusCategoryBrowseProjection.parse(await json(path.join(outputDirectory, infalsusFile)));
  const infalsusSemantics = InfalsusCategoryBrowseProjection.parse(await json(path.join(outputDirectory, infalsusSemanticsFile)));
  const diagnostics = BrowseDiagnostics.parse(await json(path.join(outputDirectory, "diagnostics.json")));
  const result = { arcaea, phigros, manifest, diagnostics } satisfies BrowseProjectionBuildResult;
  const validation = validateBrowseProjectionSet(result, catalog);
  if (!validation.success) throw new Error(`Browse Projection validation failed: ${validation.issues.join("; ")}`);
  const arcaeaSemanticValidation = validateCategoryBrowseProjection(arcaeaSemantics, catalog);
  if (!arcaeaSemanticValidation.success) throw new Error(`Arcaea semantic Browse validation failed: ${arcaeaSemanticValidation.issues.join("; ")}`);
  const phigrosSemanticValidation = validateCategoryBrowseProjection(phigrosSemantics, catalog);
  if (!phigrosSemanticValidation.success) throw new Error(`Phigros semantic Browse validation failed: ${phigrosSemanticValidation.issues.join("; ")}`);
  const rizlineValidation = validateRizlineBrowseProjection(rizline, catalog);
  if (!rizlineValidation.success) throw new Error("Rizline Browse validation failed: " + rizlineValidation.issues.join("; "));
  const rizlineSemanticValidation = validateCategoryBrowseProjection(rizlineSemantics, catalog);
  if (!rizlineSemanticValidation.success) throw new Error("Rizline semantic Browse validation failed: " + rizlineSemanticValidation.issues.join("; "));
  const infalsusValidation = validateCategoryBrowseProjection(infalsus, catalog);
  if (!infalsusValidation.success) throw new Error("In Falsus Browse validation failed: " + infalsusValidation.issues.join("; "));
  const infalsusSemanticValidation = validateCategoryBrowseProjection(infalsusSemantics, catalog);
  if (!infalsusSemanticValidation.success) throw new Error("In Falsus semantic Browse validation failed: " + infalsusSemanticValidation.issues.join("; "));
  if (rizlineManifest.fileSha256 !== browseProjectionSha256(rizline)) throw new Error("Browse manifest Rizline file hash does not match rizline.json.");
  if (rizlineManifest.sourceVersion !== rizline.source.version || rizlineManifest.sourceSha256 !== rizline.source.sha256) throw new Error("Browse manifest Rizline source metadata does not match rizline.json.");
  if (infalsusManifest.fileSha256 !== browseProjectionSha256(infalsus)) throw new Error("Browse manifest In Falsus file hash does not match infalsus.json.");
  if (infalsusManifest.sourceSha256 !== infalsus.source.sha256) throw new Error("Browse manifest In Falsus source metadata does not match infalsus.json.");
  if (infalsusManifest.recordCounts.songs !== infalsus.resources.length || infalsusManifest.recordCounts.artworks !== infalsus.resources.length) throw new Error("Browse manifest In Falsus record counts do not match infalsus.json.");
  const publicDataIssues = validateBrowsePublicData({ ...result, rizline, infalsus });
  if (publicDataIssues.length > 0) throw new Error(`Browse JSON contains local/sensitive data: ${publicDataIssues.join("; ")}`);
  const semanticPublicDataIssues = validateBrowsePublicData({ arcaea: arcaeaSemantics, phigros: phigrosSemantics, rizline: rizlineSemantics, infalsus: infalsusSemantics });
  if (semanticPublicDataIssues.length > 0) throw new Error(`Semantic Browse JSON contains local/sensitive data: ${semanticPublicDataIssues.join("; ")}`);
  if (updatedManifest && catalogSnapshot) {
    await verifyDateRefreshPaths(catalogPath, manifestPath);
    const temporaryPath = path.join(outputDirectory, `.manifest.json.partial-${randomUUID()}`);
    const temporary = await open(temporaryPath, "wx");
    try {
      try { await temporary.writeFile(updatedManifest, "utf8"); } finally { await temporary.close(); }
      await verifyDateRefreshPaths(catalogPath, manifestPath);
      const currentCatalog = await stat(catalogPath);
      if (currentCatalog.dev !== catalogSnapshot.dev || currentCatalog.ino !== catalogSnapshot.ino ||
          currentCatalog.ctimeMs !== catalogSnapshot.ctimeMs || currentCatalog.mtimeMs !== catalogSnapshot.mtimeMs ||
          currentCatalog.size !== catalogSnapshot.size ||
          await readFile(manifestPath, "utf8") !== manifestText) {
        throw new Error("Catalog or Browse manifest changed during validation; rerun the check.");
      }
      await rename(temporaryPath, manifestPath);
    } finally {
      await rm(temporaryPath, { force: true });
    }
  }
  console.log(JSON.stringify({
    outputDirectory,
    schemaVersion: manifest.schemaVersion,
    arcaea: arcaea.recordCounts,
    phigros: phigros.recordCounts,
    semantic: { arcaeaResources: arcaeaSemantics.resources.length, phigrosResources: phigrosSemantics.resources.length, rizlineResources: rizlineSemantics.resources.length, infalsusResources: infalsusSemantics.resources.length },
    diagnostics: { arcaea: diagnostics.arcaea, phigros: diagnostics.phigros },
    localSensitivePaths: false,
  }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await validateBrowseFiles();
