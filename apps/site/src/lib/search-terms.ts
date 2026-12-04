import type { PublicResource } from "./types";
import { hasPublicTitleExtractionMarkers } from "./public-display";

const INTERNAL_METADATA_KEYS = new Set([
  "songId", "songKey", "musicId", "packId", "relatedSongId", "fileName", "bpmSource", "wikiBpm", "metadataStatus",
  "displayMetadataSource", "specialArtId", "layoutId", "rizcardId", "isRuntimeComposite", "hasOfficialStaticRender",
  "componentRelations", "storyRelationKind", "storySceneId", "storyEvidenceConfidence", "storyData",
  "chartDataVersion", "chartDataUpdatedAt", "mediaKind", "mediaOrder", "spoiler",
]);

/** Browse search terms can repeat fields that the public search does not use. */
export function publicBrowseSearchTerms(terms: string[], metadata: PublicResource["metadata"]): string[] {
  const internalValues = new Set(Object.entries(metadata)
    .filter(([key]) => INTERNAL_METADATA_KEYS.has(key))
    .map(([, value]) => String(value)));
  return terms.filter((term) => !internalValues.has(term) && !hasPublicTitleExtractionMarkers(term)
    && !/^(?:assets[\\/]|Steam build \d+$)/iu.test(term));
}

export function resourceSearchTerms(resource: PublicResource): string[] {
  const terms: string[] = [];
  const add = (value: string | undefined): void => {
    if (value !== undefined && value.trim().length > 0) terms.push(value);
  };
  add(resource.displayTitle);
  add(resource.artist);
  for (const [key, value] of Object.entries(resource.metadata)) {
    if (INTERNAL_METADATA_KEYS.has(key) || (key === "gameVersion" && /^Steam build \d+$/iu.test(String(value)))) continue;
    add(String(value));
  }
  for (const variant of resource.variants) add(variant.label);
  for (const chart of [...(resource.charts ?? []), ...(resource.specialCharts ?? [])]) {
    add(chart.difficulty);
    add(chart.level);
    if (chart.notes !== undefined) add(String(chart.notes));
    add(chart.constant);
    add(chart.title);
    add(chart.artist);
    add(chart.noter);
  }
  return terms;
}
