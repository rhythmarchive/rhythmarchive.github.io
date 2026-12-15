import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOUR = 3_600_000;
export function reportDay(now = Date.now()) {
  return new Date(now + 8 * HOUR - 24 * HOUR).toISOString().slice(0, 10);
}

export function verifyReport(text, now = Date.now()) {
  const day = reportDay(now);
  const match = /\r?\nBEGIN_RHYTHM_ARCHIVE_REPORT_JSON\r?\n([\s\S]*?)\r?\nEND_RHYTHM_ARCHIVE_REPORT_JSON(?:\r?\n|$)/u.exec(text);
  if (!match || !text.includes(day)) throw Error('Missing preview text or JSON');
  const { infrastructure } = JSON.parse(match[1]);
  const capacity = infrastructure?.metrics?.find(metric => metric.label === 'R2 项目容量');
  const r2 = infrastructure?.r2;
  if (!capacity || !r2 || !Object.hasOwn(r2, 'gatewayRequests')) throw Error('Dual-storage report fields unavailable');
  const age = now - Date.parse(capacity.asOf);
  if (!Number.isFinite(capacity.used) || !Number.isFinite(age) || age < 0 || age > 26 * HOUR || r2.ops == null) {
    throw Error('Fresh R2 capacity or bucket operations unavailable');
  }
  // This manual preview does not gate publication. Missing visitor data is not a bucket failure.
  return { gateway: r2.gatewayRequests != null && r2.gatewayWindow?.day === day ? 'available' : 'unknown' };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const now = Date.now();
  const token = process.env.REPORT_TOKEN?.trim();
  if (!token) throw Error('Missing preview credential');
  const response = await fetch('https://api.rhythmarchive.top/v1/admin/operations/reports/' + reportDay(now), {
    redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Bearer ' + token, Accept: 'text/plain' },
  });
  if (!response.ok) throw Error('Preview HTTP ' + response.status);
  console.log('Preview validated; visitor gateway:', verifyReport(await response.text(), now).gateway);
}
