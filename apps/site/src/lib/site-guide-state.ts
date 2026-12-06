import { emptyGuideState, type GuideState } from "./site-guide-policy";

export const SITE_GUIDE_KEY = "rhythm-archive-site-guide-v1";

function count(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function readGuideState(): GuideState | undefined {
  try {
    const raw = localStorage.getItem(SITE_GUIDE_KEY);
    if (!raw) return emptyGuideState();
    const saved = JSON.parse(raw) as Partial<GuideState> | null;
    if (!saved || typeof saved !== "object") return emptyGuideState();
    const detailIds = Array.isArray(saved.detailIds)
      ? [...new Set(saved.detailIds.filter(id => typeof id === "string"))].slice(0, 2)
      : [];
    return {
      lastVisit: count(saved.lastVisit),
      visit: count(saved.visit),
      detailIds,
      engagedVisits: count(saved.engagedVisits),
      exposedVisit: count(saved.exposedVisit),
      nextPrompt: count(saved.nextPrompt),
      lastKind: saved.lastKind === "star" || saved.lastKind === "bookmark" ? saved.lastKind : null,
      muted: saved.muted === true,
      shown: { bookmark: count(saved.shown?.bookmark), star: count(saved.shown?.star) },
      openedHelp: saved.openedHelp === true,
      openedGitHub: saved.openedGitHub === true,
    };
  } catch (error) {
    return error instanceof SyntaxError ? emptyGuideState() : undefined;
  }
}

export async function updateGuideState(
  change: (state: GuideState) => boolean, signal?: AbortSignal,
): Promise<GuideState | undefined> {
  try {
    return await navigator.locks?.request(SITE_GUIDE_KEY, signal ? { signal } : {}, () => {
      const state = readGuideState();
      if (!state || !change(state)) return;
      localStorage.setItem(SITE_GUIDE_KEY, JSON.stringify(state));
      return state;
    });
  } catch {
    // The footer remains available when shared browser storage is unavailable.
    return undefined;
  }
}

export function onGuideStorageChange(sync: () => void, signal: AbortSignal): void {
  window.addEventListener("storage", event => {
    if (event.key === SITE_GUIDE_KEY || event.key === null) sync();
  }, { signal });
}
