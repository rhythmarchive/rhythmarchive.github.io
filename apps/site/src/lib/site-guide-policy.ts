const hour = 60 * 60 * 1000;
export const visitGap = 8 * hour;
export const guideCooldown = 14 * 24 * hour;
const dismissCooldown = 28 * 24 * hour;
export const exposureDwell = 700;
export const exposureRatio = 0.5;

export type GuideKind = "bookmark" | "star";
export type GuideState = {
  lastVisit: number;
  visit: number;
  detailIds: string[];
  engagedVisits: number;
  exposedVisit: number;
  nextPrompt: number;
  lastKind: GuideKind | null;
  muted: boolean;
  shown: Record<GuideKind, number>;
  openedHelp: boolean;
  openedGitHub: boolean;
};

export function emptyGuideState(): GuideState {
  return {
    lastVisit: 0, visit: 0, detailIds: [], engagedVisits: 0, exposedVisit: 0, nextPrompt: 0,
    lastKind: null, muted: false, shown: { bookmark: 0, star: 0 }, openedHelp: false, openedGitHub: false,
  };
}

export function recordGuidePage(state: GuideState, now: number, detailId?: string): void {
  if (now - state.lastVisit >= visitGap || state.visit === 0) {
    state.visit = now;
    state.detailIds = [];
  }
  state.lastVisit = Math.max(now, state.lastVisit);
  if (detailId && state.detailIds.length < 2 && !state.detailIds.includes(detailId)) {
    state.detailIds.push(detailId);
    if (state.detailIds.length === 2) state.engagedVisits += 1;
  }
}

export function eligibleGuide(state: GuideState, now: number): GuideKind | undefined {
  if (!state.visit || state.muted || state.exposedVisit === state.visit || now < state.nextPrompt) return;
  const completedPriorVisits = state.engagedVisits - Number(state.detailIds.length >= 2);
  if (completedPriorVisits < 1) return;

  const bookmark = !state.openedHelp && state.shown.bookmark < 2;
  const star = completedPriorVisits >= 2 && !state.openedGitHub && state.shown.star < 2;
  // After an exposure or an explicit dismissal, alternate when both are eligible.
  if (star && (!bookmark || state.lastKind === "bookmark")) return "star";
  if (bookmark) return "bookmark";
}

export function recordGuideExposure(state: GuideState, visit: number, kind: GuideKind, now: number): boolean {
  if (state.visit !== visit || eligibleGuide(state, now) !== kind) return false;
  state.exposedVisit = visit;
  state.shown[kind] += 1;
  state.lastKind = kind;
  state.nextPrompt = now + guideCooldown;
  return true;
}

export function dismissGuide(state: GuideState, kind: GuideKind, mute: boolean, now: number): void {
  state.muted ||= mute;
  state.lastKind = kind;
  state.nextPrompt = Math.max(state.nextPrompt, now + dismissCooldown);
}
