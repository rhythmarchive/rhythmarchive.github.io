import type { ArcaeaStoryAtlasType } from "../../../../packages/domain/src/browse.js";
import type { ClientPayload } from "./story-payload";

// Accept a cached atlas until old pages expire; new builds publish only names
// and searchable text. Never forward relation checks or authoring metadata.
export type StorySearchData = {
  searchIndex: Array<{ nodeKey: string; terms: string[] }>;
  scenes: Array<{ scriptStem?: string | undefined }>;
  text: { entries: ArcaeaStoryAtlasType["text"]["entries"] };
};

export function projectStorySearch(atlas: StorySearchData): StorySearchData {
  const scripts = new Set(atlas.scenes.map((scene) => scene.scriptStem));
  const terms = new Map(atlas.searchIndex.map(({ nodeKey, terms }) => [nodeKey, terms.filter((term) => !scripts.has(term))]));
  for (const { nodeKey, texts } of atlas.text.entries) {
    const body = Object.values(texts).flatMap(({ blocks }) => blocks.map((block) => block.text ?? "")).join(" ");
    terms.set(nodeKey, [...terms.get(nodeKey) ?? [], body]);
  }
  return {
    searchIndex: Array.from(terms, ([nodeKey, terms]) => ({ nodeKey, terms })),
    // Earlier clients also read these arrays; empty entries make them use the
    // individual node files for the reader, including the correct opening CG.
    scenes: [],
    text: { entries: [] },
  };
}

export function sceneKindLabel(kind: string): string {
  return kind === "path-scene" ? "相关场景" : "剧情场景";
}

const normalize = (text: string) => text.normalize("NFKC").toLocaleLowerCase("en");

export function createStorySearch(data: StorySearchData, payload: ClientPayload) {
  const index = data.text.entries.length ? projectStorySearch(data) : data;
  const byNode = new Map(index.searchIndex.map(({ nodeKey, terms }) => [nodeKey, terms.join(" ")]));
  const entries = payload.entries.map((entry) => {
    const resources = entry.resourceIds.flatMap((id) => {
      const resource = payload.resources[id];
      return resource ? [resource.title, resource.subtitle ?? ""] : [];
    });
    const names = [
      entry.key, entry.pathTitle, entry.sectionLabel, entry.visualLabel, entry.endingLabel ?? "",
      ...entry.characterLabels, ...entry.relatedSongs, entry.unlockLabel ?? "", byNode.get(entry.key) ?? "", ...resources,
    ];
    return { entry, text: normalize(names.join(" ")) };
  });
  const scenes = payload.scenes.map((scene) => ({
    scene, text: normalize([scene.displayTitle, scene.pathTitle, sceneKindLabel(scene.kind)].join(" ")),
  }));
  return (value: string) => {
    const query = normalize(value).trim();
    return {
      matches: entries.filter(({ text }) => text.includes(query)).slice(0, 12).map(({ entry }) => entry),
      sceneMatches: scenes.filter(({ text }) => text.includes(query)).slice(0, 4).map(({ scene }) => scene),
    };
  };
}
