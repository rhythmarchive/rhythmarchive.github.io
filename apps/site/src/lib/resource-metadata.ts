import { GAME_CONFIG } from "./game-config";
import type { PublicAsset, PublicResource } from "./types";

// Only distinguish collisions. Use information already shown by the site;
// never put an internal key, asset filename or uncertain attribution in SEO.
export function resourcePageNames(resources: readonly PublicResource[]): Map<string, string> {
  const groups = new Map<string, PublicResource[]>();
  const names = new Map<string, string>();
  for (const resource of resources) {
    const key = JSON.stringify([resource.game, resource.categoryLabel, resource.displayTitle]);
    const group = groups.get(key) ?? [];
    group.push(resource);
    groups.set(key, group);
    names.set(resource.resourceId, resource.displayTitle);
  }
  for (const group of groups.values()) {
    if (group.length === 1) continue;
    const byLabel = new Map<string, PublicResource[]>();
    for (const resource of group) {
      const variant = resource.variants.find((item) => item.preferred) ?? resource.variants[0];
      const labels = [
        resource.subtitle,
        resource.badges?.[0],
        variant?.label !== "默认" ? variant?.label : undefined,
      ].filter((label): label is string => Boolean(label) && label !== resource.displayTitle && label !== resource.categoryLabel);
      const label = [...new Set(labels)].slice(0, 2).join(" · ");
      const items = byLabel.get(label) ?? [];
      items.push(resource);
      byLabel.set(label, items);
    }
    for (const [label, items] of byLabel) {
      // IDs give a deterministic order independent of gallery sorting.
      items.sort((a, b) => a.resourceId.localeCompare(b.resourceId, "en"));
      items.forEach((item, index) => {
        const ordinal = items.length > 1 ? "图 " + (index + 1) : "";
        const suffix = [label, ordinal].filter(Boolean).join(" · ");
        names.set(item.resourceId, item.displayTitle + (suffix ? "（" + suffix + "）" : ""));
      });
    }
  }
  return names;
}

export function resourceStructuredData(
  resource: PublicResource, name: string, preview: PublicAsset | null | undefined, absolute: (route: string) => string,
): string {
  const game = GAME_CONFIG[resource.game];
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "游戏库", item: absolute("/games/") },
      { "@type": "ListItem", position: 2, name: game.displayName + " " + resource.categoryLabel, item: absolute("/" + resource.game + "/" + resource.category + "/") },
      { "@type": "ListItem", position: 3, name },
    ],
  };
  // A jacket's musician isn't its illustrator. Report only explicit visible
  // artwork credits; don't invent a copyright owner or license.
  const credit = ["illustrator", "jacketIllustrator"]
    .map((key) => game.metadataLabels[key] && resource.metadata[key])
    .find((value) => typeof value === "string" && value.trim());
  const image = preview && resource.resourceType !== "video" ? {
    "@context": "https://schema.org", "@type": "ImageObject",
    name, contentUrl: preview.url, width: preview.width, height: preview.height,
    ...(credit ? { creditText: credit } : {}),
  } : undefined;
  return JSON.stringify(image ? [breadcrumbs, image] : [breadcrumbs]).replace(/</gu, "\\u003c");
}
