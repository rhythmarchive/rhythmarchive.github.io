import assert from 'node:assert/strict';
import test from 'node:test';
import { reportDay, verifyReport } from '../../../scripts/verify-quota-report.mjs';

const now = Date.parse('2026-12-31T16:00:00Z');
const day = reportDay(now);
function report(gatewayRequests = 0, asOf = new Date(now).toISOString()) {
  const infrastructure = { metrics: [{ label: 'R2 项目容量', used: 0, asOf }], r2: { ops: {}, gatewayRequests, gatewayWindow: { day } } };
  return [day + ' 下载网关统计区间', 'BEGIN_RHYTHM_ARCHIVE_REPORT_JSON', JSON.stringify({ infrastructure }), 'END_RHYTHM_ARCHIVE_REPORT_JSON'].join('\r\n');
}
test('quota preview matches the previous Beijing civil day, with 0 distinct from missing', () => {
  assert.equal(day, '2026-12-31');
  assert.equal(reportDay(now - 1), '2026-12-30');
  assert.equal(verifyReport(report(), now).gateway, 'available');
  assert.equal(verifyReport(report(null).replace('下载网关统计区间', '当前运营日的网关采样不可用。'), now).gateway, 'unknown');
  assert.equal(verifyReport(report().replace('"day":"2026-12-31"', '"day":"2026-12-30"'), now).gateway, 'unknown');
});
test('invalid or stale snapshots and broken delimiters are rejected', () => {
  for (const date of ['?', '2026-12-29T00:00:00Z']) assert.throws(() => verifyReport(report(0, date), now), /Fresh/);
  assert.throws(() => verifyReport(report().replace('END_', ''), now), /Missing/);
});
