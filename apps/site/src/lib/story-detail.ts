import type { ArcaeaStoryAtlasType } from "../../../../packages/domain/src/browse.js";

type StoryTextEntry = ArcaeaStoryAtlasType["text"]["entries"][number];

// Node keys include "12-?". Encode the entire key as a portable, unambiguous
// filename rather than letting punctuation become a URL query/path separator.
export function storyDetailFile(nodeKey: string): string {
  const hex = Array.from(new TextEncoder().encode(nodeKey), byte => byte.toString(16).padStart(2, "0")).join("");
  return `entry-${hex}.json`;
}

export function storyDetail(atlas: ArcaeaStoryAtlasType, entry: StoryTextEntry) {
  const cover = atlas.relationEvidence.find((relation) => relation.assetPath === entry.storyCgPaths[0]
    && relation.evidence.some((item) => item.kind === "entry-storyCgPath" && item.recordKey === entry.rawEntryKey));
  return { entry, openingPath: cover?.assetPath };
}
