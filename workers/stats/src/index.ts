import { D1StatsStore, handleRequest, processPendingUpdateReminderNotifications, siteDateKey } from "./core.js";
import { handleOperationsRequest, processDailyOperations, type OperationsEnv } from './daily-operations.js';
import type { RankingCache } from "./ranking-cache.js";
import { refreshDownloadBudget } from './download-budget.js';
import { processResourceReports } from "./resource-reports.js";

type WorkerExecutionContext = {
  waitUntil(promise: Promise<unknown>): void;
};

export default {
  async fetch(request: Request, env: OperationsEnv & { SOURCE_URL?: string }, ctx: WorkerExecutionContext): Promise<Response> {
    let response: Response;
    if (new URL(request.url).pathname.startsWith('/v1/admin/operations')) {
      response = await handleOperationsRequest(request, env);
    } else {
      let rankingCache: RankingCache | undefined;
      try { rankingCache = (globalThis.caches as (CacheStorage & { default?: RankingCache }) | undefined)?.default; }
      catch { /* Cache API availability must not affect statistics or limiting. */ }
      response = await handleRequest(request, env, { ...(rankingCache ? { rankingCache } : {}), waitUntil: (promise) => ctx.waitUntil(promise) });
    }
    if (env.SOURCE_URL) response.headers.append("Link", `<${env.SOURCE_URL}>; rel="related"; title="Corresponding Source (AGPL-3.0-only)"`);
    return response;
  },
  scheduled(controller: { scheduledTime?: number }, env: OperationsEnv, ctx: WorkerExecutionContext): void {
    const nowMs = controller.scheduledTime ?? Date.now();
    const tasks: Promise<unknown>[] = [processPendingUpdateReminderNotifications(env), processResourceReports(env), processDailyOperations(env, nowMs)];
    // Report a failed safety pause to Cron without cancelling the other jobs.
    if (Math.floor(nowMs / 60_000) % 30 === 0) ctx.waitUntil(refreshDownloadBudget(env, nowMs, Date.now));
    if (env.DB) tasks.push(new D1StatsStore(env.DB).cleanup(nowMs, siteDateKey(nowMs, env.SITE_TIME_ZONE || "Asia/Shanghai")));
    ctx.waitUntil(Promise.allSettled(tasks).then(() => undefined));
  },
};
