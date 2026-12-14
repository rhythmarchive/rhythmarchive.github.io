import type { D1Database } from "./core.js";

// Positions are append-only. The unique index also supplies the total without scanning visitors.
export async function syncAchievements(db: D1Database, visitor: string, ids: number[], pending: number[]) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("achievements:" + visitor));
  const key = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (pending.length) {
    await db
      .prepare(
        `
      INSERT INTO achievement_unlocks (achievement, visitor_hash, position)
      SELECT value, ?, 1 + COALESCE((
        SELECT MAX(position) FROM achievement_unlocks WHERE achievement = incoming.value
      ), 0)
      FROM json_each(?) AS incoming WHERE true
      ON CONFLICT(achievement, visitor_hash) DO NOTHING
    `,
      )
      .bind(key, JSON.stringify(pending))
      .run();
  }
  const result = await db
    .prepare(
      `
    SELECT achievement AS id, position, (
      SELECT MAX(position) FROM achievement_unlocks WHERE achievement = mine.achievement
    ) AS total
    FROM achievement_unlocks AS mine
    WHERE visitor_hash = ? AND achievement IN (SELECT value FROM json_each(?))
  `,
    )
    .bind(key, JSON.stringify(ids))
    .all();
  return result.results ?? [];
}
