import { adminStatus, rateLimitClientKey } from "./request-identity.js";
import { achievementIds, isAchievementId } from "../../../packages/domain/src/achievement-ids.js";
import { syncAchievements } from "./achievements.js";
import { reserveDownloadBytes } from "./download-budget.js";
import type { RosReport } from "./daily-operations.js";
import { ARCAEA_APK_STATS_ID } from "../../../packages/domain/src/apk-download.js";
import { isUuidV7, normalizeUuid } from "../../../packages/domain/src/identifiers.js";
import { getResourceRankingWithCache, type RankingCache } from "./ranking-cache.js";
import { getResourceTotalsWithCache } from "./site-resource-totals-cache.js";
import { normalizeUpdateReminderNote } from "../../../packages/domain/src/update-reminder.js";
import { acceptResourceReport } from "./resource-reports.js";
import { PUBLIC_GAME_DISPLAY_NAMES, PUBLIC_GAME_SLUGS, PUBLIC_RESOURCE_CATALOG_GENERATED_AT, PUBLIC_RESOURCE_REGISTRY_SHA256, PUBLIC_RESOURCE_IDS, type PublicGameSlug } from "./public-resource-registry.js";
export type { PublicGameSlug } from "./public-resource-registry.js";

const DEFAULT_ALLOWED_ORIGIN = "https://rhythmarchive.github.io";
const PUBLIC_GAME_SLUG_SET = new Set<string>(PUBLIC_GAME_SLUGS);
export const SITE_SESSION_WINDOW_MS = 30 * 60 * 1000;
export const DOWNLOAD_DEDUPE_WINDOW_MS = 10 * 1000;
export const MAX_RESOURCE_IDS = 100;
export const DEFAULT_RANKING_LIMIT = 12;
export const MAX_RANKING_LIMIT = 50;
export const MAX_EVENT_BODY_BYTES = 16 * 1024;
export const PUBLIC_EVENT_RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const PUBLIC_EVENT_RATE_LIMIT_MAX_REQUESTS = 60;
export const PUBLIC_READ_RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const PUBLIC_READ_RATE_LIMIT_MAX_REQUESTS = 120;
export const UPDATE_REMINDER_IP_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
export const UPDATE_REMINDER_IP_RATE_LIMIT_MAX_REQUESTS = 20;
export const SITE_DAILY_STATS_RETENTION_DAYS = 35;
export const RESOURCE_DAILY_STATS_RETENTION_DAYS = 35;
export const UPDATE_REMINDER_DEDUPE_WINDOW_MS = 10 * 60 * 1000;
export const UPDATE_REMINDER_NOTIFICATION_RETRY_BASE_MS = 5 * 60 * 1000;
export const UPDATE_REMINDER_NOTIFICATION_LEASE_MS = 5 * 60 * 1000;
export const UPDATE_REMINDER_NOTIFICATION_MAX_ATTEMPTS = 5;
export const UPDATE_REMINDER_NOTIFICATION_MAX_BACKOFF_MS = 6 * 60 * 60 * 1000;
export const UPDATE_REMINDER_DAILY_EMAIL_LIMIT = 80;

export type StatsEvent =
  | { type: "site_visit"; visitorId: string; includeDownloads?: boolean }
  | { type: "resource_detail"; visitorId: string; resourceId: string }
  | { type: "resource_download"; visitorId: string; resourceId: string; source?: "r2" | "ros" | "github"; bytes?: number; automatic?: boolean; manual?: boolean };

export type ResourceStats = {
  views: number;
  downloads: number;
};

export type ResourceRankingPeriod = "7d" | "all";

export type ResourceRankingEntry = ResourceStats & {
  resourceId: string;
};

export type SiteStats = {
  totalVisits: number;
  todayVisits: number;
  totalDownloads?: number;
  totalViews?: number;
  date: string;
};

export type ResourceTotals = { totalViews: number; totalDownloads: number };

export type UpdateReminderNotificationStatus = "none" | "pending" | "sent" | "failed";

export type UpdateReminderSummary = {
  game: PublicGameSlug;
  pending: boolean;
  cycleId: number | null;
  cycleNumber: number;
  firstReminderAt: number | null;
  lastReminderAt: number | null;
  effectiveReminderCount: number;
  cycleEffectiveReminderCount: number;
  lastNotifiedAt: number | null;
  notificationStatus: UpdateReminderNotificationStatus;
  notificationAttempts: number;
  nextNotificationAt: number | null;
  lastNotificationError: string | null;
  resolvedAt: number | null;
};

export type UpdateReminderResult =
  | { status: "accepted"; firstReminder: boolean; summary: UpdateReminderSummary }
  | { status: "duplicate"; nextAllowedAt: number; summary: UpdateReminderSummary };

export type UpdateReminderNotificationClaim = {
  note?: string;
  notificationId: string;
  reminderCount: number;
  remindedAt: number;
  cycleId: number;
  game: PublicGameSlug;
  cycleNumber: number;
  attempt: number;
  summary: UpdateReminderSummary;
};
export type RecordedEvent = {
  siteVisitCounted: boolean;
  viewCounted: boolean;
  downloadCounted: boolean;
  site?: SiteStats;
  resource?: ResourceStats;
};

export type RequestRateLimitResult = { allowed: boolean; retryAfterSeconds: number };
export type RateLimitBinding = { limit(options: { key: string }): Promise<{ success: boolean }> };

export interface StatsStore {
  recordEvent(event: StatsEvent, nowMs: number, date: string): Promise<RecordedEvent>;
  recordUpdateReminder(visitorId: string, game: PublicGameSlug, nowMs: number, note?: string): Promise<UpdateReminderResult>;
  consumeRequestRateLimit?(rateKey: string, scope: string, nowMs: number, windowMs: number, maxRequests: number): Promise<RequestRateLimitResult>;
  cleanup?(nowMs: number, date: string): Promise<void>;
  listPendingUpdateReminders(): Promise<UpdateReminderSummary[]>;
  resolveUpdateReminder(game: PublicGameSlug, nowMs: number, createdBeforeMs?: number): Promise<UpdateReminderSummary | undefined>;
  retryUpdateReminderNotification(game: PublicGameSlug, nowMs: number): Promise<UpdateReminderSummary | undefined>;
  claimDueUpdateReminderNotifications(nowMs: number): Promise<UpdateReminderNotificationClaim[]>;
  consumeUpdateReminderEmailBudget(nowMs: number): Promise<boolean>;
  markUpdateReminderNotificationSent(claim: UpdateReminderNotificationClaim, nowMs: number): Promise<void>;
  markUpdateReminderNotificationFailed(claim: UpdateReminderNotificationClaim, nowMs: number, nextNotificationAt: number | null, errorCode: string): Promise<void>;
  getSiteStats(date: string): Promise<SiteStats>;
  getResourceTotals(): Promise<ResourceTotals>;
  getResourceStats(resourceIds: readonly string[]): Promise<Map<string, ResourceStats>>;
  getResourceRanking(period: ResourceRankingPeriod, date: string, limit: number): Promise<ResourceRankingEntry[]>;
}
export interface D1Result<T = unknown> {
  results?: T[];
  success?: boolean;
  meta?: {
    changes?: number;
    rows_written?: number;
    [key: string]: unknown;
  };
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run<T = unknown>(): Promise<D1Result<T>>;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>;
}

export interface Env {
  DB?: D1Database;
  INFRASTRUCTURE_DB?: D1Database;
  AUTO_ROS_ROUTING?: string;
  OPERATOR_ROS?: { snapshot(): Promise<RosReport> };
  ALLOWED_ORIGINS?: string;
  SITE_TIME_ZONE?: string;
  RATE_LIMITER?: RateLimitBinding;
  RATE_LIMIT_HASH_SECRET?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_REQUIRED?: string;
  TURNSTILE_EXPECTED_HOSTNAME?: string;
  TURNSTILE_EXPECTED_ACTION?: string;
  RESEND_API_KEY?: string;
  UPDATE_REMINDER_EMAIL_TO?: string;
  UPDATE_REMINDER_ADMIN_TOKEN?: string;
  RESOURCE_REPORTS_ENABLED?: string;
  RESOURCE_REPORT_EMAIL_TO?: string;
  RESOURCE_REPORT_EMAIL_FROM?: string;
}

export type NotificationFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type HandlerOptions = {
  rankingCache?: RankingCache;
  store?: StatsStore;
  now?: () => number;
  waitUntil?: (promise: Promise<unknown>) => void;
  fetchImpl?: NotificationFetch | undefined;
};

type JsonRecord = Record<string, unknown>;

type UpdateReminderGameRow = {
  game?: string;
  pending?: number;
  first_reminded_at?: number | null;
  last_reminded_at?: number | null;
  effective_reminder_count?: number;
  last_notified_at?: number | null;
};

type UpdateReminderCycleRow = {
  id: number;
  game: string;
  cycle_number: number;
  pending: number;
  first_reminded_at: number;
  last_reminded_at: number;
  effective_reminder_count: number;
  last_notified_at: number | null;
  notification_status: string;
  notification_attempts: number;
  last_notification_attempt_at: number | null;
  next_notification_at: number | null;
  last_notification_error: string | null;
  resolved_at: number | null;
};

const CLAIM_DEDUPE_SQL = `
  INSERT INTO event_dedupe
    (visitor_id, dedupe_kind, resource_id, expires_at)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(visitor_id, dedupe_kind, resource_id) DO UPDATE SET
    expires_at = excluded.expires_at
  WHERE event_dedupe.expires_at <= ?
`;

export class D1StatsStore implements StatsStore {
  constructor(private readonly db: D1Database) {}

  async consumeRequestRateLimit(rateKey: string, scope: string, nowMs: number, windowMs: number, maxRequests: number): Promise<RequestRateLimitResult> {
    // One statement both advances the window and returns the new state; a separate
    // SELECT would double D1 round trips on every rate-limited route.
    const row = await this.db.prepare(`
      INSERT INTO request_rate_limits (rate_key, scope, window_started_at, request_count)
      VALUES (?, ?, ?, 1)
      ON CONFLICT(rate_key, scope) DO UPDATE SET
        window_started_at = CASE
          WHEN request_rate_limits.window_started_at + ? <= ? THEN excluded.window_started_at
          ELSE request_rate_limits.window_started_at
        END,
        request_count = CASE
          WHEN request_rate_limits.window_started_at + ? <= ? THEN 1
          ELSE request_rate_limits.request_count + 1
        END
      RETURNING window_started_at, request_count
    `).bind(rateKey, scope, nowMs, windowMs, nowMs, windowMs, nowMs).first<{ window_started_at?: number; request_count?: number }>();
    if (!row || !Number.isSafeInteger(row.window_started_at) || !Number.isSafeInteger(row.request_count) || row.request_count! < 1) {
      throw new Error("request rate limit state unavailable");
    }
    const windowStartedAt = row.window_started_at!;
    const requestCount = row.request_count!;
    if (requestCount <= maxRequests) return { allowed: true, retryAfterSeconds: 0 };
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((windowStartedAt + windowMs - nowMs) / 1000)),
    };
  }
  async recordEvent(event: StatsEvent, nowMs: number, date: string): Promise<RecordedEvent> {
    if (event.type !== "site_visit" && !(event.type === "resource_download" && event.resourceId === ARCAEA_APK_STATS_ID) && !isPublicResourceId(event.resourceId)) throw new Error("resource is not in the public Catalog");
    if (event.type === "site_visit") {
      const counted = await this.claim(event.visitorId, "site", "", nowMs, nowMs + SITE_SESSION_WINDOW_MS);
      if (counted) {
        await this.db.prepare(`
          UPDATE site_totals
          SET total_visits = total_visits + 1, updated_at = ?
          WHERE id = 1
        `).bind(nowMs).run();
        await this.db.prepare(`
          INSERT INTO site_daily (visit_date, total_visits, updated_at)
          VALUES (?, 1, ?)
          ON CONFLICT(visit_date) DO UPDATE SET
            total_visits = site_daily.total_visits + 1,
            updated_at = excluded.updated_at
        `).bind(date, nowMs).run();
      }
      return { siteVisitCounted: counted, viewCounted: false, downloadCounted: false, site: await this.getSiteStats(date) };
    }

    const viewCounted = event.resourceId !== ARCAEA_APK_STATS_ID && await this.claim(event.visitorId, "view", event.resourceId, nowMs, nowMs + SITE_SESSION_WINDOW_MS);
    if (viewCounted) await this.incrementResource(event.resourceId, "views", nowMs, date);

    let downloadCounted = false;
    if (event.type === "resource_download") {
      downloadCounted = await this.claim(event.visitorId, "download", event.resourceId, nowMs, nowMs + DOWNLOAD_DEDUPE_WINDOW_MS);
      if (downloadCounted) {
        await this.incrementResource(event.resourceId, "downloads", nowMs, date);
        if (event.source) await this.db.prepare(`INSERT INTO download_source_daily(stat_date,resource_id,source,events,logical_bytes,manual,automatic)
          VALUES(?,?,?,1,?,?,?) ON CONFLICT(stat_date,resource_id,source) DO UPDATE SET events=events+1,
          logical_bytes=logical_bytes+excluded.logical_bytes, manual=manual+excluded.manual, automatic=automatic+excluded.automatic`)
          .bind(date,event.resourceId,event.source,event.bytes ?? 0,event.manual ? 1 : 0,event.automatic ? 1 : 0).run();
      }
    }

    if (event.resourceId === ARCAEA_APK_STATS_ID) return { siteVisitCounted: false, viewCounted: false, downloadCounted };
    const resourceStats = (await this.getResourceStats([event.resourceId])).get(event.resourceId) ?? { views: 0, downloads: 0 };
    return { siteVisitCounted: false, viewCounted, downloadCounted, resource: resourceStats };
  }

  async cleanup(nowMs: number, date: string): Promise<void> {
    await this.db.prepare("DELETE FROM event_dedupe WHERE expires_at <= ?").bind(nowMs).run();
    await this.db.prepare("DELETE FROM request_rate_limits WHERE window_started_at <= ?").bind(nowMs - 24 * 60 * 60 * 1000).run();
    await this.db.prepare("DELETE FROM site_daily WHERE visit_date < ?").bind(dateOffset(date, -SITE_DAILY_STATS_RETENTION_DAYS)).run();
    await this.db.prepare("DELETE FROM download_source_daily WHERE stat_date < ?").bind(dateOffset(date, -RESOURCE_DAILY_STATS_RETENTION_DAYS)).run();
    await this.db.prepare("DELETE FROM resource_daily_stats WHERE stat_date < ?").bind(dateOffset(date, -RESOURCE_DAILY_STATS_RETENTION_DAYS)).run();
    await this.db.prepare(`
      DELETE FROM update_reminder_cycle_visitors
      WHERE last_reminded_at + ? <= ?
         OR cycle_id IN (SELECT id FROM update_reminder_cycles WHERE resolved_at IS NOT NULL)
    `).bind(UPDATE_REMINDER_DEDUPE_WINDOW_MS, nowMs).run();
  }
  async getSiteStats(date: string): Promise<SiteStats> {
    const total = await this.db.prepare("SELECT total_visits FROM site_totals WHERE id = 1").first<{ total_visits?: number }>();
    const daily = await this.db.prepare("SELECT total_visits FROM site_daily WHERE visit_date = ?").bind(date).first<{ total_visits?: number }>();
    return {
      totalVisits: safeCounter(total?.total_visits),
      todayVisits: safeCounter(daily?.total_visits),
      date,
    };
  }

  async getResourceTotals(): Promise<ResourceTotals> {
    const row = await this.db.prepare(`
      SELECT COALESCE(SUM(total_views), 0) AS totalViews,
             COALESCE(SUM(total_downloads), 0) AS totalDownloads
      FROM resource_stats
    `).first<ResourceTotals>();
    if (!row || !Number.isSafeInteger(row.totalViews) || row.totalViews < 0
      || !Number.isSafeInteger(row.totalDownloads) || row.totalDownloads < 0) throw new Error("invalid_resource_totals");
    return { totalViews: row.totalViews, totalDownloads: row.totalDownloads };
  }

  async getResourceStats(resourceIds: readonly string[]): Promise<Map<string, ResourceStats>> {
    const publicResourceIds = [...new Set(resourceIds.filter(isPublicResourceId))];
    if (publicResourceIds.length === 0) return new Map();
    const placeholders = publicResourceIds.map(() => "?").join(", ");
    const rows = await this.db.prepare(`
      SELECT resource_id, total_views, total_downloads
      FROM resource_stats
      WHERE resource_id IN (${placeholders})
    `).bind(...publicResourceIds).all<{ resource_id: string; total_views?: number; total_downloads?: number }>();
    const result = new Map<string, ResourceStats>();
    for (const row of rows.results ?? []) {
      result.set(row.resource_id, { views: safeCounter(row.total_views), downloads: safeCounter(row.total_downloads) });
    }
    return result;
  }

  async getResourceRanking(period: ResourceRankingPeriod, date: string, limit: number): Promise<ResourceRankingEntry[]> {
    const rows = period === "all"
      ? await this.db.prepare(`
          SELECT resource_id, total_views, total_downloads
          FROM resource_stats
          WHERE resource_id != '${ARCAEA_APK_STATS_ID}' AND (total_views > 0 OR total_downloads > 0)
          ORDER BY total_views DESC, total_downloads DESC, resource_id ASC
          LIMIT ?
        `).bind(limit).all<{ resource_id: string; total_views?: number; total_downloads?: number }>()
      : await this.db.prepare(`
          SELECT resource_id,
                 SUM(daily_views) AS total_views,
                 SUM(daily_downloads) AS total_downloads
          FROM resource_daily_stats
          WHERE stat_date BETWEEN ? AND ? AND resource_id != '${ARCAEA_APK_STATS_ID}'
          GROUP BY resource_id
          HAVING SUM(daily_views) > 0 OR SUM(daily_downloads) > 0
          ORDER BY total_views DESC, total_downloads DESC, resource_id ASC
          LIMIT ?
        `).bind(resourceRankingDateRange(date).startDate, date, limit).all<{ resource_id: string; total_views?: number; total_downloads?: number }>();
    return (rows.results ?? []).filter((row) => isPublicResourceId(row.resource_id)).map((row) => ({
      resourceId: row.resource_id,
      views: safeCounter(row.total_views),
      downloads: safeCounter(row.total_downloads),
    }));
  }

  private async ensureUpdateReminderGame(game: PublicGameSlug): Promise<void> {
    await this.db.prepare(`
      INSERT OR IGNORE INTO update_reminder_games
        (game, pending, first_reminded_at, last_reminded_at, effective_reminder_count, last_notified_at)
      VALUES (?, 0, NULL, NULL, 0, NULL)
    `).bind(game).run();
  }

  async recordUpdateReminder(visitorId: string, game: PublicGameSlug, nowMs: number, note = ""): Promise<UpdateReminderResult> {
    await this.ensureUpdateReminderGame(game);
    let cycle = await this.getPendingUpdateReminderCycleV2(game);
    if (!cycle) cycle = await this.createUpdateReminderCycleV2(game, nowMs);
    const existing = await this.db.prepare(`
      SELECT first_reminded_at, last_reminded_at
      FROM update_reminder_cycle_visitors
      WHERE cycle_id = ? AND visitor_id = ? AND game = ?
    `).bind(cycle.id, visitorId, game).first<{ first_reminded_at?: number; last_reminded_at?: number }>();
    if (typeof existing?.last_reminded_at === "number" && existing.last_reminded_at + UPDATE_REMINDER_DEDUPE_WINDOW_MS > nowMs) {
      return { status: "duplicate", nextAllowedAt: existing.last_reminded_at + UPDATE_REMINDER_DEDUPE_WINDOW_MS, summary: await this.getUpdateReminderSummaryV2(game) };
    }
    const firstRemindedAt = typeof existing?.first_reminded_at === "number" ? existing.first_reminded_at : nowMs;
    const visitorClaim = await this.db.prepare(`
      INSERT INTO update_reminder_cycle_visitors (cycle_id, visitor_id, game, first_reminded_at, last_reminded_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(cycle_id, visitor_id, game) DO UPDATE SET last_reminded_at = excluded.last_reminded_at
      WHERE last_reminded_at + ? <= ?
    `).bind(cycle.id, visitorId, game, firstRemindedAt, nowMs, UPDATE_REMINDER_DEDUPE_WINDOW_MS, nowMs).run();
    if (resultChanges(visitorClaim) <= 0) {
      const summary = await this.getUpdateReminderSummaryV2(game);
      return { status: "duplicate", nextAllowedAt: (summary.lastReminderAt ?? nowMs) + UPDATE_REMINDER_DEDUPE_WINDOW_MS, summary };
    }
    await this.db.batch([this.db.prepare(`
      UPDATE update_reminder_cycles
      SET last_reminded_at = ?, effective_reminder_count = effective_reminder_count + 1,
          notification_status = 'pending', notification_attempts = 0,
          last_notification_attempt_at = NULL, next_notification_at = NULL, last_notification_error = NULL
      WHERE id = ? AND pending = 1 AND resolved_at IS NULL
    `).bind(nowMs, cycle.id), this.db.prepare(`
      UPDATE update_reminder_games
      SET pending = 1,
          first_reminded_at = CASE WHEN pending = 0 THEN ? ELSE COALESCE(first_reminded_at, ?) END,
          last_reminded_at = ?,
          effective_reminder_count = effective_reminder_count + 1
      WHERE game = ?
    `).bind(nowMs, nowMs, nowMs, game), this.db.prepare(`
      INSERT INTO update_reminder_notifications (id, cycle_id, reminder_count, reminded_at, note)
      SELECT ?, id, effective_reminder_count, ?, ? FROM update_reminder_cycles
      WHERE id = ? AND pending = 1 AND resolved_at IS NULL
    `).bind(crypto.randomUUID(), nowMs, note, cycle.id)]);
    const summary = await this.getUpdateReminderSummaryV2(game);
    return { status: "accepted", firstReminder: summary.cycleEffectiveReminderCount === 1, summary };
  }
  async listPendingUpdateReminders(): Promise<UpdateReminderSummary[]> {
    const rows = await this.db.prepare(`
      SELECT game FROM update_reminder_cycles
      WHERE pending = 1 AND resolved_at IS NULL
      ORDER BY last_reminded_at DESC, game ASC
    `).all<{ game: string }>();
    return Promise.all((rows.results ?? []).flatMap((row) => isValidPublicGameSlug(row.game) ? [this.getUpdateReminderSummaryV2(row.game)] : []));
  }

  async resolveUpdateReminder(game: PublicGameSlug, nowMs: number, createdBeforeMs = nowMs): Promise<UpdateReminderSummary | undefined> {
    const cycle = await this.getPendingUpdateReminderCycleV2(game);
    if (!cycle || cycle.first_reminded_at > createdBeforeMs) return undefined;
    const summary = await this.getUpdateReminderSummaryV2(game);
    // The cycle may also hold reminders received after the publication. One
    // transaction closes it and moves those into the next cycle, still open.
    // The claim marks the row as closed by this call and is cleared before the
    // transaction ends, so an overlapping resolve can never redo or undo it.
    const claim = crypto.randomUUID();
    const claimed = "EXISTS (SELECT 1 FROM update_reminder_cycles WHERE id = ? AND last_notification_error = ?)";
    const openCycle = "FROM update_reminder_cycles WHERE game = ? AND pending = 1 AND resolved_at IS NULL";
    const [closed] = await this.db.batch([this.db.prepare(`
      UPDATE update_reminder_cycles
      SET pending = 0, resolved_at = ?, next_notification_at = NULL, last_notification_error = ?
      WHERE id = ? AND pending = 1 AND resolved_at IS NULL AND first_reminded_at <= ?
    `).bind(nowMs, claim, cycle.id, createdBeforeMs), this.db.prepare(`
      INSERT INTO update_reminder_cycles
        (game, cycle_number, pending, first_reminded_at, last_reminded_at, effective_reminder_count,
         last_notified_at, notification_status, notification_attempts, last_notification_attempt_at,
         next_notification_at, last_notification_error)
      SELECT c.game, c.cycle_number + 1, 1, MIN(n.reminded_at), latest.reminded_at, COUNT(*),
             MAX(n.last_notified_at), latest.notification_status, latest.notification_attempts,
             latest.last_notification_attempt_at, latest.next_notification_at, latest.last_notification_error
      FROM update_reminder_cycles c
      JOIN update_reminder_notifications n ON n.cycle_id = c.id AND n.reminded_at > ?
      JOIN update_reminder_notifications latest ON latest.cycle_id = c.id AND latest.reminder_count = c.effective_reminder_count
      WHERE c.id = ? AND c.last_notification_error = ? GROUP BY c.id
    `).bind(createdBeforeMs, cycle.id, claim), this.db.prepare(`
      UPDATE update_reminder_notifications
      SET cycle_id = (SELECT id ${openCycle}),
          reminder_count = reminder_count + (SELECT effective_reminder_count ${openCycle})
            - (SELECT effective_reminder_count FROM update_reminder_cycles WHERE id = ?)
      WHERE cycle_id = ? AND reminded_at > ? AND ${claimed}
    `).bind(game, game, cycle.id, cycle.id, createdBeforeMs, cycle.id, claim), this.db.prepare(`
      UPDATE update_reminder_cycle_visitors
      SET cycle_id = COALESCE((SELECT id ${openCycle}), cycle_id),
          first_reminded_at = CASE WHEN first_reminded_at > ? THEN first_reminded_at ELSE last_reminded_at END
      WHERE cycle_id = ? AND last_reminded_at > ? AND ${claimed}
    `).bind(game, createdBeforeMs, cycle.id, createdBeforeMs, cycle.id, claim), this.db.prepare(`
      UPDATE update_reminder_cycles
      SET last_notification_error = ?,
          effective_reminder_count = effective_reminder_count - COALESCE((SELECT effective_reminder_count ${openCycle}), 0),
          last_reminded_at = COALESCE((SELECT MAX(reminded_at) FROM update_reminder_notifications WHERE cycle_id = ?), MIN(last_reminded_at, ?))
      WHERE id = ? AND last_notification_error = ?
    `).bind(cycle.last_notification_error, game, cycle.id, createdBeforeMs, cycle.id, claim), this.db.prepare(`
      UPDATE update_reminder_games
      SET pending = EXISTS (SELECT 1 ${openCycle}),
          first_reminded_at = COALESCE((SELECT first_reminded_at ${openCycle}), first_reminded_at)
      WHERE game = ?
    `).bind(game, game, game)]);
    if (!closed || resultChanges(closed) <= 0) return undefined;
    return { ...summary, pending: false, resolvedAt: nowMs };
  }

  async retryUpdateReminderNotification(game: PublicGameSlug, nowMs: number): Promise<UpdateReminderSummary | undefined> {
    const cycle = await this.getPendingUpdateReminderCycleV2(game);
    if (!cycle) return undefined;
    const failed = await this.db.prepare(`
      SELECT id FROM update_reminder_notifications WHERE cycle_id = ? AND notification_status = 'failed'
        AND COALESCE(last_notification_error, '') <> 'daily_limit_reached' LIMIT 1
    `).bind(cycle.id).first<{ id: string }>();
    if (!failed) return this.getUpdateReminderSummaryV2(game);
    await this.db.prepare(`
      UPDATE update_reminder_notifications
      SET notification_status = 'pending', notification_attempts = 0,
          last_notification_attempt_at = NULL, next_notification_at = ?, last_notification_error = NULL
      WHERE cycle_id = ? AND notification_status = 'failed'
        AND COALESCE(last_notification_error, '') <> 'daily_limit_reached'
    `).bind(nowMs, cycle.id).run();
    await this.db.prepare(`
      UPDATE update_reminder_cycles
      SET notification_status = 'pending', notification_attempts = 0,
          last_notification_attempt_at = NULL, next_notification_at = ?, last_notification_error = NULL
      WHERE id = ? AND last_notification_error IS NOT 'daily_limit_reached'
    `).bind(nowMs, cycle.id).run();
    return this.getUpdateReminderSummaryV2(game);
  }
  async claimDueUpdateReminderNotifications(nowMs: number): Promise<UpdateReminderNotificationClaim[]> {
    const rows = await this.db.prepare(`
      SELECT n.id, n.cycle_id, n.reminder_count, n.reminded_at, n.note, c.game, c.cycle_number
      FROM update_reminder_notifications n JOIN update_reminder_cycles c ON c.id = n.cycle_id
      WHERE c.pending = 1 AND c.resolved_at IS NULL AND n.notification_status <> 'sent'
        AND n.notification_attempts < ? AND (
          (n.next_notification_at IS NULL AND n.notification_status = 'pending')
          OR (n.next_notification_at IS NOT NULL AND n.next_notification_at <= ?))
      ORDER BY n.reminded_at, n.id LIMIT 80
    `).bind(UPDATE_REMINDER_NOTIFICATION_MAX_ATTEMPTS, nowMs).all<{
      id: string; cycle_id: number; reminder_count: number; reminded_at: number; note: string; game: string; cycle_number: number;
    }>();
    const claims: UpdateReminderNotificationClaim[] = [];
    for (const row of rows.results ?? []) {
      if (!isValidPublicGameSlug(row.game)) continue;
      const claimed = await this.db.prepare(`
        UPDATE update_reminder_notifications
        SET notification_status = 'pending', notification_attempts = notification_attempts + 1,
            last_notification_attempt_at = ?, next_notification_at = ?
        WHERE id = ? AND notification_status <> 'sent' AND notification_attempts < ?
          AND EXISTS (SELECT 1 FROM update_reminder_cycles WHERE id = cycle_id AND pending = 1 AND resolved_at IS NULL)
          AND ((next_notification_at IS NULL AND notification_status = 'pending')
            OR (next_notification_at IS NOT NULL AND next_notification_at <= ?))
        RETURNING notification_attempts
      `).bind(nowMs, nowMs + UPDATE_REMINDER_NOTIFICATION_LEASE_MS, row.id,
        UPDATE_REMINDER_NOTIFICATION_MAX_ATTEMPTS, nowMs).first<{ notification_attempts: number }>();
      if (!claimed) continue;
      await this.db.prepare(`
        UPDATE update_reminder_cycles SET notification_status = 'pending', notification_attempts = ?,
          last_notification_attempt_at = ?, next_notification_at = ?
        WHERE id = ? AND effective_reminder_count = ? AND pending = 1 AND resolved_at IS NULL
      `).bind(claimed.notification_attempts, nowMs, nowMs + UPDATE_REMINDER_NOTIFICATION_LEASE_MS,
        row.cycle_id, row.reminder_count).run();
      claims.push({ notificationId: row.id, reminderCount: row.reminder_count, remindedAt: row.reminded_at,
        ...(row.note ? { note: row.note } : {}),
        cycleId: row.cycle_id, game: row.game, cycleNumber: row.cycle_number,
        attempt: claimed.notification_attempts, summary: await this.getUpdateReminderSummaryV2(row.game) });
    }
    return claims;
  }

  async consumeUpdateReminderEmailBudget(nowMs: number): Promise<boolean> {
    // A single conditional UPSERT enforces the cap across isolates and Cron.
    // Failed/uncertain requests consume a slot too, so we never undercount sends.
    const changed = await this.db.prepare(`
      INSERT INTO update_reminder_email_daily (send_date, attempts) VALUES (?, 1)
      ON CONFLICT(send_date) DO UPDATE SET attempts = attempts + 1 WHERE attempts < ?
    `).bind(new Date(nowMs).toISOString().slice(0, 10), UPDATE_REMINDER_DAILY_EMAIL_LIMIT).run();
    return resultChanges(changed) > 0;
  }

  async markUpdateReminderNotificationSent(claim: UpdateReminderNotificationClaim, nowMs: number): Promise<void> {
    await this.db.batch([this.db.prepare(`
      UPDATE update_reminder_notifications
      SET last_notified_at = ?, notification_status = 'sent', next_notification_at = NULL, last_notification_error = NULL
      WHERE id = ?
    `).bind(nowMs, claim.notificationId), this.db.prepare(`
      UPDATE update_reminder_cycles
      SET last_notified_at = MAX(COALESCE(last_notified_at, 0), ?),
          notification_status = CASE WHEN effective_reminder_count = ? THEN 'sent' ELSE notification_status END,
          next_notification_at = CASE WHEN effective_reminder_count = ? THEN NULL ELSE next_notification_at END,
          last_notification_error = CASE WHEN effective_reminder_count = ? THEN NULL ELSE last_notification_error END
      WHERE id = ?
    `).bind(nowMs, claim.reminderCount, claim.reminderCount, claim.reminderCount, claim.cycleId),
      this.db.prepare('UPDATE update_reminder_games SET last_notified_at = MAX(COALESCE(last_notified_at, 0), ?) WHERE game = ?')
        .bind(nowMs, claim.game)]);
  }

  async markUpdateReminderNotificationFailed(claim: UpdateReminderNotificationClaim, _nowMs: number, nextNotificationAt: number | null, errorCode: string): Promise<void> {
    await this.db.batch([this.db.prepare(`
      UPDATE update_reminder_notifications SET notification_status = 'failed', next_notification_at = ?, last_notification_error = ?
      WHERE id = ?
    `).bind(nextNotificationAt, errorCode, claim.notificationId), this.db.prepare(`
      UPDATE update_reminder_cycles SET notification_status = 'failed', next_notification_at = ?, last_notification_error = ?
      WHERE id = ? AND effective_reminder_count = ? AND pending = 1 AND resolved_at IS NULL
    `).bind(nextNotificationAt, errorCode, claim.cycleId, claim.reminderCount)]);
  }
  private async createUpdateReminderCycleV2(game: PublicGameSlug, nowMs: number): Promise<UpdateReminderCycleRow> {
    const row = await this.db.prepare(`
      SELECT COALESCE(MAX(cycle_number), 0) + 1 AS next_cycle_number
      FROM update_reminder_cycles WHERE game = ?
    `).bind(game).first<{ next_cycle_number?: number }>();
    const cycleNumber = Math.max(1, safeCounter(row?.next_cycle_number));
    try {
      await this.db.prepare(`
        INSERT INTO update_reminder_cycles
          (game, cycle_number, pending, first_reminded_at, last_reminded_at, effective_reminder_count,
           last_notified_at, notification_status, notification_attempts, last_notification_attempt_at,
           next_notification_at, last_notification_error, resolved_at)
        VALUES (?, ?, 1, ?, ?, 0, NULL, 'pending', 0, NULL, NULL, NULL, NULL)
      `).bind(game, cycleNumber, nowMs, nowMs).run();
    } catch {
      const current = await this.getPendingUpdateReminderCycleV2(game);
      if (current) return current;
      throw new Error("update reminder cycle creation failed");
    }
    const created = await this.getPendingUpdateReminderCycleV2(game);
    if (!created) throw new Error("update reminder cycle creation failed");
    return created;
  }

  private async getPendingUpdateReminderCycleV2(game: PublicGameSlug): Promise<UpdateReminderCycleRow | undefined> {
    return (await this.db.prepare(`
      SELECT id, game, cycle_number, pending, first_reminded_at, last_reminded_at, effective_reminder_count,
             last_notified_at, notification_status, notification_attempts, last_notification_attempt_at,
             next_notification_at, last_notification_error, resolved_at
      FROM update_reminder_cycles WHERE game = ? AND pending = 1 AND resolved_at IS NULL
      ORDER BY cycle_number DESC LIMIT 1
    `).bind(game).first<UpdateReminderCycleRow>()) ?? undefined;
  }

  private async getUpdateReminderSummaryV2(game: PublicGameSlug): Promise<UpdateReminderSummary> {
    const gameRow = await this.db.prepare(`
      SELECT game, pending, first_reminded_at, last_reminded_at, effective_reminder_count, last_notified_at
      FROM update_reminder_games WHERE game = ?
    `).bind(game).first<UpdateReminderGameRow>();
    const cycle = await this.getPendingUpdateReminderCycleV2(game);
    return {
      game,
      pending: gameRow?.pending === 1,
      cycleId: cycle?.id ?? null,
      cycleNumber: cycle?.cycle_number ?? 0,
      firstReminderAt: nullableTimestamp(gameRow?.first_reminded_at),
      lastReminderAt: nullableTimestamp(gameRow?.last_reminded_at),
      effectiveReminderCount: safeCounter(gameRow?.effective_reminder_count),
      cycleEffectiveReminderCount: safeCounter(cycle?.effective_reminder_count),
      lastNotifiedAt: nullableTimestamp(gameRow?.last_notified_at),
      notificationStatus: cycle ? normalizeNotificationStatus(cycle.notification_status) : "none",
      notificationAttempts: safeCounter(cycle?.notification_attempts),
      nextNotificationAt: nullableTimestamp(cycle?.next_notification_at),
      lastNotificationError: cycle?.last_notification_error ?? null,
      resolvedAt: nullableTimestamp(cycle?.resolved_at),
    };
  }
  private async claim(visitorId: string, kind: string, resourceId: string, nowMs: number, expiresAt: number): Promise<boolean> {
    const result = await this.db.prepare(CLAIM_DEDUPE_SQL).bind(visitorId, kind, resourceId, expiresAt, nowMs).run();
    return resultChanges(result) > 0;
  }

  private async incrementResource(resourceId: string, field: "views" | "downloads", nowMs: number, date: string): Promise<void> {
    if (field === "views") {
      await this.db.prepare(`
        INSERT INTO resource_stats (resource_id, total_views, total_downloads, updated_at)
        VALUES (?, 1, 0, ?)
        ON CONFLICT(resource_id) DO UPDATE SET
          total_views = resource_stats.total_views + 1,
          updated_at = excluded.updated_at
      `).bind(resourceId, nowMs).run();
    } else {
      await this.db.prepare(`
        INSERT INTO resource_stats (resource_id, total_views, total_downloads, updated_at)
        VALUES (?, 0, 1, ?)
        ON CONFLICT(resource_id) DO UPDATE SET
          total_downloads = resource_stats.total_downloads + 1,
          updated_at = excluded.updated_at
      `).bind(resourceId, nowMs).run();
    }
    await this.db.prepare(`
      INSERT INTO resource_daily_stats (resource_id, stat_date, daily_views, daily_downloads, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(resource_id, stat_date) DO UPDATE SET
        daily_views = resource_daily_stats.daily_views + excluded.daily_views,
        daily_downloads = resource_daily_stats.daily_downloads + excluded.daily_downloads,
        updated_at = excluded.updated_at
    `).bind(resourceId, date, field === "views" ? 1 : 0, field === "downloads" ? 1 : 0, nowMs).run();
  }
}

export function isValidResourceId(value: unknown): value is string {
  return isUuidV7(value);
}

export function isPublicResourceId(value: unknown): value is string {
  return isValidResourceId(value) && PUBLIC_RESOURCE_IDS.has(value.toLowerCase());
}

export function isValidVisitorId(value: unknown): value is string {
  return normalizeUuid(value) !== undefined;
}

export function validateEventPayload(value: unknown): { event?: StatsEvent; error?: string } {
  if (!isRecord(value)) return { error: "invalid_json_body" };
  if (value.type !== "apk_download" && value.type !== "site_visit" && value.type !== "resource_detail" && value.type !== "resource_download") return { error: "invalid_event_type" };
  const visitorId = normalizeUuid(value.visitorId);
  if (!visitorId || !isValidVisitorId(visitorId)) return { error: "invalid_visitor_id" };
  if (value.type === "site_visit") {
    if (value.includeDownloads !== undefined && typeof value.includeDownloads !== "boolean") return { error: "invalid_include_downloads" };
    return { event: { type: value.type, visitorId, ...(value.includeDownloads === true ? { includeDownloads: true } : {}) } };
  }
  if (value.type === "apk_download") return { event: { type: "resource_download", visitorId, resourceId: ARCAEA_APK_STATS_ID, ...(value.source === "r2" || value.source === "github" ? {source:value.source} : {}) } };
  const resourceId = normalizeUuid(value.resourceId);
  if (!resourceId || !isValidResourceId(resourceId)) return { error: "invalid_resource_id" };
  if (!isPublicResourceId(resourceId)) return { error: "resource_not_public" };
  if (value.type === "resource_download" && (value.source === "r2" || value.source === "ros") && typeof value.bytes === "number" && Number.isSafeInteger(value.bytes) && value.bytes > 0 && value.bytes <= 2**32) {
    return {event:{type:value.type,visitorId,resourceId,source:value.source,bytes:value.bytes,automatic:value.source === "ros" && value.automatic === true && value.manual !== true,manual:value.source === "ros" && value.manual === true}};
  }
  return { event: { type: value.type, visitorId, resourceId } };
}

export function isValidPublicGameSlug(value: unknown): value is PublicGameSlug {
  return typeof value === "string" && PUBLIC_GAME_SLUG_SET.has(value);
}

export function validateUpdateReminderPayload(value: unknown): { reminder?: { visitorId: string; game: PublicGameSlug; turnstileToken?: string; note?: string }; error?: string } {
  if (!isRecord(value)) return { error: "invalid_json_body" };
  if (!Object.prototype.hasOwnProperty.call(value, "visitorId") || !Object.prototype.hasOwnProperty.call(value, "game")) return { error: "missing_field" };
  const visitorId = normalizeUuid(value.visitorId);
  if (!visitorId || !isValidVisitorId(visitorId)) return { error: "invalid_visitor_id" };
  if (!isValidPublicGameSlug(value.game)) return { error: "invalid_game" };
  const parsedNote = normalizeUpdateReminderNote(value.note);
  if ("error" in parsedNote) return parsedNote;
  const turnstileToken = typeof value.turnstileToken === "string" ? value.turnstileToken.trim() : "";
  if (turnstileToken.length > 2048) return { error: "invalid_turnstile_token" };
  return { reminder: { visitorId, game: value.game, ...(parsedNote.note ? { note: parsedNote.note } : {}), ...(turnstileToken ? { turnstileToken } : {}) } };
}

export function validateResourceIds(value: unknown): { resourceIds?: string[]; error?: string } {
  if (!isRecord(value) || !Array.isArray(value.resourceIds)) return { error: "invalid_resource_ids" };
  if (value.resourceIds.length === 0 || value.resourceIds.length > MAX_RESOURCE_IDS) return { error: "resource_id_batch_too_large" };
  if (!value.resourceIds.every(isValidResourceId)) return { error: "invalid_resource_id" };
  const resourceIds = [...new Set(value.resourceIds.map((resourceId) => resourceId.toLowerCase()))];
  if (!resourceIds.every(isPublicResourceId)) return { error: "resource_not_public" };
  return { resourceIds };
}
export function validateResourceRankingQuery(searchParams: URLSearchParams): { period?: ResourceRankingPeriod; limit?: number; error?: string } {
  const periodValue = searchParams.get("period") ?? "7d";
  if (periodValue !== "7d" && periodValue !== "all") return { error: "invalid_ranking_period" };
  const rawLimit = searchParams.get("limit");
  if (rawLimit === null || rawLimit === "") return { period: periodValue, limit: DEFAULT_RANKING_LIMIT };
  if (!/^\d+$/u.test(rawLimit)) return { error: "invalid_ranking_limit" };
  const limit = Number(rawLimit);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_RANKING_LIMIT) return { error: "invalid_ranking_limit" };
  return { period: periodValue, limit };
}

export function resourceRankingDateRange(date: string): { startDate: string; endDate: string } {
  const endDate = /^\d{4}-\d{2}-\d{2}$/u.test(date) ? date : "1970-01-01";
  const timestamp = Date.parse(endDate + "T00:00:00Z");
  if (!Number.isFinite(timestamp)) return { startDate: endDate, endDate };
  return {
    startDate: new Date(timestamp - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    endDate,
  };
}

function dateOffset(date: string, days: number): string {
  const timestamp = Date.parse(date + "T00:00:00Z");
  if (!Number.isFinite(timestamp)) return date;
  return new Date(timestamp + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
export function siteDateKey(nowMs: number, timeZone = "Asia/Shanghai"): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(nowMs));
  const values = new Map(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${values.get("year") ?? "1970"}-${values.get("month") ?? "01"}-${values.get("day") ?? "01"}`;
}

type RequestRateLimitConfig = {
  scope: string;
  windowMs: number;
  maxRequests: number;
};

const localRateLimitBuckets = new Map<string, { windowStartedAt: number; requestCount: number }>();
const downloadRouteLimit: RequestRateLimitConfig = {
  scope: "download-route", windowMs: PUBLIC_EVENT_RATE_LIMIT_WINDOW_MS, maxRequests: PUBLIC_EVENT_RATE_LIMIT_MAX_REQUESTS,
};

function requestRateLimitConfig(path: string, method: string): RequestRateLimitConfig | undefined {
  if (method === "POST" && path === "/v1/achievements") return { scope: "achievements", windowMs: PUBLIC_EVENT_RATE_LIMIT_WINDOW_MS, maxRequests: 30 };
  if (method === "POST" && path === "/v1/events") return { scope: "events", windowMs: PUBLIC_EVENT_RATE_LIMIT_WINDOW_MS, maxRequests: PUBLIC_EVENT_RATE_LIMIT_MAX_REQUESTS };
  if (method === "POST" && path === "/v1/update-reminders") return { scope: "update-reminders", windowMs: UPDATE_REMINDER_IP_RATE_LIMIT_WINDOW_MS, maxRequests: UPDATE_REMINDER_IP_RATE_LIMIT_MAX_REQUESTS };
  if (method === "POST" && (path === "/v1/resource-feedback" || path === "/v1/download-failures")) return { scope: path.slice(4), windowMs: UPDATE_REMINDER_IP_RATE_LIMIT_WINDOW_MS, maxRequests: 20 };
  if (method === "POST" && path === "/v1/resources/stats") return { scope: "resource-stats", windowMs: PUBLIC_EVENT_RATE_LIMIT_WINDOW_MS, maxRequests: PUBLIC_EVENT_RATE_LIMIT_MAX_REQUESTS };
  if (method === "GET" && (path === "/v1/site/stats" || path === "/v1/resources/ranking")) return { scope: "stats-read", windowMs: PUBLIC_READ_RATE_LIMIT_WINDOW_MS, maxRequests: PUBLIC_READ_RATE_LIMIT_MAX_REQUESTS };
  return undefined;
}

async function checkRequestRateLimit(request: Request, env: Env, store: StatsStore, config: RequestRateLimitConfig, nowMs: number, clientKeyOverride?: string): Promise<RequestRateLimitResult> {
  const clientKey = clientKeyOverride ?? await rateLimitClientKey(request, env, nowMs);
  if (env.RATE_LIMITER) {
    const result = await env.RATE_LIMITER.limit({ key: config.scope + ":" + clientKey });
    // The binding is a coarse burst guard; it cannot enforce each route's
    // independent window (including the reminder's ten-minute window).
    if (!result.success) return { allowed: false, retryAfterSeconds: 60 };
  }
  if (store.consumeRequestRateLimit) return store.consumeRequestRateLimit(clientKey, config.scope, nowMs, config.windowMs, config.maxRequests);
  const key = config.scope + ":" + clientKey;
  const current = localRateLimitBuckets.get(key);
  const bucket = !current || current.windowStartedAt + config.windowMs <= nowMs ? { windowStartedAt: nowMs, requestCount: 0 } : current;
  bucket.requestCount += 1;
  localRateLimitBuckets.set(key, bucket);
  if (bucket.requestCount <= config.maxRequests) return { allowed: true, retryAfterSeconds: 0 };
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.windowStartedAt + config.windowMs - nowMs) / 1000)) };
}

async function downloadRoute(request: Request & { cf?: { country?: unknown } }, env: Env, options: HandlerOptions, headers: Headers): Promise<Response> {
  const fallback = () => json({ line: "r2" }, 200, headers);
  try {
    const body = await readJsonBody(request);
    if (!isRecord(body) || Object.keys(body).length !== 1 || !Object.hasOwn(body, "bytes") ||
        typeof body.bytes !== "number" || !Number.isSafeInteger(body.bytes) || body.bytes < 1 || body.bytes > 300 * 2 ** 20) {
      return json({ error: "invalid_body" }, 400, headers);
    }
    // Edge metadata only. Other regions and disabled deployments need no limiter or budget writes.
    if (request.cf?.country !== "CN" || env.AUTO_ROS_ROUTING !== "true" || !env.OPERATOR_ROS || !env.INFRASTRUCTURE_DB) return fallback();
    const store = options.store ?? (env.DB ? new D1StatsStore(env.DB) : undefined);
    if (!store) return fallback();
    const nowMs = options.now?.() ?? Date.now();
    const limit = await checkRequestRateLimit(request, env, store, downloadRouteLimit, nowMs);
    if (!limit.allowed) {
      headers.set("Retry-After", String(limit.retryAfterSeconds));
      return json({ error: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds }, 429, headers);
    }
    if (request.signal.aborted) return fallback();
    const granted = await reserveDownloadBytes(env.INFRASTRUCTURE_DB, body.bytes, options.now?.() ?? Date.now());
    return json({ line: granted ? "ros" : "r2" }, 200, headers);
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.code }, error.status, headers);
    return fallback();
  }
}

export async function handleRequest(request: Request, env: Env, options: HandlerOptions = {}): Promise<Response> {
  const origin = request.headers.get("Origin");
  const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  if (origin && !allowedOrigins.has(origin)) return json({ error: "origin_not_allowed" }, 403);

  const corsHeaders = createCorsHeaders(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/u, "") || "/";
  if (path === "/health" && request.method === "GET") return json({ ok: true, catalogGeneratedAt: PUBLIC_RESOURCE_CATALOG_GENERATED_AT, registryHash: PUBLIC_RESOURCE_REGISTRY_SHA256 }, 200, corsHeaders);
  if (path === "/v1/download-route") {
    if (request.method !== "POST") {
      corsHeaders.set("Allow", "POST");
      return json({ error: "method_not_allowed" }, 405, corsHeaders);
    }
    if (!origin) return json({ error: "origin_required" }, 403, corsHeaders);
    if (url.search) return json({ error: "invalid_body" }, 400, corsHeaders);
    return downloadRoute(request, env, options, corsHeaders);
  }

  const store = options.store ?? (env.DB ? new D1StatsStore(env.DB) : undefined);
  if (!store) return json({ error: "stats_unavailable" }, 503, corsHeaders);
  const nowMs = options.now?.() ?? Date.now();
  const date = siteDateKey(nowMs, env.SITE_TIME_ZONE || "Asia/Shanghai");
  const withResourceTotals = async (site: SiteStats): Promise<SiteStats> => {
    try { return { ...site, ...await getResourceTotalsWithCache(store, options.rankingCache, url.origin, nowMs) }; }
    catch { return site; } // Keep visit counts when only the optional aggregate fails.
  };
  try {
    const rateLimitConfig = requestRateLimitConfig(path, request.method);
    const clientKey = rateLimitConfig ? await rateLimitClientKey(request, env, nowMs) : undefined;
    if (rateLimitConfig) {
      const rateLimit = await checkRequestRateLimit(request, env, store, rateLimitConfig, nowMs, clientKey);
      if (!rateLimit.allowed) {
        corsHeaders.set("Retry-After", String(rateLimit.retryAfterSeconds));
        return json({ error: "rate_limited", retryAfterSeconds: rateLimit.retryAfterSeconds }, 429, corsHeaders);
      }
    }
    if (path === "/v1/achievements" && request.method === "POST") {
      if (!origin || !env.DB) return json({ error: "origin_required" }, 403, corsHeaders);
      const body = await readJsonBody(request);
      if (!isRecord(body)) return json({ error: "invalid_body" }, 400, corsHeaders);
      const visitor = normalizeUuid(body.visitorId);
      const { ids, pending } = body;
      if (!visitor || !isValidVisitorId(visitor) || !Array.isArray(ids) || !ids.length || ids.length > achievementIds.length ||
          ids.some(id => !isAchievementId(id)) || new Set(ids).size !== ids.length ||
          !Array.isArray(pending) || pending.length > ids.length || new Set(pending).size !== pending.length ||
          pending.some(id => !ids.includes(id))) return json({ error: "invalid_achievement" }, 400, corsHeaders);
      const achievements = await syncAchievements(env.DB, visitor, ids, pending);
      return json({ ok: true, achievements }, 200, corsHeaders);
    }
    if (path.startsWith("/v1/admin/")) {
      const auth = await adminStatus(request, env, env.UPDATE_REMINDER_ADMIN_TOKEN, nowMs);
      if (auth !== 200) return json({ error: auth === 429 ? "rate_limited" : "unauthorized" }, auth, corsHeaders);
    }
    const adminResolveMatch = /^\/v1\/admin\/update-reminders\/([^/]+)\/resolve$/u.exec(path);
    if (request.method === "POST" && (path === "/v1/resource-feedback" || path === "/v1/download-failures")) {
      if (!origin || !allowedOrigins.has(origin)) return json({ error: "origin_required" }, 403, corsHeaders);
      const result = await acceptResourceReport(await readJsonBody(request), path === "/v1/resource-feedback", env,
        clientKey ?? await rateLimitClientKey(request, env, nowMs), nowMs, options.fetchImpl);
      return json(result.body, result.status, corsHeaders);
    }
    const adminRetryMatch = /^\/v1\/admin\/update-reminders\/([^/]+)\/retry-notification$/u.exec(path);
    if (path === "/v1/admin/update-reminders" && request.method === "GET") {
      return json({ pending: await store.listPendingUpdateReminders() }, 200, corsHeaders);
    }
    if (adminResolveMatch && request.method === "POST") {
      const game = decodeAdminGame(adminResolveMatch[1]);
      if (!game) return json({ error: "invalid_game" }, 400, corsHeaders);
      let createdBeforeMs: number | undefined;
      if (request.body !== null) {
        const body = await readJsonBody(request);
        if (!isRecord(body) || typeof body.createdBefore !== "string") return json({ error: "invalid_resolve_cutoff" }, 400, corsHeaders);
        createdBeforeMs = Date.parse(body.createdBefore);
        if (!Number.isFinite(createdBeforeMs) || createdBeforeMs <= 0 || createdBeforeMs > nowMs) return json({ error: "invalid_resolve_cutoff" }, 400, corsHeaders);
      }
      const resolved = await store.resolveUpdateReminder(game, nowMs, createdBeforeMs);
      if (!resolved) return json({ error: "pending_not_found" }, 404, corsHeaders);
      return json({ ok: true, status: "resolved", reminder: resolved }, 200, corsHeaders);
    }
    if (adminRetryMatch && request.method === "POST") {
      const game = decodeAdminGame(adminRetryMatch[1]);
      if (!game) return json({ error: "invalid_game" }, 400, corsHeaders);
      const retried = await store.retryUpdateReminderNotification(game, nowMs);
      if (!retried) return json({ error: "pending_not_found" }, 404, corsHeaders);
      if (retried.notificationStatus === "sent") return json({ error: "notification_already_sent" }, 409, corsHeaders);
      const task = processPendingUpdateReminderNotifications(env, { store, now: nowMs, fetchImpl: options.fetchImpl });
      if (options.waitUntil) options.waitUntil(task);
      else await task;
      return json({ ok: true, status: "retry_scheduled", reminder: retried }, 202, corsHeaders);
    }
    if (path === "/v1/site/stats" && request.method === "GET") {
      const site = await store.getSiteStats(date);
      return json(url.searchParams.get("downloads") === "1" ? await withResourceTotals(site) : site, 200, corsHeaders);
    }
    if (path === "/v1/resources/ranking" && request.method === "GET") {
      const validation = validateResourceRankingQuery(url.searchParams);
      if (!validation.period || !validation.limit) return json({ error: validation.error ?? "invalid_ranking_query" }, 400, corsHeaders);
      const range = resourceRankingDateRange(date);
      return json({
        period: validation.period,
        date: range.endDate,
        ...(validation.period === "7d" ? { startDate: range.startDate } : {}),
        entries: await getResourceRankingWithCache(store, options.rankingCache, url.origin, validation.period, range.endDate, validation.limit, nowMs),
      }, 200, corsHeaders);
    }
    if (path === "/v1/update-reminders" && request.method === "POST") {
      const body = await readJsonBody(request);
      const validation = validateUpdateReminderPayload(body);
      const reminder = validation.reminder;
      if (!reminder) return json({ error: validation.error ?? "invalid_update_reminder" }, 400, corsHeaders);
      const secret = env.TURNSTILE_SECRET_KEY?.trim();
      const requiresTurnstile = env.TURNSTILE_REQUIRED?.trim().toLowerCase() !== "false" || Boolean(secret);
      if (requiresTurnstile) {
        const hostname = env.TURNSTILE_EXPECTED_HOSTNAME?.trim().toLowerCase();
        const action = env.TURNSTILE_EXPECTED_ACTION?.trim();
        if (!secret || !hostname || !action) return json({ error: "turnstile_unavailable" }, 503, corsHeaders);
        if (!reminder.turnstileToken || !(await verifyTurnstileToken(secret, reminder.turnstileToken, { hostname, action }, options.fetchImpl))) return json({ error: "turnstile_failed" }, 403, corsHeaders);
      }
      const recorded = await store.recordUpdateReminder(reminder.visitorId, reminder.game, nowMs, reminder.note);
      if (recorded.status === "duplicate") {
        return json({
          ok: false,
          status: "duplicate",
          error: "already_reminded",
          nextAllowedAt: recorded.nextAllowedAt,
        }, 409, corsHeaders);
      }
      const notificationTask = processPendingUpdateReminderNotifications(env, { store, ...(options.now ? { now: nowMs } : {}), fetchImpl: options.fetchImpl });
      if (options.waitUntil) options.waitUntil(notificationTask);
      else await notificationTask;
      return json({
        ok: true,
        status: "accepted",
        game: recorded.summary.game,
        firstReminder: recorded.firstReminder,
        reminder: recorded.summary,
      }, 202, corsHeaders);
    }
    if (path === "/v1/events" && request.method === "POST") {
      const body = await readJsonBody(request);
      const validation = validateEventPayload(body);
      const event = validation.event;
      if (!event) return json({ error: validation.error ?? "invalid_event" }, 400, corsHeaders);
      // Allow a shared network (school, arcade, household) multiple visitors, but do
      // not let rotating visitor IDs produce unlimited events for a single resource.
      if (clientKey && request.headers.has("CF-Connecting-IP") && event.type !== "site_visit" && store.consumeRequestRateLimit) {
        const cap = await store.consumeRequestRateLimit(clientKey, "resource:" + event.resourceId, nowMs, SITE_SESSION_WINDOW_MS, 60);
        if (!cap.allowed) {
          corsHeaders.set("Retry-After", String(cap.retryAfterSeconds));
          return json({ error: "rate_limited", retryAfterSeconds: cap.retryAfterSeconds }, 429, corsHeaders);
        }
      }
      const recorded = await store.recordEvent(event, nowMs, date);
      return json({
        ok: true,
        event: event.type,
        counted: {
          siteVisit: recorded.siteVisitCounted,
          view: recorded.viewCounted,
          download: recorded.downloadCounted,
        },
        ...(recorded.site ? { site: event.type === "site_visit" && event.includeDownloads ? await withResourceTotals(recorded.site) : recorded.site } : {}),
        ...(recorded.resource && event.type !== "site_visit" ? { resource: { resourceId: event.resourceId, ...recorded.resource } } : {}),
      }, 200, corsHeaders);
    }
    if (path === "/v1/resources/stats" && request.method === "POST") {
      const body = await readJsonBody(request);
      const validation = validateResourceIds(body);
      if (!validation.resourceIds) return json({ error: validation.error ?? "invalid_resource_ids" }, 400, corsHeaders);
      const stats = await store.getResourceStats(validation.resourceIds);
      const responseStats: Record<string, ResourceStats> = {};
      for (const resourceId of validation.resourceIds) responseStats[resourceId] = stats.get(resourceId) ?? { views: 0, downloads: 0 };
      return json({ stats: responseStats }, 200, corsHeaders);
    }
    if (path === "/v1/site/stats" || path === "/v1/events" || path === "/v1/resources/stats" || path === "/v1/resources/ranking" || path === "/v1/update-reminders" || path === "/v1/admin/update-reminders" || path.startsWith("/v1/admin/update-reminders/")) {
      return json({ error: "method_not_allowed" }, 405, { ...corsHeaders, Allow: allowedMethodsForPath(path) });
    }
    return json({ error: "not_found" }, 404, corsHeaders);
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.code }, error.status, corsHeaders);
    console.error("Stats request failed", error instanceof Error ? error.message : String(error));
    return json({ error: "stats_unavailable" }, 503, corsHeaders);
  }
}

export type NotificationDeliveryResult = {
  ok: boolean;
  retryable: boolean;
  errorCode?: string;
};

export async function processPendingUpdateReminderNotifications(env: Env, options: {
  store?: StatsStore;
  now?: number;
  fetchImpl?: NotificationFetch | undefined;
} = {}): Promise<{ attempted: number; sent: number; failed: number }> {
  const store = options.store ?? (env.DB ? new D1StatsStore(env.DB) : undefined);
  if (!store || !env.RESEND_API_KEY?.trim() || !env.UPDATE_REMINDER_EMAIL_TO?.trim()) return { attempted: 0, sent: 0, failed: 0 };
  const nowMs = options.now ?? Date.now();
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  try {
    const claims = await store.claimDueUpdateReminderNotifications(nowMs);
    let attempted = 0;
    let sent = 0;
    let failed = 0;
    for (const claim of claims) {
      if (!(await store.consumeUpdateReminderEmailBudget(options.now ?? Date.now()))) {
        await store.markUpdateReminderNotificationFailed(claim, nowMs, null, "daily_limit_reached");
        continue;
      }
      attempted += 1;
      const delivery = await sendUpdateReminderNotification(env, claim, fetchImpl);
      if (delivery.ok) {
        await store.markUpdateReminderNotificationSent(claim, nowMs);
        sent += 1;
        continue;
      }
      const retryable = delivery.retryable && claim.attempt < UPDATE_REMINDER_NOTIFICATION_MAX_ATTEMPTS;
      const next = retryable ? nowMs + notificationRetryDelayMs(claim.attempt) : null;
      await store.markUpdateReminderNotificationFailed(claim, nowMs, next, delivery.errorCode ?? "notification_failed");
      failed += 1;
    }
    return { attempted, sent, failed };
  } catch (error) {
    console.error("Update reminder notification processing failed", error instanceof Error ? error.message : String(error));
    return { attempted: 0, sent: 0, failed: 1 };
  }
}

export async function verifyTurnstileToken(secret: string, token: string, expected: { hostname: string; action: string }, fetchImpl: NotificationFetch = (input, init) => fetch(input, init)): Promise<boolean> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token }).toString(),
      signal: controller.signal,
    });
    if (!response.ok) return false;
    const value = await response.json() as unknown;
    return isRecord(value) && value.success === true
      && value.hostname === expected.hostname && value.action === expected.action;
  } catch {
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}
export async function sendUpdateReminderNotification(env: Env, claim: UpdateReminderNotificationClaim, fetchImpl: NotificationFetch = (input, init) => fetch(input, init)): Promise<NotificationDeliveryResult> {
  const apiKey = env.RESEND_API_KEY?.trim();
  const recipient = env.UPDATE_REMINDER_EMAIL_TO?.trim();
  if (!apiKey || !recipient) return { ok: false, retryable: false, errorCode: "not_configured" };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5_000);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: "Bearer " + apiKey,
    "Idempotency-Key": "update-reminder-" + claim.notificationId,
  };
  const displayName = PUBLIC_GAME_DISPLAY_NAMES[claim.game];
  try {
    const response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify({
        from: "Rhythm Archive <onboarding@resend.dev>",
        to: [recipient],
        subject: "[Rhythm Archive] " + displayName + " 可能有新内容",
        text: [
          "Rhythm Archive 更新提醒",
          "游戏：" + displayName,
          "game slug：" + claim.game,
          "当前 cycle 有效提醒数量：" + claim.reminderCount,
          "首次提醒时间：" + formatNotificationTime(claim.summary.firstReminderAt),
          "最近提醒时间：" + formatNotificationTime(claim.remindedAt),
          ...(claim.note ? ["补充说明：" + claim.note] : []),
          "当前 pending 状态：是",
        ].join("\n"),
      }),
      signal: controller.signal,
    });
    if (response.ok) return { ok: true, retryable: false };
    const retryable = response.status === 429 || response.status >= 500;
    return { ok: false, retryable, errorCode: "http_" + response.status };
  } catch (error) {
    return { ok: false, retryable: true, errorCode: error instanceof DOMException && error.name === "AbortError" ? "timeout" : "network" };
  } finally {
    clearTimeout(timeoutId);
  }
}

function formatNotificationTime(value: number | null): string {
  return value === null ? "未知" : new Date(value).toISOString();
}
function notificationRetryDelayMs(attempt: number): number {
  const exponent = Math.max(0, attempt - 1);
  return Math.min(UPDATE_REMINDER_NOTIFICATION_MAX_BACKOFF_MS, UPDATE_REMINDER_NOTIFICATION_RETRY_BASE_MS * (2 ** exponent));
}
function allowedMethodsForPath(path: string): string {
  if (path === "/v1/site/stats" || path === "/v1/resources/ranking") return "GET";
  if (path === "/v1/admin/update-reminders") return "GET";
  return "POST";
}

function decodeAdminGame(value: string | undefined): PublicGameSlug | undefined {
  if (!value) return undefined;
  try {
    const game = decodeURIComponent(value);
    return isValidPublicGameSlug(game) ? game : undefined;
  } catch {
    return undefined;
  }
}
function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readJsonBody(request: Request): Promise<unknown> {
  const rawContentLength = request.headers.get("Content-Length");
  if (rawContentLength && /^\d+$/u.test(rawContentLength) && Number(rawContentLength) > MAX_EVENT_BODY_BYTES) throw new HttpError("request_too_large", 413);
  if (!request.body) throw new HttpError("invalid_json_body", 400);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    totalBytes += chunk.value.byteLength;
    if (totalBytes > MAX_EVENT_BODY_BYTES) {
      await reader.cancel();
      throw new HttpError("request_too_large", 413);
    }
    chunks.push(chunk.value);
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new HttpError("invalid_json_body", 400);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError("invalid_json_body", 400);
  }
}
class HttpError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code);
  }
}

function json(value: unknown, status = 200, headers: HeadersInit = {}): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", "application/json; charset=utf-8");
  responseHeaders.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(value), { status, headers: responseHeaders });
}

function createCorsHeaders(origin: string | null): Headers {
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  });
  if (origin) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}

function parseAllowedOrigins(value: string | undefined): Set<string> {
  const configured = (value || DEFAULT_ALLOWED_ORIGIN).split(",").map((origin) => origin.trim()).filter((origin) => origin && origin !== "*");
  return new Set(configured);
}

function resultChanges(result: D1Result): number {
  return Number(result.meta?.changes ?? result.meta?.rows_written ?? 0);
}

function normalizeNotificationStatus(value: unknown): UpdateReminderNotificationStatus {
  return value === "pending" || value === "sent" || value === "failed" ? value : "none";
}
function nullableTimestamp(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function safeCounter(value: number | undefined): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}
