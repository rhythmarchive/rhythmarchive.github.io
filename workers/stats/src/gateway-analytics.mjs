export async function cloudflareApi(path, body, token, fetchImpl = fetch, signal = AbortSignal.timeout(15000)) {
  const r = await fetchImpl("https://api.cloudflare.com/client/v4" + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    signal,
    headers: {
      authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!r.ok) throw Error("HTTP " + r.status);
  const j = await r.json();
  if (j.errors?.length || j.success === false)
    throw Error(
      "API " +
        (j.errors?.[0]?.extensions?.code ?? j.errors?.[0]?.code ?? (/permission|authorized|access/i.test(j.errors?.[0]?.message??"") ? "access denied" : /unknown|field|argument/i.test(j.errors?.[0]?.message??"") ? "query field" : "rejected")),
    );
  return j;
}

export async function gatewayZone(token, fetchImpl = fetch, signal = AbortSignal.timeout(15000)) {
  const zone = (await cloudflareApi("/zones?name=rhythmarchive.top", undefined, token, fetchImpl, signal)).result?.[0];
  if (!/^[a-f0-9]{32}$/.test(zone?.id ?? "")) throw Error("zone unavailable");
  return zone.id;
}

export function gatewayWindow(day) {
  const start = new Date(day + "T00:00:00+08:00").toISOString();
  return { day, start, endExclusive: new Date(Date.parse(start) + 86400000).toISOString() };
}

export async function gatewayTraffic(zoneId, token, day, groupByHour, fetchImpl = fetch, signal = AbortSignal.timeout(15000)) {
  const { start: gatewayStart, endExclusive: gatewayEnd } = gatewayWindow(day);
  const query = `{viewer{zones(filter:{zoneTag:"${zoneId}"}){rows:httpRequestsAdaptiveGroups(limit:500,filter:{datetime_geq:"${gatewayStart}",datetime_lt:"${gatewayEnd}",clientRequestHTTPHost:"dl.rhythmarchive.top",requestSource:"eyeball"}){count dimensions{edgeResponseStatus${groupByHour ? " datetimeHour" : ""}} sum{edgeResponseBytes}}}}}`;
  const result = await cloudflareApi("/graphql", { query }, token, fetchImpl, signal);
  const rows = result.data?.viewer?.zones?.[0]?.rows;
  return summarizeGateway(rows, day, "zone-graphql", groupByHour);
}

/** @param {"zone-graphql" | "account-sql"} source */
export function summarizeGateway(rows, day, source, groupByHour) {
  const { start: gatewayStart, endExclusive: gatewayEnd } = gatewayWindow(day);
  if (!Array.isArray(rows) || !rows.length || rows.length >= 500) throw Error("missing or truncated gateway samples");
  const counts = { total: 0, limited: 0, clientErrors: 0, serverErrors: 0 };
  /** @type {Record<string, number>} */
  const statuses = {};
  /** @type {Record<string, number>} */
  const hours = {};
  let bytes = 0;
  const counter = value => {
    if (!Number.isSafeInteger(value) || value < 0) throw Error("missing counter");
    return value;
  };
  for (const { count, dimensions, sum } of rows) {
    const status = counter(dimensions.edgeResponseStatus);
    if (status !== 0 && (status < 100 || status > 599)) throw Error("invalid HTTP status");
    const requests = counter(count);
    statuses[status] = (statuses[status] ?? 0) + requests;
    bytes += counter(sum.edgeResponseBytes);
    counts.total += requests;
    if (status === 429) counts.limited += requests;
    else if (status >= 400 && status < 500) counts.clientErrors += requests;
    else if (status >= 500 && status < 600) {
      counts.serverErrors += requests;
      if (groupByHour) {
        const hour = dimensions.datetimeHour;
        if (!(Date.parse(hour) >= Date.parse(gatewayStart) && Date.parse(hour) < Date.parse(gatewayEnd)))
          throw Error("invalid gateway hour");
        hours[hour] = (hours[hour] ?? 0) + requests;
      }
    }
  }
  return {
    gatewayDownlinkBytes: bytes, gatewayRequests: counts,
    gatewayWindow: /** @type {const} */ ({ day, start: gatewayStart, endExclusive: gatewayEnd, source,
      ...(source === "zone-graphql" ? { requestSource: "eyeball" } : {}), statusCounts: statuses, hourlyServerErrors: groupByHour ? hours : null }),
  };
}
