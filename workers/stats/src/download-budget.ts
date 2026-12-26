import type { D1Database, D1PreparedStatement } from "./core.js";
import { beijingDate, readRosSnapshot, type OperationsEnv, type RosReport } from "./daily-operations.js";
import { readRosHistory, rosData, rosForecast, stamp } from "./infrastructure.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const INTERVAL = HOUR / 2;
const MAX_AGE = 2 * HOUR;
const RESERVE = 0.10;
const SAFETY_FACTOR = 2;

type Point = NonNullable<ReturnType<typeof rosData>>;
type Previous = {
  refreshed: number; status: string; period: number; reset: number;
  sampled: number; used: number; total: number | null; anchor_at: number; anchor_used: number; short_rate: number;
};

async function writeBudget(statement: D1PreparedStatement) {
  if ((await statement.run()).success === false) throw new Error("download_budget_write_failed");
}

// Only the cron calls the private read-only binding. A provider observation is
// different from the time when the RPC returned, and from client-reported bytes.
function observation(report: RosReport, now: number) {
  const instance = report.data?.instances?.[0];
  const point = rosData(report);
  if (!point || !Number.isSafeInteger(point.used) || !Number.isSafeInteger(point.total) ||
      !Number.isSafeInteger(point.reset)) return "invalid_snapshot";
  if (instance?.monitorAvailable !== true) return "monitor_missing";
  if (point.at > now || now - point.at >= MAX_AGE || now >= point.reset) return "stale_sample";
  const expiry = instance.expiresAt == null ? point.reset : stamp(instance.expiresAt);
  if (!(expiry > now)) return "expiry_invalid";
  return { point, validUntil: Math.min(point.at + MAX_AGE, point.reset, expiry) };
}

// Keep both an allowance for traffic outside the selector and a margin for
// unknown billed/logical byte ratios. Only spend headroom. The actual rate
// includes earlier automatic transfers, intentionally damping future grants.
function dailyAllowance(point: Point, history: Point[], now: number, short: number) {
  const forecast = rosForecast(point, history);
  const recent = forecast.selectedPerDay;
  if (recent === null || !Number.isFinite(recent) || recent < 0) return 0;
  const background = Math.max(recent, short);
  const remaining = point.total * (1 - RESERVE) - point.used - background * (now - point.at) / DAY;
  const sustainable = remaining * DAY / Math.max(DAY, point.reset - now);
  if (!(sustainable > background)) return 0;
  return Math.floor((sustainable - background) / SAFETY_FACTOR);
}

export async function refreshDownloadBudget(env: OperationsEnv, scheduled: number, clock = () => scheduled): Promise<void> {
  const db = env.INFRASTRUCTURE_DB;
  if (env.AUTO_ROS_ROUTING !== "true" || !db || !env.OPERATOR_ROS) return;
  // Invalidate an interrupted plan confirmation, retaining the sample and
  // usage high-water marks. A delayed failure cannot erase a newer refresh.
  const pause = (reason: string) => writeBudget(db.prepare(`INSERT INTO download_route_budget (id,refreshed,valid_until,balance,status)
    VALUES (1,?,0,0,?) ON CONFLICT(id) DO UPDATE SET balance=0, valid_until=0,
      total=CASE WHEN status='plan_pending' THEN NULL ELSE total END,
      refreshed=excluded.refreshed, status=excluded.status
    WHERE refreshed<excluded.refreshed`).bind(scheduled, reason));
  try {
    // One bounded row in the existing infrastructure database. No instance
    // identifiers, browsing history, IP addresses or per-download records.
    await writeBudget(db.prepare(`CREATE TABLE IF NOT EXISTS download_route_budget (
      id INTEGER PRIMARY KEY CHECK(id=1), refreshed INTEGER NOT NULL, valid_until INTEGER NOT NULL, status TEXT NOT NULL,
      period INTEGER, reset INTEGER, sampled INTEGER, used INTEGER, total INTEGER,
      anchor_at INTEGER, anchor_used INTEGER, short_rate REAL, balance INTEGER NOT NULL CHECK(balance>=0)
    )`));
    const previous = await db.prepare("SELECT * FROM download_route_budget WHERE id=1").first<Previous>();
    if (previous && scheduled - previous.refreshed < INTERVAL) return;

    const report = await readRosSnapshot(env.OPERATOR_ROS, scheduled);
    // The provider can sample during the RPC. Judge freshness on receipt,
    // but keep the cron slot as the version and never replay old slots.
    const now = clock();
    if (now < scheduled || now - scheduled >= INTERVAL) return;
    const live = observation(report, now);
    if (typeof live === "string") { await pause(live); return; }
    const { point, validUntil } = live;
    const { at, start, reset, total, used } = point;
    const last = previous?.sampled != null ? previous : null;
    const cycle = last && start === last.period && reset === last.reset ? last : null;
    const confirming = cycle?.status === "plan_pending";
    const changed = cycle !== null && total !== cycle.total;
    const repeatedPlanSample = cycle && at === cycle.sampled && (confirming || changed);
    if ((last && at < last.sampled) || (!cycle && last && start < last.reset) ||
        (cycle && used < cycle.used) || repeatedPlanSample) {
      await pause("out_of_order");
      return;
    }
    // Reuse the existing nullable total for the candidate. Only adjacent
    // slots with distinct samples and matching totals can start a new plan.
    const pending = changed || (confirming && scheduled - cycle.refreshed !== INTERVAL);
    const anchor = cycle ? { at: cycle.anchor_at, used: cycle.anchor_used } : point;
    // A long gap cannot establish that a spike is over. Rotate the anchor
    // but retain the measured rate until a new 1–4 hour window is available.
    const elapsed = at - anchor.at;
    const short = elapsed >= HOUR && elapsed <= 4 * HOUR
      ? (used - anchor.used) * DAY / elapsed : cycle?.short_rate ?? 0;
    const next = elapsed >= 4 * HOUR || (confirming && !pending) ? point : anchor;
    const daily = pending ? 0 : dailyAllowance(point, await readRosHistory(env.DB, beijingDate(now)), now, short);
    const credit = Math.floor(daily * INTERVAL / DAY);
    const capacity = Math.floor(daily / 4);
    // No catch-up after downtime or reset. Add one half-hour of credit at
    // most, keep up to six hours for bursts. Use the live SQL balance so a
    // concurrent download cannot be overwritten by a stale read from cron.
    await writeBudget(db.prepare(`INSERT INTO download_route_budget
      (id,refreshed,valid_until,period,reset,sampled,used,total,anchor_at,anchor_used,short_rate,balance,status)
      VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        refreshed=excluded.refreshed, valid_until=excluded.valid_until, status=excluded.status,
        period=excluded.period, reset=excluded.reset, sampled=excluded.sampled,
        used=excluded.used, total=excluded.total, anchor_at=excluded.anchor_at, anchor_used=excluded.anchor_used,
        short_rate=excluded.short_rate,
        balance=min(?,excluded.balance + CASE WHEN period=excluded.period AND reset=excluded.reset
          AND total=excluded.total AND valid_until>?
          THEN balance ELSE 0 END)
      WHERE refreshed = ?`)
      .bind(scheduled, pending ? 0 : Math.min(validUntil, scheduled + HOUR), start, reset, at, used, total,
        next.at, next.used, short, credit, pending ? "plan_pending" : credit > 0 ? "ready" : "limited",
        capacity, now, previous?.refreshed ?? null));
  } catch {
    try { await pause("refresh_failed"); }
    catch { throw new Error("download_budget_pause_failed"); }
  }
}

// One conditional write per explicit automatic request, including a whole
// ZIP. Never refund a timeout or cancellation: some bytes may have left ROS.
export async function reserveDownloadBytes(db: D1Database, bytes: number, now: number): Promise<boolean> {
  if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > 300 * 2 ** 20) return false;
  const row = await db.prepare(`UPDATE download_route_budget SET balance=balance-?
    WHERE id=1 AND refreshed<=? AND valid_until>? AND balance>=?
    RETURNING 1 AS granted`).bind(bytes, now, now, bytes).first<{ granted: number }>();
  return row?.granted === 1;
}
