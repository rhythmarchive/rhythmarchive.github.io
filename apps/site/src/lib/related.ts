import type { PublicResource } from "./types";

type MetadataKey =
  | "pack"
  | "packName"
  | "packDisplayName"
  | "storyPathTitle"
  | "storyAct"
  | "storyType"
  | "songId"
  | "relatedSongId"
  | "relatedSongTitle"
  | "characterName"
  | "characterEnglishName"
  | "characterVariant"
  | "side"
  | "version"
  | "bpm";

type MetadataGroup = {
  keys: readonly MetadataKey[];
  weight: number;
};

const METADATA_GROUPS: readonly MetadataGroup[] = [
  { keys: ["pack", "packName", "packDisplayName"], weight: 220 },
  { keys: ["storyPathTitle", "storyAct", "storyType"], weight: 180 },
  { keys: ["songId", "relatedSongId", "relatedSongTitle"], weight: 160 },
  { keys: ["characterName", "characterEnglishName", "characterVariant"], weight: 100 },
  { keys: ["side", "version", "bpm"], weight: 40 },
];

function prepare(resource: PublicResource) {
  const artist = normalizedValue(resource.artist ?? resource.metadata.artist);
  const groups = METADATA_GROUPS.map(group =>
    new Set(group.keys.map(key => normalizedValue(resource.metadata[key])).filter((value): value is string => Boolean(value))));
  return { resource, artist, groups };
}

type Prepared = ReturnType<typeof prepare>;

function score(current: Prepared, candidate: Prepared) {
  if (current.resource.game !== candidate.resource.game || current.resource.resourceId === candidate.resource.resourceId) return Number.NEGATIVE_INFINITY;
  let total = current.artist && current.artist === candidate.artist ? 1_000 : 0;
  if (current.resource.resourceType === candidate.resource.resourceType) total += 50;
  for (let i = 0; i < METADATA_GROUPS.length; i++) {
    let matches = 0;
    const others = candidate.groups[i]!;
    if (others.size) for (const value of current.groups[i]!) if (others.has(value)) matches++;
    if (matches) total += METADATA_GROUPS[i]!.weight + matches * 5;
  }
  return total;
}

export function relatedScore(current: PublicResource, candidate: PublicResource): number {
  return score(prepare(current), prepare(candidate));
}

// One immutable catalog snapshot per build. Stable score sorting preserves
// the precomputed title/id order without redoing locale work for every pair.
export function createRelatedLookup(candidates: readonly PublicResource[]) {
  const games = new Map<string, Prepared[]>();
  for (const resource of candidates) {
    const list = games.get(resource.game) ?? [];
    list.push(prepare(resource));
    games.set(resource.game, list);
  }
  for (const list of games.values()) list.sort(({ resource: a }, { resource: b }) =>
    a.displayTitle.localeCompare(b.displayTitle, "zh-CN") || a.resourceId.localeCompare(b.resourceId));
  return (current: PublicResource, limit = 6): PublicResource[] => {
    const prepared = prepare(current);
    return (games.get(current.game) ?? [])
      .filter(item => item.resource.resourceId !== current.resourceId)
      .map(item => ({ resource: item.resource, score: score(prepared, item) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(item => item.resource);
  };
}

export function rankRelatedResources(current: PublicResource, candidates: PublicResource[], limit = 6): PublicResource[] {
  return createRelatedLookup(candidates)(current, limit);
}

function normalizedValue(value: unknown): string | undefined {
  if (typeof value === "string") {
    const normalized = value.normalize("NFKC").trim().toLocaleLowerCase("zh-CN");
    return normalized || undefined;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return String(value);
  return undefined;
}
