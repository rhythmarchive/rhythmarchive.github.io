import type { Resource } from "@rhythm-archive/domain/schema.js";

export type GameId = Resource["game"];
export type ResourceTypeId = Resource["resourceType"];

export type GameConfig = {
  slug: GameId;
  displayName: string;
  searchAliases?: string[];
  categoryOrder: ResourceTypeId[];
  featuredCategories: ResourceTypeId[];
  filters: {
    difficulty: boolean;
    upscale: boolean;
  };
  metadataLabels: Record<string, string>;
};

export const CATEGORY_LABELS: Record<ResourceTypeId, string> = {
  jacket: "曲绘",
  "special-art": "特殊插画",
  "track-series": "精选集",
  "rizcard-layout": "Rizcard",
  "rizcard": "Rizcard",
  "character-portrait": "角色立绘",
  "character-avatar": "头像",
  "story-cg": "剧情 CG",
  video: "视频演出",
  "story-texture": "剧情贴图",
  "pack-cover": "曲包封面",
  background: "游玩背景",
  "linkplay-preview": "LinkPlay",
  sticker: "LinkPlay 贴纸",
  "world-mode": "世界模式",
  startup: "启动页面",
  "phigros-april-fools": "April Fools",
  other: "其他",
};

export const GAME_CONFIG: Record<GameId, GameConfig> = {
  vividstasis: {
    slug: "vividstasis", displayName: "vivid/stasis", searchAliases: ["vividstasis"],
    categoryOrder: ["jacket"], featuredCategories: ["jacket"],
    filters: { difficulty: true, upscale: false },
    metadataLabels: { artist: "曲师", jacketIllustrator: "曲绘画师", bpm: "BPM" },
  },
  berrymelody: {
    slug: "berrymelody", displayName: "Berry Melody",
    categoryOrder: ["jacket"], featuredCategories: ["jacket"],
    filters: { difficulty: true, upscale: false },
    metadataLabels: { artist: "曲师", jacketIllustrator: "曲绘画师", pack: "曲包", bpm: "BPM" },
  },
  milthm: {
    slug: "milthm", displayName: "Milthm",
    categoryOrder: ["jacket"], featuredCategories: ["jacket"],
    filters: { difficulty: true, upscale: false },
    metadataLabels: { artist: "曲师", jacketIllustrator: "曲绘画师", pack: "曲包", bpm: "BPM" },
  },
  dynamix: {
    slug: "dynamix", displayName: "Dynamix", searchAliases: ["炫光动感"],
    categoryOrder: ["jacket", "character-portrait"], featuredCategories: ["jacket", "character-portrait"],
    filters: { difficulty: true, upscale: false },
    metadataLabels: { artist: "曲师", pack: "曲包", bpm: "BPM", genre: "曲风", contentKind: "类型", skills: "技能类别", imageCount: "图片数量" },
  },
  arcaea: {
    slug: "arcaea",
    displayName: "Arcaea",
    searchAliases: ["韵律源点"],
    categoryOrder: [
      "jacket",
      "pack-cover",
      "character-portrait",
      "character-avatar",
      "story-cg",
      "background",
      "linkplay-preview",
      "sticker",
      "world-mode",
      "other",
    ],
    featuredCategories: ["jacket", "character-portrait", "story-cg", "background", "pack-cover"],
    filters: { difficulty: true, upscale: true },
    metadataLabels: {
      artist: "曲师",
      pack: "曲包",
      packName: "曲包",
      side: "曲目阵营",
      version: "加入版本",
      releaseDate: "加入日期",
      bpm: "BPM",
      jacketIllustrator: "曲绘画师",
      length: "时长",
      characterName: "中文名",
      characterJapaneseName: "日文名",
      characterEnglishName: "英文名",
      characterKoreanName: "韩文名",
      characterVariant: "角色变体",
      characterVersionFrom: "角色加入版本",
      difficulty: "难度",
      difficultyTitle: "特殊难度名称",
      difficultyArtist: "特殊难度曲师",
      storyPathTitle: "剧情章节",
      specialYear: "愚人节年份",
      storyType: "剧情类型",
      storyChapter: "章节",
      storyNode: "剧情节点",
      relatedSongTitle: "关联歌曲",
    },
  },
  phigros: {
    slug: "phigros",
    displayName: "Phigros",
    categoryOrder: ["jacket", "story-cg", "video", "character-avatar", "pack-cover", "phigros-april-fools", "other"],
    featuredCategories: ["jacket", "story-cg", "pack-cover", "character-avatar", "phigros-april-fools"],
    filters: { difficulty: true, upscale: false },
    metadataLabels: {
      artist: "曲师",
      composer: "曲师",
      illustrator: "画师",
      charter: "谱师",
      pack: "曲包",
      packName: "曲包",
      songName: "游戏内曲名",
      characterName: "中文名",
      characterJapaneseName: "日文名",
      characterEnglishName: "英文名",
      characterKoreanName: "韩文名",
      characterVariant: "角色变体",
      storyChapter: "剧情章节",
      specialYear: "资源年份",
    },
  },
  rizline: {
    slug: "rizline",
    displayName: "Rizline",
    categoryOrder: ["jacket", "special-art", "track-series", "rizcard", "character-avatar"],
    featuredCategories: ["jacket", "special-art", "track-series", "rizcard", "character-avatar"],
    filters: { difficulty: false, upscale: false },
    metadataLabels: {
      artist: "曲师",
      musicArtist: "曲师",
      illustrator: "画师",
      trackSeries: "精选集",
      seriesName: "系列名称",
      disc: "Disc",
      character: "角色",
      characterName: "角色",
      layout: "版式",
      relatedSong: "关联歌曲",
      relatedSongs: "关联歌曲",
      collaborationPartner: "合作方",
      event: "活动",
      collaboration: "合作",
      description: "说明",
    },
  },
  infalsus: {
    slug: "infalsus",
    displayName: "In Falsus",
    categoryOrder: ["jacket"],
    featuredCategories: ["jacket"],
    filters: { difficulty: true, upscale: false },
    metadataLabels: {
      artist: "曲师",
      jacketIllustrator: "曲绘画师",
      gameVersion: "加入版本",
    },
  },
  rotaeno: {
    slug: "rotaeno",
    displayName: "Rotaeno",
    searchAliases: ["旋转音律"],
    categoryOrder: ["jacket", "pack-cover", "character-portrait", "story-cg", "startup"],
    featuredCategories: ["jacket", "pack-cover", "character-portrait", "story-cg", "startup"],
    filters: { difficulty: true, upscale: false },
    metadataLabels: {
      artist: "曲师",
      illustrator: "画师",
      jacketIllustrator: "曲绘画师",
      pack: "曲包",
      packName: "曲包",
      length: "时长",
      bpm: "BPM",
      updateVersion: "更新版本",
      updateDate: "更新时间",
      event: "活动",
      collaboration: "合作",
      characterName: "驾驶员",
      characterVariant: "形态",
    },
  },
  "paradigm-reboot": {
    slug: "paradigm-reboot",
    displayName: "范式：起源",
    searchAliases: ["Paradigm Reboot", "范式起源"],
    categoryOrder: ["jacket", "pack-cover", "character-avatar", "background"],
    featuredCategories: ["jacket", "pack-cover", "character-avatar", "background"],
    filters: { difficulty: true, upscale: true },
    metadataLabels: {
      artist: "曲师",
      illustrator: "曲绘师",
      genre: "曲风",
      pack: "曲包",
      length: "时长",
      bpm: "BPM",
      updateVersion: "加入版本",
      updateDate: "加入日期",
    },
  },
  orzmic: {
    slug: "orzmic",
    displayName: "Orzmic",
    categoryOrder: ["jacket"],
    featuredCategories: ["jacket"],
    filters: { difficulty: true, upscale: false },
    metadataLabels: {
      artist: "曲师",
      coverPainter: "曲绘画师",
      bpmRange: "BPM",
    },
  },
};

export function categoryLabel(resourceType: ResourceTypeId): string {
  return CATEGORY_LABELS[resourceType] ?? "其他";
}

export function gameCategoryLabel(game: GameId, resourceType: ResourceTypeId): string {
  if (game === "dynamix" && resourceType === "character-portrait") return "角色";
  if (game === "rotaeno" && resourceType === "character-portrait") return "驾驶员立绘";
  if (game === "rizline" && resourceType === "character-avatar") return "角色头像";
  if (game === "paradigm-reboot" && resourceType === "character-avatar") return "角色头像";
  return categoryLabel(resourceType);
}

export function categoryOrderIndex(game: GameId, resourceType: ResourceTypeId): number {
  const index = GAME_CONFIG[game].categoryOrder.indexOf(resourceType);
  return index === -1 ? GAME_CONFIG[game].categoryOrder.length : index;
}

export function primaryCategorySlug(game: GameId): ResourceTypeId {
  return GAME_CONFIG[game].categoryOrder[0] ?? "jacket";
}

export function isMilthmStoryDifficulty(value: string): boolean {
  return value === "Drizzle_Story" || value === "Sprinkle_Story" || value === "Cloudburst_Story";
}

export function displayDifficultyLabel(value: string, game?: GameId): string {
  if (value === "INSCRIBED" && (game === undefined || game === "arcaea")) return "Inscribed";
  if (value === "IV_Alpha" && (game === undefined || game === "rotaeno")) return "Ⅳ-α";
  return value;
}

export function displayFilterDifficultyLabel(value: string, game?: GameId): string {
  if (value === "INSCRIBED" && (game === undefined || game === "arcaea")) return "INS";
  return displayDifficultyLabel(value, game);
}

export function displayVariantLabel(variant: { variantKey: string; label?: string | undefined; difficulty?: string | undefined; semanticStatus: string }): string {
  if (variant.label) return variant.label;
  if (variant.difficulty) return displayDifficultyLabel(variant.difficulty);
  if (variant.semanticStatus === "unresolved" || variant.variantKey.includes("256")) return "其他版本";
  const labels: Record<string, string> = {
    EZ: "EZ",
    HD: "HD",
    IN: "IN",
    AT: "AT",
    default: "默认",
    normal: "Normal",
    hires: "HiRes",
    poster: "Poster",
    banner: "Banner",
    cn: "中文版",
    "artwork-2": "变体 2",
    chaotic: "CHAOTIC 封面",
    override: "Override 封面",
  };
  const label = labels[variant.variantKey];
  if (label) return label;
  return "其他版本";
}
