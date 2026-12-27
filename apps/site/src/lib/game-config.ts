import type { Resource } from "@rhythm-archive/domain/schema.js";

export type GameId = Resource["game"];
export type ResourceTypeId = Resource["resourceType"];

export type GameConfig = {
  displayName: string;
  /** Official English title, when it differs from the default display name. */
  englishName?: string;
  /** Shown in place of the icon image while it is missing. */
  iconLetter: string;
  searchAliases?: string[];
  categoryOrder: ResourceTypeId[];
  featuredCategories: ResourceTypeId[];
  /** Chart difficulties in display order, as published on the site. Empty when the game has no charts. */
  difficulties: readonly string[];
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
    displayName: "vivid/stasis", iconLetter: "V", searchAliases: ["vividstasis"],
    categoryOrder: ["jacket"], featuredCategories: ["jacket"],
    difficulties: ["OPENING", "MIDDLE", "FINALE", "ENCORE"],
    metadataLabels: { artist: "曲师", jacketIllustrator: "曲绘画师", bpm: "BPM" },
  },
  berrymelody: {
    displayName: "Berry Melody", iconLetter: "B",
    categoryOrder: ["jacket"], featuredCategories: ["jacket"],
    difficulties: ["REALITY", "ILLUSION", "TWIST", "RUIN", "VOID", "DREAMY", "FOOL"],
    metadataLabels: { artist: "曲师", jacketIllustrator: "曲绘画师", pack: "曲包", bpm: "BPM" },
  },
  milthm: {
    displayName: "Milthm", iconLetter: "M",
    categoryOrder: ["jacket"], featuredCategories: ["jacket"],
    difficulties: ["Drizzle", "Sprinkle", "Cloudburst", "Clear", "Special"],
    metadataLabels: { artist: "曲师", jacketIllustrator: "曲绘画师", pack: "曲包", bpm: "BPM" },
  },
  dynamix: {
    displayName: "Dynamix", iconLetter: "D", searchAliases: ["炫光动感"],
    categoryOrder: ["jacket", "character-portrait"], featuredCategories: ["jacket", "character-portrait"],
    difficulties: ["BASIC", "NORMAL", "HARD", "MEGA", "GIGA", "TERA"],
    metadataLabels: { artist: "曲师", pack: "曲包", bpm: "BPM", genre: "曲风", contentKind: "类型", skills: "技能类别", imageCount: "图片数量" },
  },
  arcaea: {
    displayName: "Arcaea",
    iconLetter: "A",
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
    difficulties: ["PST", "PRS", "FTR", "ETR", "BYD", "INSCRIBED"],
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
    displayName: "Phigros",
    iconLetter: "P",
    categoryOrder: ["jacket", "story-cg", "video", "character-avatar", "pack-cover", "phigros-april-fools", "other"],
    featuredCategories: ["jacket", "story-cg", "pack-cover", "character-avatar", "phigros-april-fools"],
    difficulties: ["EZ", "HD", "IN", "AT", "Legacy"],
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
    displayName: "Rizline",
    iconLetter: "R",
    categoryOrder: ["jacket", "special-art", "track-series", "rizcard", "character-avatar", "sticker", "video"],
    featuredCategories: ["jacket", "special-art", "track-series", "rizcard", "character-avatar"],
    difficulties: ["EZ", "HD", "IN", "AT"],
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
    displayName: "In Falsus",
    iconLetter: "F",
    categoryOrder: ["jacket"],
    featuredCategories: ["jacket"],
    difficulties: ["MIN", "EVO", "ULT", "FBD"],
    metadataLabels: {
      artist: "曲师",
      jacketIllustrator: "曲绘画师",
      gameVersion: "加入版本",
    },
  },
  rotaeno: {
    displayName: "Rotaeno",
    iconLetter: "R",
    searchAliases: ["旋转音律"],
    categoryOrder: ["jacket", "pack-cover", "character-portrait", "story-cg", "startup"],
    featuredCategories: ["jacket", "pack-cover", "character-portrait", "story-cg", "startup"],
    difficulties: ["I", "II", "III", "IV", "IV_Alpha"],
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
    displayName: "范式：起源",
    englishName: "Paradigm: Reboot",
    iconLetter: "范",
    searchAliases: ["Paradigm Reboot", "范式起源"],
    categoryOrder: ["jacket", "pack-cover", "character-avatar", "background"],
    featuredCategories: ["jacket", "pack-cover", "character-avatar", "background"],
    difficulties: ["DET", "IVD", "MSV", "RBT", "CTC"],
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
    displayName: "Orzmic",
    iconLetter: "O",
    categoryOrder: ["jacket"],
    featuredCategories: ["jacket"],
    difficulties: ["EASY", "NORMAL", "HARD", "SPECIAL"],
    metadataLabels: {
      artist: "曲师",
      coverPainter: "曲绘画师",
      bpmRange: "BPM",
    },
  },
};

/** False for a game added after this code was loaded: open pages read newer data files. */
export function isKnownGame(game: string): game is GameId {
  return Object.hasOwn(GAME_CONFIG, game);
}

/** Position in a game's published difficulty order; unlisted names sort after listed ones. */
export function difficultyIndex(game: GameId, difficulty: string): number {
  const index = GAME_CONFIG[game].difficulties.indexOf(difficulty);
  return index === -1 ? GAME_CONFIG[game].difficulties.length : index;
}

export function categoryLabel(resourceType: ResourceTypeId): string {
  return CATEGORY_LABELS[resourceType] ?? "其他";
}

export function gameCategoryLabel(game: GameId, resourceType: ResourceTypeId): string {
  if (game === "dynamix" && resourceType === "character-portrait") return "角色";
  if (game === "rotaeno" && resourceType === "character-portrait") return "驾驶员立绘";
  if (game === "rizline" && resourceType === "character-avatar") return "角色头像";
  if (game === "rizline" && resourceType === "sticker") return "贴纸";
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
