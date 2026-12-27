import { deepStrictEqual } from "node:assert";
import { publicCredits } from "../src/lib/credits.js";
import { compactSearchEntry, searchCardShard, searchIndexV1 } from "../src/lib/search-projection.js";
import type { PublicSearchCard, PublicSearchEntry } from "../src/lib/types.js";
import fs from "node:fs";
import path from "node:path";
import { findWorkspaceRoot, getSiteData, loadFormalCatalog } from "../src/lib/site-data.js";
import { projectCatalog } from "../src/lib/catalog-projection.js";
import { isBrowseGame } from "../src/lib/browse-gallery.js";
import { REMOTE_GAME_ICONS } from "../src/lib/game-icon-source.js";
import { ROS_BASE_URL } from "../src/lib/site-config.js";

const root = findWorkspaceRoot();
const dist = path.join(root, "apps", "site", "dist");
if (!fs.existsSync(dist)) throw new Error("apps/site/dist does not exist; run npm run site:build first.");

const catalog = loadFormalCatalog();
const projection = projectCatalog(catalog, ROS_BASE_URL);
const files = listFiles(dist);
const htmlFiles = files.filter((file) => file.toLowerCase().endsWith(".html"));
const required = [
  "index.html",
  "404.html",
  "games/index.html",
  "search/index.html",
  "credits/index.html",
  "data/credits.json",
  "ranking/index.html",
  "updates/index.html",
  "feedback/index.html",
  "robots.txt",
  "sitemap.xml",
  "data/search-index.json",
  "data/search-cards.json",
  "data/search-index-v3.json",
  "data/search-suggestions-v1.json",
  "data/search-index-v2.json",
  "data/search-cards-v2.json",
  "data/ranking/00.json",
  // Every published game: its entry, icon, and each category page with its gallery and batch data.
  ...projection.games.flatMap((game) => [
    `${game.slug}/index.html`,
    ...(REMOTE_GAME_ICONS[game.slug] ? [] : ["webp", "png"].map((type) => `game-icons/${game.slug}.${type}`)),
    ...game.categories.flatMap(({ slug }) => [`${game.slug}/${slug}/index.html`, `data/galleries/${game.slug}/${slug}.json`, `data/batch/${game.slug}/${slug}.json`]),
  ]),
];
const missing = required.filter((file) => !files.includes(file));
if (missing.length > 0) throw new Error("Missing required dist files: " + missing.join(", "));

for (const { slug, categories } of projection.games) {
  if (!categories.some((category) => category.slug === "jacket")) continue;
  const source = `/data/${isBrowseGame(slug) ? "browse" : "galleries"}/${slug}/jacket.json`;
  if (!fs.readFileSync(path.join(dist, slug, "jacket", "index.html"), "utf8").includes(source)) throw new Error(`${slug}: the jacket page does not read ${source}`);
}

const updateHistory = getSiteData().updates;
const updateDetailFiles = htmlFiles.filter((file) => /^updates\/[^/]+\/index\.html$/u.test(file));
if (updateDetailFiles.length !== updateHistory.length) throw new Error("Expected " + updateHistory.length + " update detail pages, found " + updateDetailFiles.length + ".");

const detailFiles = htmlFiles.filter((file) => /^r\/[^/]+\/index\.html$/u.test(file));
if (detailFiles.length !== projection.resources.length) throw new Error("Expected " + projection.resources.length + " detail pages, found " + detailFiles.length + ".");
for (const resource of projection.resources) {
  const expected = "r/" + resource.resourceId + "/index.html";
  if (!files.includes(expected)) throw new Error("Missing detail route: " + expected);
}

const previewUrls = new Set<string>();
const gameIconUrls = new Set(Object.values(REMOTE_GAME_ICONS));
const publicPreviewResources = [...projection.resources, ...Object.values(projection.storyUi.arcaea)];
for (const resource of publicPreviewResources) {
  for (const variant of resource.variants) {
    for (const preview of Object.values(variant.preview)) if (preview) previewUrls.add(preview.url);
  }
}
const gallerySourceUrls = new Set<string>(
  projection.resources
    .filter((resource) => ["arcaea", "paradigm-reboot"].includes(resource.game) && resource.resourceType === "jacket")
    .flatMap((resource) => [
      resource.original?.url,
      resource.upscaled?.url,
      ...resource.variants.flatMap((variant) => [variant.original?.url, variant.upscaled?.url]),
    ].filter((url): url is string => Boolean(url))),
);
const forbidden = [/(?:[A-Za-z]:\\\\|[A-Za-z]:\\(?![nrtbfv0u"]))/iu, /ROS_ACCESS_KEY/iu, /ROS_SECRET_KEY/iu, /\.runtime/iu, /ReviewLog/iu, /migration report/iu, /sourceRelativePath/iu, /sourceSha256/iu, /objectId/iu, /objectKey/iu, /catalogSchemaVersion/iu, /accessKey/iu, /secretKey/iu, /(?:^|[\\/])workspace(?:[\\/]|$)/iu];
const forbiddenHits: string[] = [];
for (const file of files) {
  if (!/\.(?:html|json|js|css|xml|txt|svg|webmanifest)$/iu.test(file)) continue;
  const text = fs.readFileSync(path.join(dist, file), "utf8");
  for (const pattern of forbidden) if (pattern.test(text)) forbiddenHits.push(file + ": " + pattern);
}
if (forbiddenHits.length > 0) throw new Error("Forbidden internal data found in dist:\n" + forbiddenHits.slice(0, 12).join("\n"));

const ordinaryImageErrors: string[] = [];
const resourceTitles = new Set<string>();
const updateTitles = new Set<string>();
const metadataFiles = new Set([...detailFiles, ...updateDetailFiles]);
for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(dist, file), "utf8");
  if (metadataFiles.has(file)) {
    const titles = file.startsWith("r/") ? resourceTitles : updateTitles;
    const title = html.match(/<title[^>]*>([^<]+)<\/title>/iu)?.[1];
    if (!title || titles.has(title)) throw new Error(file + ": missing or duplicate page title: " + title);
    titles.add(title);
    if (/og:image" content="[^"]+\.svg"/iu.test(html)) throw new Error(file + ": invalid share preview");
    if (file.startsWith("r/")) {
      const json = html.match(/<script[^>]+type="application\/ld\+json"[^>]*>([^<]+)<\/script>/iu)?.[1];
      if (!json || JSON.parse(json)[0]?.["@type"] !== "BreadcrumbList") throw new Error(file + ": missing breadcrumbs");
    }
  }
  for (const tag of html.match(/<img\b[^>]*>/giu) ?? []) {
    const isGameIcon = /\bclass="[^"]*\bgame-icon-image\b/u.test(tag);
    for (const source of [...tag.matchAll(/(?:\s)(?:src|srcset)="([^"]+)"/giu)].map((match) => match[1] ?? "")) {
      const candidates = source.split(",").map((part) => part.trim().split(/\s+/u)[0]).filter((candidate): candidate is string => Boolean(candidate));
      for (const candidate of candidates) {
        if (/^https?:\/\//iu.test(candidate) && !previewUrls.has(candidate) && !gallerySourceUrls.has(candidate)
            && !(isGameIcon && gameIconUrls.has(candidate))) ordinaryImageErrors.push(file + ": " + candidate);
      }
    }
  }
}
if (ordinaryImageErrors.length > 0) throw new Error("An <img> points outside the approved public image set:\n" + ordinaryImageErrors.slice(0, 12).join("\n"));

const homeHtml = fs.readFileSync(path.join(dist, "index.html"), "utf8");
if (/<(?:script|link)\b[^>]+(?:src|href)="[^"]*search-index(?:-v[0-9]+)?\.json/iu.test(homeHtml)) throw new Error("Home HTML eagerly references search-index.json.");

const searchIndex = JSON.parse(fs.readFileSync(path.join(dist, "data", "search-index-v2.json"), "utf8")) as unknown;
if (!Array.isArray(searchIndex) || searchIndex.length !== projection.searchIndex.length) throw new Error("Search index is missing or has the wrong entry count.");
const legacyIndex = JSON.parse(fs.readFileSync(path.join(dist, "data/search-index.json"), "utf8")) as unknown;
const legacyCards = JSON.parse(fs.readFileSync(path.join(dist, "data/search-cards.json"), "utf8")) as Array<{ route?: string; displayTitle?: string }>;
deepStrictEqual(legacyIndex, searchIndexV1(searchIndex as PublicSearchEntry[]), "Legacy search index contains unsupported games or lost entries.");
if (legacyCards.length !== projection.resources.length || legacyCards.some(card => !card.route || !card.displayTitle)) throw new Error("Legacy search cards lost required fields.");
const compactCards = JSON.parse(fs.readFileSync(path.join(dist, "data/search-cards-v2.json"), "utf8")) as PublicSearchCard[];
const indexedIds = new Set((searchIndex as Array<{ resourceId: string }>).map(entry => entry.resourceId));
if (compactCards.length !== projection.resources.length || compactCards.some(card => !indexedIds.has(card.resourceId))) throw new Error("Compact search cards cannot be resolved through the current index.");

// Check every shard, including categories not covered by the representative pages.
const available = new Map(compactCards.map((card) => [card.resourceId, card]));
const resourcesById = new Map(projection.resources.map(resource => [resource.resourceId, resource]));
const expectedShards = new Map<string, PublicSearchCard[]>();
const expectedIndex = (searchIndex as PublicSearchEntry[]).map((entry) => {
  const card = available.get(entry.resourceId);
  if (!card) throw new Error("Missing search card: " + entry.resourceId);
  const key = searchCardShard(entry);
  const shard = expectedShards.get(key) ?? [];
  shard.push(card);
  expectedShards.set(key, shard);
  const resource = resourcesById.get(entry.resourceId)!;
  return compactSearchEntry(entry, card, resource.original, resource.variants);
});
const readData = (file: string): unknown => JSON.parse(fs.readFileSync(path.join(dist, "data", file), "utf8"));
// Song credits come from the Browse-enriched projection. Cross-check the
// identity of every row against the published catalog and search index too.
const credits = readData("credits.json");
const expectedCredits = publicCredits(getSiteData());
if (!Array.isArray(credits) || credits.length !== expectedCredits.length) throw new Error("Unexpected public credit count");
const catalogIds = new Set(projection.resources.map(item => item.resourceId));
for (const [index, entry] of expectedCredits.entries()) {
  if (!catalogIds.has(entry.resourceId) || !indexedIds.has(entry.resourceId)) throw new Error("Unknown credit identity: " + entry.resourceId);
  deepStrictEqual(credits[index], entry, "Incorrect published credit for " + entry.resourceId);
}
deepStrictEqual(readData("search-index-v3.json"), expectedIndex, "Search index lost display or ranking data");
for (const [key, cards] of expectedShards) deepStrictEqual(readData("search-cards-v3/" + key), cards, key);

const rankingDir = path.join(dist, "data", "ranking");
const rankingCards = fs.readdirSync(rankingDir).flatMap((file) => JSON.parse(fs.readFileSync(path.join(rankingDir, file), "utf8")) as unknown[]);
if (rankingCards.length !== projection.resources.length) throw new Error("Ranking card shards are missing or have the wrong entry count.");
const sizeBytes = files.reduce((sum, file) => sum + fs.statSync(path.join(dist, file)).size, 0);
const html = htmlFiles.map((file) => fs.readFileSync(path.join(dist, file), "utf8")).join("\n");
console.log(JSON.stringify({ status: "PASS", htmlPageCount: htmlFiles.length, resourceDetailCount: detailFiles.length, distFileCount: files.length, distSizeBytes: sizeBytes, searchEntries: searchIndex.length, ordinaryImageCount: html.match(/<img\b/giu)?.length ?? 0 }, null, 2));

function listFiles(directory: string, prefix = ""): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relative = prefix ? prefix + "/" + entry.name : entry.name;
    return entry.isDirectory() ? listFiles(path.join(directory, entry.name), relative) : [relative];
  });
}
