import type { GameId, ResourceTypeId } from "./game-config";

export type PublicAsset = {
  url: string;
  width: number;
  height: number;
  mime: string;
};

export type PublicPreview = {
  small: PublicAsset | null;
  medium: PublicAsset | null;
  large: PublicAsset | null;
};

export type PublicChart = {
  difficulty: string;
  level?: string;
  notes?: number;
  combo?: number;
  constant?: string;
  title?: string;
  artist?: string;
  noter?: string;
  source?: "apk" | "wiki" | "merged";
  sourceUrl?: string;
  available?: boolean;
  status?: "available" | "legacy" | "error" | "unavailable";
};

export type PublicDownload = {
  fallbackUrl?: string;
  url: string;
  downloadFilename: string;
  mime: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  media?: { durationSeconds: number; fps: number; hasAudio: boolean; videoCodec?: string | undefined; audioCodec?: string | undefined };
};

export type PublicSearchImage = {
  url: string;
  width?: number;
  height?: number;
};

export type PublicSearchCard = {
  batchNote?: string;
  resourceId: string;
  route?: string;
  game: GameId;
  resourceType: ResourceTypeId;
  displayTitle?: string;
  categoryLabel: string;
  artist?: string;
  image: PublicSearchImage | null;
  fallback: PublicSearchImage | null;
  upscaled?: boolean;
  variantLabels?: string[];
};

export type PublicRankingCard = {
  resourceId: string;
  route: string;
  game: GameId;
  resourceType: ResourceTypeId;
  displayTitle: string;
  categoryLabel: string;
  artist?: string;
  image: PublicSearchImage | null;
  fallback: PublicSearchImage | null;
};

export type PublicVariant = {
  variantId: string;
  label: string;
  difficulty?: string;
  preview: PublicPreview;
  variantKey?: string;
  preferred?: boolean;
  sortOrder?: number;
  original?: PublicDownload;
  originals?: PublicDownload[];
  upscaled?: PublicDownload;
};

export type PublicResource = {
  resourceId: string;
  route: string;
  game: GameId;
  resourceType: ResourceTypeId;
  category: string;
  categoryLabel: string;
  displayTitle: string;
  subtitle?: string;
  badges?: string[];
  searchTerms?: string[];
  sortOrder?: number;
  facets?: Record<string, string[]>;
  artist?: string;
  metadata: Record<string, string | number | boolean>;
  charts?: PublicChart[];
  specialCharts?: PublicChart[];
  chartDataStatus?: "available" | "unavailable";
  variants: PublicVariant[];
  preview: PublicPreview;
  original?: PublicDownload;
  upscaled?: PublicDownload;
  downloadFilename?: string;
  mime?: string;
  sizeBytes?: number;
  composition?: { background: PublicDownload; overlayVariantIds: string[] };
};

export type PublicStoryUi = Record<string, PublicResource>;

export type PublicCategory = {
  slug: string;
  label: string;
  count: number;
};

export type PublicGameIndex = {
  slug: GameId;
  displayName: string;
  count: number;
  contentVersion?: string;
  lastUpdatedAt?: string;
  categories: PublicCategory[];
  featuredCategories: PublicCategory[];
};

export type PublicSearchEntry = {
  // v3 can size the entire result grid before fetching any preview URLs.
  width?: number;
  height?: number;
  upscaled?: boolean;
  resourceId: string;
  route: string;
  title: string;
  game: GameId;
  category: string;
  categoryLabel: string;
  artist?: string;
  titleAliases?: string[];
  artistAliases?: string[];
  song?: { key: string; title: string; artist?: string };
  keywords: string[];
};

export type PublicSearchSuggestions = {
  schemaVersion: 1;
  generatedAt: string;
  songs: Array<{ title: string; game: GameId; artist?: string; aliases: string[] }>;
  artists: Array<{ name: string; games: GameId[]; aliases: string[] }>;
};


export type PublicUpdateChange = "added" | "supplemented" | "replaced";

export type PublicUpdateItem = {
  resourceId: string;
  route: string;
  game: GameId;
  resourceType: ResourceTypeId;
  category: string;
  categoryLabel: string;
  displayTitle: string;
  image: PublicSearchImage | null;
  fallback: PublicSearchImage | null;
};

export type PublicUpdateSummary = {
  count: number;
};

export type PublicUpdateCategory = {
  slug: string;
  label: string;
  count: number;
};

export type PublicUpdate = {
  id: string;
  game: GameId;
  displayName: string;
  publishedAt: string;
  contentVersion?: string;
  totalItemCount: number;
  availableItemCount: number;
  summary: PublicUpdateSummary;
  categories: PublicUpdateCategory[];
  items: PublicUpdateItem[];
};
export type PublicSiteData = {
  generatedAt: string;
  resources: PublicResource[];
  games: PublicGameIndex[];
  searchIndex: PublicSearchEntry[];
  galleries: Record<string, PublicResource[]>;
  updates: PublicUpdate[];
  storyUi: {
    arcaea: PublicStoryUi;
  };
};
