import { getSiteData, loadFormalCatalog } from "../lib/site-data";

import { urls } from "../lib/site-urls";

export function GET(): Response {
  const data = getSiteData();

  const modified = new Map(loadFormalCatalog().resources.map(({ id, lifecycle }) => [id, lifecycle.updatedAt]));
  const entries: Array<{ path: string; lastmod?: string | undefined; image?: string | undefined }> = [
    ...["/", "/games/", "/search/", "/ranking/", "/updates/", "/feedback/"].map((path) => ({ path })),
    ...data.games.flatMap((game) => game.categories.map((category) => ({ path: "/" + game.slug + "/" + category.slug + "/" }))),
    ...data.resources.map((resource) => ({
      path: resource.route, lastmod: modified.get(resource.resourceId),
      image: (resource.preview.large ?? resource.preview.medium ?? resource.preview.small)?.url,
    })),
    ...data.updates.map((update) => ({ path: "/updates/" + update.id + "/", lastmod: update.publishedAt })),
  ];
  const body = entries.map(({ path, lastmod, image }) =>
    "<url><loc>" + escapeXml(urls.absoluteUrl(path)) + "</loc>"
    + (lastmod && Number.isFinite(Date.parse(lastmod)) ? "<lastmod>" + new Date(lastmod).toISOString() + "</lastmod>" : "")
    + (image ? "<image:image><image:loc>" + escapeXml(image) + "</image:loc></image:image>" : "")
    + "</url>").join("");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${body}</urlset>`, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}

function escapeXml(value: string): string {
  return value.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;").replace(/"/gu, "&quot;").replace(/'/gu, "&apos;");
}
