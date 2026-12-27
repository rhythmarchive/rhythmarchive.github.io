import assert from 'node:assert/strict';
import { Database } from './operations-db.js';
import test from 'node:test';
import { beijingDate, previousDate, collectReport, renderReport, runVersionMonitor, prepareReport, rebuildRejectedReport, queueReportVerification, sendReport, processDailyOperations, handleOperationsRequest, type OperationsEnv } from '../src/daily-operations.js';
import { parseSource, queryVersions, verification, changeKind, VERSION_SOURCES, type Source, type Observation } from '../src/version-sources.js';
import { PUBLIC_GAME_SLUGS } from '../src/public-resource-registry.js';
import { infrastructure, saveSample } from '../src/infrastructure.js';

const now = Date.parse('2026-10-27T00:30:00Z');
const day = '2026-10-26';
const source = VERSION_SOURCES.find(x => x.id === 'phigros:apple:us')!;
const isAppleLookupFor = (input: RequestInfo | URL, app: Source): boolean => {
  const url = new URL(String(input)), expected = new URL(app.url);
  return url.origin === expected.origin && url.searchParams.get('country') === expected.searchParams.get('country') &&
    Boolean(url.searchParams.get('id')?.split(',').includes(expected.searchParams.get('id')!));
};
const observation = (v = '4.0.1'): Observation => parseSource(source, JSON.stringify({results: [{bundleId: source.identity,
  version: v, currentVersionReleaseDate: '2026-10-21T00:00:00Z', releaseNotes: '新增两首歌曲', trackViewUrl: 'https://apps.apple.com/us/app/id1454809109'}]}), now);
const siteGames = PUBLIC_GAME_SLUGS.map(slug => ({slug, displayName: slug, contentVersion: '1.0.0', count: 20,
  lastUpdatedAt: new Date(now - 2 * 86_400_000).toISOString(), categories: [{slug: 'jacket', label: '曲绘', count: 20}]}));
const website = async () => Response.json(siteGames);
const envFor = (DB: Database): OperationsEnv => ({DB, DAILY_REPORT_ENABLED: 'true', VERSION_MONITOR_ENABLED: 'true',
  RESEND_API_KEY: 'test-secret', RESOURCE_REPORT_EMAIL_TO: 'owner@example.test', UPDATE_REMINDER_ADMIN_TOKEN: 'test-admin'});

test('Beijing boundaries and previous day use UTC+8, not host clock', () => {
  assert.equal(beijingDate(Date.parse('2026-10-26T16:00:00Z')), '2026-10-27');
  assert.equal(previousDate(now), day);
});
test('authenticated report preview renders the same snapshot in text and JSON without writes', async () => {
  const db = new Database(), env = envFor(db);
  const url = 'https://api.rhythmarchive.top/v1/admin/operations/reports/' + day;
  const auth = { Authorization: 'Bearer test-admin' };
  const data = await handleOperationsRequest(new Request(url, { headers: auth }), env, now, website);
  const preview = await handleOperationsRequest(new Request(url, { headers: { ...auth, Accept: 'text/plain' } }), env, now, website);
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get('Content-Type') ?? '', /^text\/plain/);
  const body = await preview.text();
  const json = body.split('\nBEGIN_RHYTHM_ARCHIVE_REPORT_JSON\n')[1]!.split('\nEND_RHYTHM_ARCHIVE_REPORT_JSON')[0]!;
  assert.deepEqual(JSON.parse(json), (await data.json() as { report: unknown }).report);
  assert.ok(db.queries.every(sql => /^SELECT|^WITH/.test(sql)));
  assert.equal((await handleOperationsRequest(new Request(url, { headers: { Accept: 'text/plain' } }), env, now, website)).status, 401);
});

test('Arcaea direct-channel suffix is kept when checking version regressions', () => {
  const previous = { ...observation(), version: '7.3.1c' };
  assert.equal(changeKind(previous, { ...previous, version: '7.3.0c' }), 'regression');
  assert.equal(changeKind(previous, { ...previous, version: '7.3.0' }), 'version');
});

test('gateway reporting selects the Beijing day and keeps missing windows distinct', async () => {
  const db = new Database();
  const utcDay = new Date().toISOString().slice(0, 10);
  const next = Date.parse(utcDay + 'T16:00:00Z'), end = new Date(next - 86_400_000).toISOString();
  const start = new Date(next - 2 * 86_400_000).toISOString();
  const day = beijingDate(Date.parse(start));
  const oldAt = day + 'T23:38:00.000Z', newAt = utcDay + 'T23:38:00.000Z';
  const base = { workers: 10, d1: null, d1Bytes: null, ops: null, bucket: null, gbMonth: null, lastInvoice: null };
  const old = { ...base, day, observedAt: oldAt, errors: {}, gatewayDownlinkBytes: 10,
    gatewayRequests: { total: 6, limited: 0, clientErrors: 0, serverErrors: 2 },
    gatewayWindow: { day, start, endExclusive: end,
      source: 'zone-graphql', requestSource: 'eyeball', statusCounts: { 0: 1, 200: 3, 503: 2 }, hourlyServerErrors: { [day + 'T09:00:00Z']: 2 } } };
  const newer = { ...base, day: utcDay, observedAt: newAt, errors: { gateway: 'HTTP 403' },
    gatewayWindow: { day: utcDay, start: old.gatewayWindow.endExclusive, endExclusive: new Date(next).toISOString(),
      source: null, statusCounts: null, hourlyServerErrors: null } };
  assert.equal(await saveSample(db, JSON.stringify(old), Date.parse(oldAt)), true);
  assert.equal(await saveSample(db, JSON.stringify(newer), Date.parse(newAt)), true);
  const unavailable = { state: 'unavailable' as const, observedAt: newAt };
  const aligned = await infrastructure(db, Date.parse(newAt), unavailable, day);
  assert.deepEqual(aligned.r2.gatewayWindow, old.gatewayWindow);
  assert.equal(aligned.r2.gatewayRequests?.serverErrors, 2);
  assert.equal(aligned.collectionErrors.gateway, undefined);
  const missing = await infrastructure(db, Date.parse(newAt), unavailable, newer.day);
  assert.equal(missing.r2.gatewayRequests, null);
  assert.equal(missing.collectionErrors.gateway, 'HTTP 403');
});
test('08:30 report backfills a late gateway snapshot once and never sends a preview', async () => {
  const db = new Database(), now = Date.parse('2026-12-13T00:30:00Z'), day = previousDate(now);
  const observedAt = '2026-12-12T23:38:00.000Z';
  const window = { day, start: '2026-12-11T16:00:00.000Z', endExclusive: '2026-12-12T16:00:00.000Z',
    source: 'zone-graphql', requestSource: 'eyeball', statusCounts: { 200: 6 }, hourlyServerErrors: {} };
  const sample = { day, observedAt, errors: {}, ops: null, bucket: null, gatewayWindow: window,
    gatewayDownlinkBytes: 123, gatewayRequests: { total: 6, limited: 0, clientErrors: 0, serverErrors: 0 } };
  const ros = { state: 'unavailable' as const, observedAt };
  const preview = () => infrastructure(db, now, ros, day);
  assert.equal((await preview()).collectionErrors.gateway, '未采集');
  db.failOn = 'FROM infrastructure_samples';
  assert.equal((await preview()).collectionErrors.gateway, '采集失败');
  db.failOn = '';
  const late = { ...window, day: '2026-12-11', start: '2026-12-10T16:00:00.000Z', endExclusive: window.start };
  assert.ok(await saveSample(db, JSON.stringify({ ...sample, gatewayWindow: late }), Date.parse(observedAt)));
  assert.equal((await preview()).collectionErrors.gateway, '窗口不符');
  const calls: string[] = [], signals: (AbortSignal | null | undefined)[] = [];
  let fail = false, query = '';
  const upstream: typeof fetch = async (url, init) => {
    calls.push(String(url));
    signals.push(init?.signal);
    if (String(url).includes('/zones?')) return Response.json({ result: [{ id: 'a'.repeat(32) }] });
    query = JSON.parse(String(init?.body)).query;
    if (fail) return new Response(null, { status: 503 });
    const rows = [{ count: 7, dimensions: { edgeResponseStatus: 200 }, sum: { edgeResponseBytes: 321 } }];
    return Response.json({ data: { viewer: { zones: [{ rows }] } } });
  };
  const backfill = () => infrastructure(db, now, ros, day, undefined, 'fixture', upstream);
  const result = await backfill();
  assert.equal(result.r2.gatewayRequests?.total, 7);
  assert.equal(result.r2.gatewayDownlinkBytes, 321);
  assert.equal(result.collectionErrors.gateway, undefined);
  assert.ok(signals[0] && signals[0] === signals[1]);
  assert.equal(calls.length, 2);
  assert.match(query, /requestSource:"eyeball"/);
  assert.ok(query.includes(window.start) && query.includes(window.endExclusive));
  fail = true;
  const report = await collectReport(db, day, now, upstream, { snapshot: async () => ros }, db, 'fixture');
  assert.equal(report.infrastructure?.r2.gatewayRequests, null);
  assert.equal(report.infrastructure?.r2.gatewayDownlinkBytes, null);
  assert.match(renderReport(report), /下载网关请求：未知/);
  assert.match(renderReport(report), /补采失败/);
  assert.equal(calls.filter(url => url.endsWith('/graphql')).length, 2);
  assert.ok(calls.every(url => !url.includes('resend.com')));
  const replace = (gatewayWindow: unknown) => db.sqlite.prepare('UPDATE infrastructure_samples SET payload=?')
    .run(JSON.stringify({ ...sample, gatewayWindow }));
  const prior = calls.length;
  for (const source of ['zone-graphql', 'account-sql']) {
    replace({ ...window, source, requestSource: undefined });
    assert.equal((await backfill()).r2.gatewayRequests?.total, 6);
  }
  assert.equal(calls.length, prior);
  replace({ ...window, requestSource: 'worker' });
  assert.equal((await preview()).collectionErrors.gateway, '来源不符');
  assert.equal((await infrastructure(db, now, ros, late.day, undefined, 'fixture', upstream)).r2.gatewayRequests, null);
  assert.equal(calls.length, prior);
  replace(undefined);
  assert.equal((await preview()).r2.gatewayRequests, null);
  replace({ ...window, start: late.start });
  assert.equal((await preview()).collectionErrors.gateway, '窗口不符');
  replace(window);
  const before = calls.length;
  assert.equal((await backfill()).r2.gatewayRequests?.total, 6);
  assert.equal(calls.length, before);
});

test('strict platform identity, mirror date semantics, and announcements without version', () => {
  assert.throws(() => parseSource(source, '{"results":[{"bundleId":"other","version":"9.9"}]}', now), /identity/);
  const mirror = VERSION_SOURCES.find(x => x.id === 'arcaea:616:arcaea-c')!;
  const value = parseSource(mirror, JSON.stringify([{packageName: mirror.identity, variants: [{slug:'arcaea-c', release:{version:'7.0.260c',publishedAt:'2026-10-12T00:00:00Z'}}]}]), now);
  assert.equal(value.dateMeaning, 'mirror-indexed'); assert.equal(verification(value, [value]).status, 'unverified');
  const steam = VERSION_SOURCES.find(x => x.adapter === 'steam')!;
  const news = parseSource(steam, '<rss><channel><link><![CDATA[https://store.steampowered.com/news/app/3971950/]]></link><item><title>New song pack</title><description>New tracks</description><link><![CDATA[https://store.steampowered.com/news/app/3971950/view/123]]></link><pubDate>Thu, 22 Oct 2026 08:26:59 +0000</pubDate></item></channel></rss>', now);
  assert.equal(news.releaseId, '123'); assert.equal(news.version, null); assert.equal(news.dateMeaning, 'announcement');
});
test('TapTap reference table and verified public Hykb markup parse without executing scripts', () => {
  const tap = VERSION_SOURCES.find(x => x.id === 'phigros:taptap')!;
  const values = [{identifier:1,apk_whats_new:2},tap.identity,{version_label:3,update_date:4,whatsnew:5},'4.0.1.2 (160)',1792560780,{text:6},'<div>新增歌曲</div>'];
  const parsed = parseSource(tap, `<script type="application/json" id="__NUXT_DATA__">${JSON.stringify(values)}</script>`, now);
  assert.equal(parsed.version,'4.0.1.2'); assert.equal(parsed.notes,'新增歌曲');
  const hykb = VERSION_SOURCES.find(x => x.id === 'phigros:hykb')!;
  const value = parseSource(hykb, '<title>Phigros_最新消息</title><div class="game-log js_text"><div class="sp-head">版本  4.0.1.2 2026-10-21</div>新增曲目<br/>修复</div>', now);
  assert.equal(value.version,'4.0.1.2'); assert.equal(value.publishedAt,'2026-10-20T16:00:00.000Z');
});

test('Steam official RSS checks app and announcement links, decodes HTML and selects newest by date', () => {
  const steam = VERSION_SOURCES.find(x => x.adapter === 'steam')!;
  const item = (id: string, title: string, date: string) => `<item><title>${title}</title><description>&lt;p&gt;Tracks &amp;amp; fixes&lt;/p&gt;</description><link><![CDATA[https://store.steampowered.com/news/app/3971950/view/${id}]]></link><pubDate>${date}</pubDate></item>`;
  const channel = '<rss><channel><link><![CDATA[https://store.steampowered.com/news/app/3971950/]]></link>';
  const feed = channel + item('678513130127491163','In Falsus v1.0.7 Patch Notes','Thu, 22 Oct 2026 07:23:07 +0000') +
    item('672882996184877724','CHUNITHM Collaboration &#45; New Songs!','Thu, 22 Oct 2026 08:26:59 +0000') + '</channel></rss>';
  const news = parseSource(steam,feed,now);
  assert.equal(news.releaseId,'672882996184877724'); assert.equal(news.version,null);
  assert.equal(news.publishedAt,'2026-10-22T08:26:59.000Z'); assert.equal(news.dateMeaning,'announcement');
  assert.match(news.notes,/CHUNITHM Collaboration - New Songs! Tracks & fixes/); assert.doesNotMatch(news.notes,/<p>/);
  const patch = parseSource(steam,channel + item('678513130127491163','In Falsus v1.0.7 Patch Notes','Thu, 22 Oct 2026 07:23:07 +0000') + '</channel></rss>',now);
  assert.equal(patch.version,'1.0.7'); assert.equal(patch.dateMeaning,'announcement');
  assert.throws(()=>parseSource(steam,feed.replaceAll('/app/3971950/','/app/123/'),now),/app_identity_missing/);
  assert.throws(()=>parseSource(steam,feed.replaceAll('/view/','/view/../'),now),/official_news_missing/);
  assert.throws(()=>parseSource(steam,channel + '</channel></rss>',now),/official_news_missing/);
  assert.throws(()=>parseSource(steam,'<!DOCTYPE rss>' + feed,now),/app_identity_missing/);
});

test('Apple Lookup shares one bounded request per country and never maps another app as success', async () => {
  const apps = VERSION_SOURCES.filter(x => x.adapter === 'apple'), urls: string[] = [];
  const observations = await queryVersions(now,async input => {
    const url = new URL(String(input)); urls.push(url.href);
    assert.equal(url.searchParams.get('entity'),'software');
    const group = apps.filter(app => new URL(app.url).searchParams.get('country') === url.searchParams.get('country'));
    assert.equal(url.searchParams.get('id')?.split(',').length,group.length);
    return Response.json({results:group.filter(app => app.id !== 'phigros:apple:us').map(app => ({bundleId:app.identity,version:'1.2.3'}))});
  },apps);
  assert.equal(urls.length,2); assert.equal(observations.length,10);
  assert.equal(observations.find(x => x.sourceId === 'phigros:apple:us')?.error,'app_identity_missing');
  assert.equal(observations.filter(x => x.status === 'ok').length,9);
  assert(!VERSION_SOURCES.some(x => x.id.endsWith(':google')));
});

test('download anomalies resolve outside rankings, share shards, and retain IDs and links when metadata fails', async () => {
  const db = new Database(), start = Date.parse('2026-10-26T00:00:00+08:00');
  const ranked = '019f0000-0000-7000-8000-000000000001';
  const failed = '019f0000-0000-7000-8000-000000000081';
  const missing = '019f0000-0000-7000-8000-000000000002';
  db.sqlite.prepare('INSERT INTO resource_daily_stats VALUES(?,?,1,0,0)').run(ranked,day);
  for (const id of [failed,missing]) db.sqlite.prepare("INSERT INTO resource_reports(id,resource_id,kind,created_at,due_at,expires_at) VALUES(?,?,'network',?,0,?)").run(id,id,start,now+86_400_000);
  const urls: string[] = [];
  const upstream = async (input: RequestInfo | URL) => {
    const url = String(input); urls.push(url);
    if (url.endsWith('/01.json')) return Response.json([
      {resourceId:ranked,displayTitle:'Ranked',game:'Phigros',categoryLabel:'曲绘'},
      {resourceId:failed,displayTitle:'Failed resource',game:'Phigros',categoryLabel:'剧情 CG'},
    ]);
    if (url.endsWith('/02.json')) return new Response('',{status:503});
    return website();
  };
  const report = await collectReport(db,day,now,upstream), text = renderReport(report);
  assert.equal(urls.filter(url => url.includes('/ranking/')).length,2);
  assert.equal(report.downloadFailures?.find(row => row.resource_id === failed)?.title,'Failed resource');
  assert.match(text,/Failed resource \| Phigros \| 剧情 CG \| network/);
  assert(text.includes(`ID ${failed} | https://rhythmarchive.github.io/r/${failed}/`));
  assert(text.includes(`ID ${missing} | https://rhythmarchive.github.io/r/${missing}/`));
  assert(report.issues.some(issue => issue.includes('资源名称分片 02 查询失败')));
  assert(!urls.some(url => /catalog|search/i.test(url)));
});
test('query isolation, shared URL only fetched once, oversized and malformed bodies fail closed', async () => {
  const sources = VERSION_SOURCES.filter(x => x.adapter === 'mirror616'); let calls = 0;
  const result = await queryVersions(now, async () => {calls++; return new Response('not-json');}, sources);
  assert.equal(calls,1); assert.equal(result.length,sources.length); assert(result.every(x => x.status === 'unavailable'));
  const huge = await queryVersions(now, async () => new Response('x'.repeat(800 * 1024)), [source]);
  assert.equal(huge[0]?.error,'body_too_large');
  const goodAndBad = await queryVersions(now, async url => String(url).includes('itunes') ? Response.json({results:[{bundleId:source.identity,version:'4.0.1'}]}) : new Response('blocked',{status:403}), [source, sources[0]!]);
  assert.deepEqual(goodAndBad.map(x => x.status),['ok','unavailable']);
});
test('cross verification never merges channels or accepts mirror alone; detects regression and metadata', () => {
  const a = observation(), b = {...a, sourceId:'second',authority:'mirror' as const};
  assert.equal(verification(a,[a,b]).status,'multi-source');
  assert.equal(verification(a,[a,{...b,channel:'android-taptap-cn'}]).status,'single-source');
  assert.equal(verification(a,[a,{...b,version:'4.0.2'}]).status,'conflict');
  assert.equal(changeKind(a,{...a,notes:'revised'}),'metadata');
  assert.equal(changeKind(a,{...a,version:'4.0.0'}),'regression');
  assert.equal(changeKind({...a,version:'4.0'}, {...a,version:'4.0.0'}),'metadata');
});
test('first success baseline, next day change, failure preserves baseline, repeated day is no-op', async () => {
  const db = new Database(), env = envFor(db); let version = '4.0.1', failing = false, calls = 0;
  const upstream = async (url: RequestInfo | URL) => {
    calls++; if (failing || !isAppleLookupFor(url, source)) return new Response('',{status:503});
    return Response.json({results:[{bundleId:source.identity,version}]});
  };
  assert.equal(await runVersionMonitor(env,now,upstream),'complete');
  assert.equal(db.row('SELECT COUNT(*) AS n FROM version_changes').n,0);
  const n = calls; assert.equal(await runVersionMonitor(env,now,upstream),'already_claimed'); assert.equal(calls,n);
  version='4.0.2'; await runVersionMonitor(env,now+86_400_000,upstream);
  assert.equal(db.row('SELECT COUNT(*) AS n FROM version_changes').n,1);
  failing=true; await runVersionMonitor(env,now+2*86_400_000,upstream);
  assert.equal(JSON.parse(String(db.row('SELECT observation_json FROM version_source_state').observation_json)).version,'4.0.2');
  failing=false; version='4.0.1'; await runVersionMonitor(env,now+3*86_400_000,upstream);
  assert.equal(db.row("SELECT kind FROM version_changes WHERE run_date='2026-10-30'").kind,'regression');
  assert.equal(JSON.parse(String(db.row('SELECT observation_json FROM version_source_state').observation_json)).version,'4.0.2');
  version='4.0.2'; await runVersionMonitor(env,now+4*86_400_000,upstream);
  assert.equal(db.row("SELECT COUNT(*) AS n FROM version_changes WHERE run_date='2026-10-31'").n,0);
});
test('report queries real SQLite, full midnight boundaries, historical comparison and missing days', async () => {
  const db=new Database();
  db.sqlite.exec(`UPDATE site_totals SET total_visits=100;
    INSERT INTO site_daily VALUES('2026-10-26',20,0),('2026-10-25',10,0),('2026-10-19',5,0);
    INSERT INTO resource_stats VALUES('r1',100,40,0);
    INSERT INTO resource_daily_stats VALUES('r1','2026-10-26',10,4,0),('r1','2026-10-25',5,2,0),('r1','2026-10-19',2,1,0);`);
  const start=Date.parse('2026-10-26T00:00:00+08:00');
  for(const [i,time] of [start-1,start,start+86_400_000-1,start+86_400_000].entries())
    db.sqlite.prepare(`INSERT INTO resource_reports(id,resource_id,kind,description,created_at,due_at,expires_at) VALUES(?, 'r1','manual:other','private feedback',?,0,?)`).run(String(i),time,now+86_400_000);
  const report=await collectReport(db,day,now,website);
  assert.equal(report.feedback?.length,2); assert.equal(report.traffic?.length,8);
  assert.equal(report.traffic?.filter(x=>x.visits===null).length,5);
  assert.equal(report.website.games?.length,PUBLIC_GAME_SLUGS.length);
  const text=renderReport(report); assert.match(text,/网站 1.0.0/); assert.match(text,/环比 \+10 \(100.0%\)/);
  assert.match(text,/上周同日 \+15 \(300.0%\)/); assert.match(text,/无法确认是否有更新/);
  assert.match(text,/private feedback/); assert.match(text,/BEGIN_RHYTHM_ARCHIVE_REPORT_JSON/);
  assert.match(text,/https:\/\/rhythmarchive.github.io\/r\/r1\//);
  db.failOn='site_totals'; const partial=await collectReport(db,day,now,website);
  assert.equal(partial.totals,null); assert(partial.issues.some(x=>x.includes('累计统计查询失败')));
});
test('report freeze, concurrent claim, identical retry key/payload, separate reminder budget', async () => {
  const db=new Database(), env=envFor(db);
  await prepareReport(env,day,now,website);
  const original=db.row('SELECT email_json FROM daily_operations_reports').email_json;
  const requests: {key:string|null;body:unknown}[]=[];
  const resend=async (_url: RequestInfo | URL,init?: RequestInit) => {
    requests.push({key:new Headers(init?.headers).get('Idempotency-Key'),body:init?.body});
    return new Response('',{status:503});
  };
  const statuses=await Promise.all([sendReport(env,day,now,resend),sendReport(env,day,now,resend)]);
  assert(statuses.includes('retry')); assert.equal(requests.length,1);
  assert.equal(await sendReport(env,day,now+60_000,resend),'not_due');
  await prepareReport({...env,RESOURCE_REPORT_EMAIL_TO:'different@example.test'},day,now+1,website);
  assert.equal(db.row('SELECT email_json FROM daily_operations_reports').email_json,original);
  await sendReport(env,day,now+15*60_000,resend);
  await sendReport(env,day,now+30*60_000,resend);
  assert.deepEqual(requests[0],requests[1]); assert.equal(requests.length,3);
  assert.equal(db.row('SELECT status FROM daily_operations_reports').status,'needs_review');
  assert.equal(db.row('SELECT COALESCE(SUM(attempts),0) AS n FROM update_reminder_email_daily').n,0);
});
test('uncertain send cannot cross provider idempotency window; success cannot replay', async () => {
  const db=new Database(),env=envFor(db); await prepareReport(env,day,now,website);
  await sendReport(env,day,now,async()=>{throw new Error('network');});
  let calls=0; const resend=async()=>{calls++;return Response.json({id:'provider-id'});};
  assert.equal(await sendReport(env,day,now+23*3_600_000,resend),'not_due'); assert.equal(calls,0);
  assert.equal(db.row('SELECT last_error FROM daily_operations_reports').last_error,'idempotency_window_expired');
  const db2=new Database(),env2=envFor(db2);await prepareReport(env2,day,now,website);
  assert.equal(await sendReport(env2,day,now,resend),'sent');
  assert.equal(await sendReport(env2,day,now+1000,resend),'not_due');assert.equal(calls,1);
});
test('scheduler 08:00 monitor / 08:30 mail, failure isolation and no added work on normal ticks', async () => {
  const db=new Database(),env=envFor(db);let mails=0;
  const upstream=async(url: RequestInfo | URL)=>String(url).includes('game-index')?website():String(url).includes('resend')?(mails++,Response.json({id:'id'})):new Response('',{status:503});
  await processDailyOperations(env,Date.parse('2026-10-27T00:05:00Z'),upstream);assert.equal(db.queries.length,0);
  await processDailyOperations(env,Date.parse('2026-10-27T00:00:00Z'),upstream);assert.equal(mails,0);
  assert.equal(db.row('SELECT COUNT(*) AS n FROM version_source_state').n,0);
  await processDailyOperations(env,now,upstream);assert.equal(mails,1);
  await processDailyOperations(env,now+15*60_000,upstream);assert.equal(mails,1);
});
test('admin fails closed; preview does not write, send or expose data to anonymous requests', async () => {
  const db=new Database(),env=envFor(db),url='https://api.example/v1/admin/operations/reports/2026-10-26';
  assert.equal((await handleOperationsRequest(new Request(url),env,now,website)).status,401);
  const response=await handleOperationsRequest(new Request(url,{headers:{Authorization:'Bearer test-admin'}}),env,now,website);
  assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
  assert.equal(db.row('SELECT COUNT(*) AS n FROM daily_operations_reports').n,0);
  const publicTables=db.row('SELECT total_visits FROM site_totals');assert.equal(publicTables.total_visits,0);
});

test('resource totals survive absent visit row; ROS failures stay explicit without stopping report', async () => {
  const db=new Database();db.sqlite.exec(`INSERT INTO resource_daily_stats VALUES('r1','2026-10-26',12,3,0)`);
  const snapshot=await collectReport(db,day,now,website,{snapshot:async()=>({state:'unavailable',observedAt:new Date(now).toISOString(),reason:'not-configured'})});
  const current=snapshot.traffic?.find(x=>x.date===day);
  assert.equal(current?.visits,null);assert.equal(current?.views,12);assert.equal(current?.downloads,3);
  assert.equal(snapshot.ros.state,'unavailable');assert.match(renderReport(snapshot),/not-configured/);
});
test('daily report budget is independent and capped across manual backfills', async () => {
  const db=new Database(),env=envFor(db);let calls=0;
  const resend=async()=>{calls++;return Response.json({id:'id'});};
  for (const date of ['2026-10-23','2026-10-24','2026-10-25','2026-10-26']) {
    await prepareReport(env,date,now,website);await sendReport(env,date,now,resend);
  }
  assert.equal(calls,3);assert.equal(db.row('SELECT attempts FROM daily_operations_email_daily').attempts,3);
  assert.equal(db.row("SELECT attempts FROM daily_operations_reports WHERE report_date='2026-10-26'").attempts,0);
});
test('sensitive body cleanup still runs with both features disabled and no mail configuration', async () => {
  const db=new Database();
  db.sqlite.exec(`INSERT INTO daily_operations_reports(report_date,created_at,snapshot_json,email_json,status) VALUES('2026-10-20',1,'private','private','sent')`);
  await processDailyOperations({DB:db},Date.parse('2026-10-27T00:15:00Z'),website);
  assert.equal(db.row('SELECT snapshot_json FROM daily_operations_reports').snapshot_json,'');
  assert.equal(db.row('SELECT email_json FROM daily_operations_reports').email_json,'');
  assert.equal(db.row('SELECT status FROM daily_operations_reports').status,'sent');
});

test('all failed sources are not a valid baseline and legacy all-failure complete runs recover', async () => {
  const db=new Database(),env=envFor(db);
  const bad=async()=>new Response('',{status:503});
  assert.equal(await runVersionMonitor(env,now,bad),'failed');
  assert.equal(db.row('SELECT error FROM version_monitor_runs').error,'all_sources_failed');
  assert.equal(await runVersionMonitor(env,now+3_600_000,bad),'already_claimed');
  db.sqlite.exec(`UPDATE version_monitor_runs SET status='complete',lease_until=0,error=NULL`);
  const good=async(url: RequestInfo | URL)=>isAppleLookupFor(url, source)?Response.json({results:[{bundleId:source.identity,version:'4.0.1'}]}):bad();
  assert.equal(await runVersionMonitor(env,now+1000,good),'complete');
  assert.equal(db.row('SELECT COUNT(*) AS n FROM version_source_state').n,1);
  assert.equal(db.row('SELECT COUNT(*) AS n FROM version_changes').n,0);
});
test('first definitive rejection can explicitly rebuild with a new stable key and preserved budgets', async () => {
  const db=new Database(),env=envFor(db);await prepareReport(env,day,now,website);
  assert.equal(await sendReport(env,day,now,async()=>Response.json({name:'validation_error',message:'You can only send testing emails to your own email address (hidden@example.test)'},{status:403})),'needs_review');
  assert.equal(db.row('SELECT last_error FROM daily_operations_reports').last_error,'http_403:testing_recipient_restricted');
  const fixed={...env,DAILY_REPORT_EMAIL_FROM:'Rhythm Archive <daily@verified.example>'};
  assert.equal(await rebuildRejectedReport(fixed,day,now+1000,website),'rebuilt');
  assert.equal(db.row('SELECT attempts FROM daily_operations_reports').attempts,1);
  assert.equal(db.row('SELECT attempts FROM daily_operations_email_daily').attempts,1);
  const calls: {key:string|null;body:string}[]=[];
  const retry=async(_url: RequestInfo | URL,init?:RequestInit)=>{calls.push({key:new Headers(init?.headers).get('Idempotency-Key'),body:String(init?.body)});return new Response('',{status:503});};
  await sendReport(fixed,day,now+2000,retry);await sendReport(fixed,day,now+16*60_000,retry);
  assert.equal(calls[0]?.key,'rhythm-archive-daily-2026-10-26-r1');assert.deepEqual(calls[0],calls[1]);
  assert.equal(JSON.parse(calls[0]!.body).from,'Rhythm Archive <daily@verified.example>');
  assert.equal(db.row('SELECT attempts FROM daily_operations_reports').attempts,3);
  assert.equal(await rebuildRejectedReport(fixed,day,now+17*60_000,website),'rebuild_not_allowed');
});
test('uncertain and successful reports cannot be rebuilt or obtain a new idempotency key', async () => {
  for(const delivery of ['uncertain','sent']) {
    const db=new Database(),env=envFor(db);await prepareReport(env,day,now,website);
    await sendReport(env,day,now,async()=>{if(delivery==='uncertain')throw Error('network');return Response.json({id:'real-id'});});
    db.sqlite.exec(`UPDATE daily_operations_reports SET status='needs_review'`);
    assert.equal(await rebuildRejectedReport(env,day,now+1000,website),'rebuild_not_allowed');
  }
});

test('expired rebuilding record is retired and cannot block the next report', async () => {
  const db=new Database(),env=envFor(db);
  await prepareReport(env,'2026-10-25',now-86_400_000,website);
  db.sqlite.exec(`UPDATE daily_operations_reports SET status='rebuilding',attempts=1,first_attempt_at=${now-24*3_600_000},last_error='http_403',lease_until=0`);
  let mails=0;
  const upstream=async(url: RequestInfo | URL)=>String(url).includes('resend')?(mails++,Response.json({id:'new-id'})):website();
  await processDailyOperations(env,now,upstream);
  assert.equal(db.row("SELECT status FROM daily_operations_reports WHERE report_date='2026-10-25'").status,'needs_review');
  assert.equal(db.row("SELECT status FROM daily_operations_reports WHERE report_date='2026-10-26'").status,'sent');
  assert.equal(mails,1);
});

test('manual verification uses a fresh snapshot and independent key without changing the sent daily report', async () => {
  const db=new Database(),env=envFor(db);await prepareReport(env,day,now,website);
  await sendReport(env,day,now,async()=>Response.json({id:'original-id'}));
  const original={...db.row("SELECT * FROM daily_operations_reports WHERE report_date='2026-10-26'")};
  const requestId='e667bb74-8415-44fa-8cde-f934d9f122bd';
  const id=await queueReportVerification(env,day,requestId,now);
  assert.equal(await queueReportVerification(env,day,requestId,now),id);
  const calls:{key:string|null;body:string}[]=[];
  const fresh={...env,OPERATOR_ROS:{snapshot:async()=>({state:'ok' as const,observedAt:new Date(now).toISOString(),data:{definition:'live',truncatedInstances:false,
    instances:[{status:'running',planName:'plan',storagePlanSize:20,planBandwidth:100,storageUsedBytes:10078937414,transferUsedBytes:null,requestCount:null,
      monitorAvailable:true,periodStart:null,nextResetAt:null,expiresAt:null,definition:'fresh monitor sample'}]}})}};
  const upstream=async(url:RequestInfo|URL,init?:RequestInit)=>{
    if(String(url).includes('resend')){calls.push({key:new Headers(init?.headers).get('Idempotency-Key'),body:String(init?.body)});return Response.json({id:'check-id'});}
    return website();
  };
  await processDailyOperations(fresh,now+15*60_000,upstream);
  assert.equal(calls.length,1);assert.match(calls[0]!.key!,/^rhythm-archive-daily-check:/);
  const email=JSON.parse(calls[0]!.body);assert.match(email.subject,/Rhythm Archive Verify/);assert.match(email.text,/手动核验邮件/);
  const checked=db.sqlite.prepare('SELECT * FROM daily_operations_reports WHERE report_date=?').get(id)!;
  const snapshot=JSON.parse(String(checked.snapshot_json));assert.equal(snapshot.reportDate,day);
  assert.equal(snapshot.ros.state,'ok');assert.equal(snapshot.ros.data.instances[0].storageUsedBytes,10078937414);
  assert.equal(snapshot.verification.id,id);assert.equal(checked.status,'sent');
  assert.deepEqual({...db.row("SELECT * FROM daily_operations_reports WHERE report_date='2026-10-26'")},original);
  assert.equal(db.row('SELECT attempts FROM daily_operations_email_daily').attempts,2);
  assert.equal(db.row('SELECT COUNT(*) AS n FROM version_changes').n,0);
  await processDailyOperations(fresh,now+30*60_000,upstream);assert.equal(calls.length,1);
});

test('manual verification endpoint is authenticated and repeated nonce cannot resend', async () => {
  const db=new Database(),env=envFor(db);let mails=0;
  const url='https://api.example/v1/admin/operations/reports/2026-10-26/verify';
  const upstream=async(input:RequestInfo|URL)=>String(input).includes('resend')?(mails++,Response.json({id:'check-id'})):website();
  assert.equal((await handleOperationsRequest(new Request(url,{method:'POST'}),env,now,upstream)).status,401);
  assert.equal((await handleOperationsRequest(new Request(url,{method:'POST',headers:{Authorization:'Bearer test-admin'}}),env,now,upstream)).status,400);
  const request=()=>new Request(url,{method:'POST',headers:{Authorization:'Bearer test-admin','Idempotency-Key':'e667bb74-8415-44fa-8cde-f934d9f122bd'}});
  assert.equal((await handleOperationsRequest(request(),env,now,upstream)).status,200);
  await handleOperationsRequest(request(),env,now+1000,upstream);assert.equal(mails,1);
  assert.equal(db.row('SELECT COUNT(*) AS n FROM daily_operations_reports').n,1);
});

test('verification payload retention uses the source date and expires abandoned preparations', async () => {
  const db=new Database();
  db.sqlite.exec(`INSERT INTO daily_operations_reports(report_date,created_at,snapshot_json,email_json,status)
    VALUES('check:2026-10-20:e667bb74-8415-44fa-8cde-f934d9f122bd',1,'private','private','sent')`);
  await processDailyOperations({DB:db},Date.parse('2026-10-27T00:15:00Z'),website);
  assert.equal(db.row('SELECT snapshot_json FROM daily_operations_reports').snapshot_json,'');
  const env=envFor(db);const id=await queueReportVerification(env,'2026-10-25','f667bb74-8415-44fa-8cde-f934d9f122bd',now-24*3_600_000);
  db.sqlite.prepare("UPDATE daily_operations_reports SET status='verification_preparing',lease_until=0 WHERE report_date=?").run(id);
  await processDailyOperations(env,now,async url=>String(url).includes('resend')?Response.json({id:'daily'}):website());
  assert.equal(db.sqlite.prepare('SELECT status FROM daily_operations_reports WHERE report_date=?').get(id)!.status,'needs_review');
});

test('collector has a separate credential; schema bootstrap and snapshot replay never issue credit',async()=>{
 const db=new Database();
 const env={INFRASTRUCTURE_DB:db,UPDATE_REMINDER_ADMIN_TOKEN:'report',QUOTA_SNAPSHOT_TOKEN:'collector'} as OperationsEnv;
 // Snapshot retention compares the day with SQLite's current UTC date.
 const observedAt=new Date().toISOString();
 const input={day:observedAt.slice(0,10),observedAt,ops:null,bucket:null,errors:{ops:'denied'},
   gatewayDownlinkBytes:1234,gatewayRequests:{total:200,limited:2,clientErrors:5,serverErrors:0}};
 const req=(token:string)=>new Request('https://example.com/v1/admin/operations/quota-snapshot',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(input)});
 assert.equal((await handleOperationsRequest(req('report'),env,Date.parse(observedAt))).status,401);
 for(let i=0;i<2;i++)assert.equal((await handleOperationsRequest(req('collector'),env,Date.parse(observedAt))).status,200);
 assert.equal(db.row('SELECT count(*) AS n FROM infrastructure_samples').n,1);
 assert.deepEqual(JSON.parse(String(db.row('SELECT payload FROM infrastructure_samples').payload)).gatewayRequests,input.gatewayRequests);
 input.gatewayRequests.limited=201;
 assert.equal((await handleOperationsRequest(req('collector'),env,Date.parse(observedAt))).status,400);
 assert.equal(db.row("SELECT count(*) AS n FROM sqlite_master WHERE name GLOB '*budget*' OR name='quota_grants'").n,0);
});
