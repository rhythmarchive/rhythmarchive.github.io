import assert from 'node:assert/strict';
import test from 'node:test';
import { networkPrefix, rateLimitClientKey, adminStatus } from '../src/request-identity.js';

test('network identity handles compressed IPv6, IPv4, day and secret rotation', async () => {
  assert.equal(networkPrefix('2001:db8:1::1'), networkPrefix('2001:db8:1:0:aa:bb:cc:dd'));
  assert.notEqual(networkPrefix('2001:db8:1::1'), networkPrefix('2001:db8:2::1'));
  assert.notEqual(networkPrefix('::ffff:192.0.2.1'), networkPrefix('::ffff:192.0.2.2'));
  assert.equal(networkPrefix('192.0.2.1'), '192.0.2.1');
  const req = new Request('https://example.test/', { headers: { 'CF-Connecting-IP': '192.0.2.1' } });
  const key = (day: number, secret: string) => rateLimitClientKey(req, { RATE_LIMIT_HASH_SECRET: secret }, day * 86_400_000);
  assert.equal(await key(1, 'a'), await key(1, 'a'));
  assert.notEqual(await key(1, 'a'), await key(2, 'a'));
  assert.notEqual(await key(1, 'a'), await key(1, 'b'));
});
test('admin routes compare full credentials and apply the failed-auth budget', async () => {
  const env = { RATE_LIMITER: { limit: async () => ({ success: false }) } };
  const req = new Request('https://example.test/', { headers: { Authorization: 'Bearer test-only' } });
  assert.equal(await adminStatus(req, env, 'test-only', 0), 200);
  assert.equal(await adminStatus(req, {}, 'other', 0), 401);
  assert.equal(await adminStatus(req, env, undefined, 0), 429);
});
