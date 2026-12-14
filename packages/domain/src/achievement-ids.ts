// Permanent reporting IDs. Retired stamps must never grant their replacements.
export const achievementIds: readonly number[] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 27, 28, 29, 33, 34, 35, 36, 37,
  38, 39, 40, 41, 42, 43, 44, 45,
];
export function isAchievementId(id: unknown): boolean {
  return typeof id === "number" && achievementIds.includes(id);
}
