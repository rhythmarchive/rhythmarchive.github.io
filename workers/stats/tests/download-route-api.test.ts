import assert from "node:assert/strict";
import test from "node:test";
import { handleRequest, MAX_EVENT_BODY_BYTES, type D1Database, type Env } from "../src/core.js";

const origin = "https://rhythmarchive.github.io";
const path = "https://api.test/v1/download-route";
const now = Date.parse("2026-12-01T08:30:00Z");
const max = 300 * 2 ** 20;

function post(bytes: number, country?: string, signal?: AbortSignal): Request {
  const request = new Request(path, {
    method: "POST", body: JSON.stringify({ bytes }),
    ...(signal ? { signal } : {}),
    headers: { Origin: origin, "Content-Type": "text/plain;charset=UTF-8", "CF-Connecting-IP": "192.0.2.10" },
  });
  if (country !== undefined) Object.defineProperty(request, "cf", { value: { country } });
  return request;
}

function database(calls: unknown[][], result: () => unknown): D1Database {
  return {
    prepare() {
      const values: unknown[] = [];
      calls.push(values);
      return {
        bind(...args) { values.push(...args); return this; },
        async first<T>() { return result() as T | null; },
        async all() { throw Error("unexpected read"); },
        async run() { throw Error("unexpected write"); },
      };
    },
    async batch() { throw Error("unexpected batch"); },
  };
}

function fixture(grant: () => unknown = () => ({ granted: 1 })) {
  const limits: unknown[][] = [], reservations: unknown[][] = [], keys: string[] = [];
  const env: Env = {
    AUTO_ROS_ROUTING: "true",
    OPERATOR_ROS: { async snapshot() { throw Error("only scheduled jobs may call the operator"); } },
    DB: database(limits, () => ({ window_started_at: now, request_count: limits.length })),
    INFRASTRUCTURE_DB: database(reservations, grant),
    RATE_LIMITER: { async limit({ key }) { keys.push(key); return { success: true }; } },
  };
  const send = (request: Request) => handleRequest(request, env, { now: () => now });
  return { send, env, limits, reservations, keys };
}

async function expectLine(response: Response, line: "ros" | "r2") {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.deepEqual(await response.json(), { line });
}

test("download routing requires an allowed origin and POST, and permits the site preflight", async () => {
  const { send, limits, reservations } = fixture();
  const preflight = await send(new Request(path, { method: "OPTIONS", headers: { Origin: origin } }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), origin);
  assert.match(preflight.headers.get("Access-Control-Allow-Methods")!, /POST/);
  const get = await send(new Request(path, { headers: { Origin: origin } }));
  assert.equal(get.status, 405);
  assert.equal(get.headers.get("Allow"), "POST");
  for (const site of ["", "null", origin + ".example"]) {
    const request = post(1, "CN");
    if (site) request.headers.set("Origin", site);
    else request.headers.delete("Origin");
    const response = await send(request);
    assert.equal(response.status, 403);
    assert.equal(response.headers.has("Access-Control-Allow-Origin"), false);
  }
  assert.deepEqual([limits, reservations], [[], []]);
});

test("only the bounded integer byte count is accepted, before any D1 operation", async () => {
  const { send, limits, reservations } = fixture();
  const request = (body: string, suffix = "") => Object.assign(new Request(path + suffix, {
    method: "POST", headers: { Origin: origin }, body,
  }), { cf: { country: "CN" } });
  for (const body of ["", "{", "null", "[]", "{}", '{"bytes":1e999}', '{"bytes":1,"visitorId":"ignored"}',
    '{"bytes":1,"country":"CN"}', ...[0, -1, 1.5, max + 1, "1", true, null, [1]].map(bytes => JSON.stringify({ bytes }))]) {
    assert.equal((await send(request(body))).status, 400, body);
  }
  assert.equal((await send(request('{"bytes":1}', "?visitorId=ignored"))).status, 400);
  const declared = post(1, "CN");
  declared.headers.set("Content-Length", String(MAX_EVENT_BODY_BYTES + 1));
  assert.equal((await send(declared)).status, 413);
  assert.equal((await send(request('{"bytes":1}'.padEnd(MAX_EVENT_BODY_BYTES + 1)))).status, 413);
  assert.deepEqual([limits, reservations], [[], []]);
});

test("untrusted country headers, other regions and disabled routing skip both databases", async () => {
  const { send, env, limits, reservations, keys } = fixture();
  for (const country of [undefined, "XX", "HK", "TW", "US", "cn", "CN "]) {
    const request = post(1024, country);
    request.headers.set("CF-IPCountry", "CN");
    await expectLine(await send(request), "r2");
  }
  for (const flag of ["false", "1", "TRUE", "true "]) {
    env.AUTO_ROS_ROUTING = flag;
    await expectLine(await send(post(1, "CN")), "r2");
  }
  delete env.AUTO_ROS_ROUTING;
  await expectLine(await send(post(1, "CN")), "r2");
  assert.deepEqual([keys, limits, reservations], [[], [], []]);
});

test("a trusted CN request needs an explicit reservation and exposes only its line", async () => {
  const { send, keys, limits, reservations } = fixture();
  for (const bytes of [1, max]) {
    const request = post(bytes, "CN");
    request.headers.set("CF-IPCountry", "US");
    await expectLine(await send(request), "ros");
    assert.ok(reservations.at(-1)?.includes(bytes));
  }
  assert.equal(reservations.length, 2);
  assert.equal(limits.length, 2);
  assert.equal(keys.length, 2);
  assert.match(keys[0]!, /^download-route:[a-f0-9]{64}$/);
  assert.equal(limits[0]![1], "download-route");
  assert.doesNotMatch(JSON.stringify([limits, reservations]), /192\.0\.2\.10|CN/);
  for (const grant of [() => null, () => { throw Error("budget unavailable"); }]) {
    await expectLine(await fixture(grant).send(post(1, "CN")), "r2");
  }
});

test("native and durable limits reject before reserving bytes", async () => {
  for (const native of [true, false]) {
    const { send, env, limits, reservations } = fixture();
    if (native) env.RATE_LIMITER = { async limit() { return { success: false }; } };
    else env.DB = database(limits, () => ({ window_started_at: now - 3000, request_count: 61 }));
    const response = await send(post(1, "CN"));
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("Retry-After"), native ? "60" : "57");
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(limits.length, native ? 0 : 1);
    assert.deepEqual(reservations, []);
  }
});

test("budget validity is checked against the time after the durable limit returns", async () => {
  const { env, limits, reservations } = fixture();
  let clock = now;
  env.DB = database(limits, () => {
    clock += 150;
    return { window_started_at: now, request_count: 1 };
  });
  const response = await handleRequest(post(128, "CN"), env, { now: () => clock });
  await expectLine(response, "ros");
  assert.equal(limits.length, 1);
  assert.deepEqual(reservations, [[128, now + 150, now + 150, 128]]);
});

test("cancellation before or during rate limiting skips the reservation", async () => {
  for (const before of [true, false]) {
    const { env, send, limits, reservations } = fixture();
    const controller = new AbortController();
    const request = post(128, "CN", controller.signal);
    if (before) controller.abort();
    env.DB = database(limits, () => {
      controller.abort();
      return { window_started_at: now, request_count: 1 };
    });
    await expectLine(await send(request), "r2");
    if (!before) assert.equal(limits.length, 1);
    assert.deepEqual(reservations, []);
  }
});

test("missing bindings and failed request guards cannot grant ROS traffic", async () => {
  const { send, env, limits, reservations } = fixture();
  delete env.INFRASTRUCTURE_DB;
  await expectLine(await send(post(1, "CN")), "r2");
  assert.equal(limits.length, 0);
  env.INFRASTRUCTURE_DB = database(reservations, () => ({ granted: 1 }));
  const operator = env.OPERATOR_ROS!;
  delete env.OPERATOR_ROS;
  await expectLine(await send(post(1, "CN")), "r2");
  assert.equal(limits.length, 0);
  env.OPERATOR_ROS = operator;
  delete env.DB;
  await expectLine(await send(post(1, "CN")), "r2");
  env.DB = database(limits, () => { throw Error("limits unavailable"); });
  await expectLine(await send(post(1, "CN")), "r2");
  env.RATE_LIMITER = { async limit() { throw Error("limiter unavailable"); } };
  await expectLine(await send(post(1, "CN")), "r2");
  assert.deepEqual(reservations, []);
});
