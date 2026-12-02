import { createServer } from "node:http";
import { setTimeout } from "node:timers/promises";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  "site-port": { type: "string", default: "4321" },
  port: { type: "string", default: "4322" },
  scenario: { type: "string", default: "mixed" },
  "delay-ms": { type: "string", default: "900" },
} });

const sitePort = integerOption("site-port", 1, 65535);
const port = integerOption("port", 1, 65535);
const delay = integerOption("delay-ms", 0, 30000);
const { scenario } = values;
if (!["mixed", "normal", "fail-once", "failure"].includes(scenario)) throw new Error("Unknown Stats mock scenario");

const host = "127.0.0.1";
const siteOrigin = `http://${host}:${sitePort}`;
const mockOrigin = `http://${host}:${port}`;
const resourceIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const site = { totalVisits: 125384, todayVisits: 268, totalDownloads: 6241 };
let failedBatch = false;

function integerOption(name, min, max) {
  const raw = values[name];
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < min || value > max) throw new Error(`Invalid --${name}`);
  return value;
}

function resourceStats(id) {
  const seed = Number.parseInt(id.slice(-8), 16);
  if (scenario === "mixed") {
    if (seed % 8 === 0) return { views: 0, downloads: 0 };
    if (seed % 8 === 1) return { views: Number.MAX_SAFE_INTEGER, downloads: 6710 };
    if (seed % 8 === 2) return undefined;
  }
  return { views: 20 + seed % 14800, downloads: seed % 67 };
}

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 8192) throw new Error("Request body too large");
  }
  return JSON.parse(body);
}

const server = createServer(async (request, response) => {
  function json(status, body) {
    response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.end(JSON.stringify(body));
  }

  if (request.headers.origin !== siteOrigin) return json(403, { error: "local_site_origin_required" });
  response.setHeader("Access-Control-Allow-Origin", siteOrigin);
  response.setHeader("Vary", "Origin");
  const path = new URL(request.url, mockOrigin).pathname;
  if (!["/v1/resources/stats", "/v1/events", "/v1/site/stats"].includes(path)) {
    return json(404, { error: "mock_route_not_found" });
  }
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type" });
    return response.end();
  }

  try {
    if (path === "/v1/site/stats" && request.method === "GET") return json(200, site);
    if (path === "/v1/events" && request.method === "POST") {
      const event = await readJson(request);
      // Acknowledge local tracking calls without recording or forwarding them.
      if (event.type === "site_visit") return json(200, { ok: true, site });
      const resource = resourceIdPattern.test(event.resourceId) ? resourceStats(event.resourceId) : undefined;
      return json(200, { ok: true, ...(resource && { resource: { resourceId: event.resourceId, ...resource } }) });
    }
    if (path === "/v1/resources/stats" && request.method === "POST") {
      const { resourceIds } = await readJson(request);
      if (!Array.isArray(resourceIds) || resourceIds.length < 1 || resourceIds.length > 100 ||
          !resourceIds.every((id) => typeof id === "string" && resourceIdPattern.test(id))) {
        return json(400, { error: "invalid_resource_ids" });
      }
      const fail = scenario === "failure" || (scenario === "fail-once" && !failedBatch);
      failedBatch = true;
      await setTimeout(delay);
      if (fail) return json(503, { error: "mock_stats_unavailable" });
      const stats = Object.fromEntries(resourceIds.flatMap((id) => {
        const value = resourceStats(id);
        return value ? [[id, value]] : [];
      }));
      return json(200, { stats });
    }
    return json(405, { error: "method_not_allowed" });
  } catch {
    return json(400, { error: "invalid_mock_request" });
  }
});

server.listen(port, host, () => {
  console.log(`Local Stats mock: ${mockOrigin} (${scenario}, ${delay} ms batch delay)`);
  console.log(`Set PUBLIC_STATS_API_URL=${mockOrigin} for the Astro dev server at ${siteOrigin}.`);
});
