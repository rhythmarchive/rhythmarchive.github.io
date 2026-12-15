import type { ArcaeaStoryAtlasType } from "../../../../packages/domain/src/browse.js";

type SourceEntry = ArcaeaStoryAtlasType["text"]["entries"][number];

// Node keys include "12-?". Encode the entire key as a portable, unambiguous
// filename rather than letting punctuation become a URL query/path separator.
export function storyDetailFile(nodeKey: string): string {
  const hex = Array.from(new TextEncoder().encode(nodeKey), byte => byte.toString(16).padStart(2, "0")).join("");
  return `entry-${hex}.json`;
}

export function storyDetail(atlas: ArcaeaStoryAtlasType, entry: SourceEntry) {
  const cover = atlas.relationEvidence.find((relation) => relation.assetPath === entry.storyCgPaths[0]
    && relation.evidence.some((item) => item.kind === "entry-storyCgPath" && item.recordKey === entry.rawEntryKey));
  const texts = Object.fromEntries(Object.entries(entry.texts).map(([locale, { blocks }]) => [locale, { blocks }]));
  return { entry: { nodeKey: entry.nodeKey, texts }, openingPath: cover?.assetPath };
}

export type StoryDetail = ReturnType<typeof storyDetail>;
export type StoryTextEntry = StoryDetail["entry"];
export type StoryLocale = StoryTextEntry["texts"][string];
