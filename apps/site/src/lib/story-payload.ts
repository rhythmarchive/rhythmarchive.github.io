import type { PublicDownload } from "./types";

export type StoryCompositionVariant = {
  id: string;
  label: string;
  alt: string;
  original: PublicDownload;
  preview: string;
  overlay: boolean;
};

export type CompactResource = {
  resourceId: string;
  route: string;
  title: string;
  subtitle?: string | undefined;
  thumb?: string | undefined;
  preview?: string | undefined;
  previewWidth?: number | undefined;
  previewHeight?: number | undefined;
  role?: string | undefined;
  canonicalResourceId?: string | undefined;
  download?: string | undefined;
  downloadBackup?: string | undefined;
  downloadBytes?: number;
  downloadFilename?: string | undefined;
  assetPaths: string[];
};
export type CompactEntry = {
  id: string;
  pathId: number;
  key: string;
  textKey?: string | undefined;
  pathTitle: string;
  sectionLabel: string;
  sectionAct: number;
  subworldId?: string | undefined;
  endingLabel?: string | undefined;
  visualLabel: string;
  characterIds: number[];
  characterLabels: string[];
  relatedSongs: string[];
  unlockLabel?: string | undefined;
  staffRoll: boolean;
  storyType?: string | undefined;
  storyData?: string | undefined;
  sceneIds: string[];
  resourceIds: string[];
};
export type CompactScene = {
  sceneId: string;
  textKey?: string | undefined;
  pathId?: number | undefined;
  pathTitle: string;
  sectionLabel: string;
  sectionAct: number;
  kind: string;
  displayTitle: string;
  isUnassignedCg?: boolean | undefined;
  resourceIds: string[];
};
export type ClientPayload = {
  entries: CompactEntry[];
  scenes: CompactScene[];
  resources: Record<string, CompactResource>;
  subworlds: Array<{ id: string; title: string; sectionAct: number; nodeKeys: string[]; continuationKeys: string[] }>;
};
