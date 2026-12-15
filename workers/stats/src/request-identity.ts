import type { Env } from './core.js';

const bytes = new TextEncoder();
const hex = (value: ArrayBuffer) => Array.from(new Uint8Array(value), byte => byte.toString(16).padStart(2, '0')).join('');

// CF-Connecting-IP is provided by the edge, not by the request payload.
export function networkPrefix(ip: string): string {
  if (!ip.includes(':')) return ip;
  try {
    const address = new URL('https://[' + ip + ']/').hostname.slice(1, -1);
    const [start, end] = address.split('::');
    const left = start ? start.split(':') : [];
    const right = end ? end.split(':') : [];
    const words = [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
    if (words.slice(0, 6).join(':') === '0:0:0:0:0:ffff') return address;
    return words.slice(0, 4).join(':') + '::/64';
  } catch { return 'invalid-edge-client'; }
}

let ephemeral: string | undefined;
export async function rateLimitClientKey(request: Request, env: Env, now: number): Promise<string> {
  const ip = networkPrefix(request.headers.get('CF-Connecting-IP')?.trim() || 'no-edge-client');
  const day = new Date(now).toISOString().slice(0, 10);
  // A namespaced HMAC keeps existing deployments operational without a public default salt.
  // Local development without either secret only needs an isolate-local identity.
  const secret = env.RATE_LIMIT_HASH_SECRET?.trim() || env.UPDATE_REMINDER_ADMIN_TOKEN?.trim() || (ephemeral ??= crypto.randomUUID());
  const key = await crypto.subtle.importKey('raw', bytes.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, bytes.encode('rhythm-archive:rate:v1\n' + day + '\n' + ip)));
}

export async function adminStatus(request: Request, env: Env, token: string | undefined, now: number): Promise<200 | 401 | 429> {
  const expected = token?.trim();
  if (expected) {
    const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.encode(text)));
    const [actual, wanted] = await Promise.all([digest(request.headers.get('Authorization') ?? ''), digest('Bearer ' + expected)]);
    let difference = 0;
    for (let index = 0; index < wanted.length; index++) difference |= actual[index]! ^ wanted[index]!;
    if (difference === 0) return 200;
  }
  if (env.RATE_LIMITER) {
    try {
      const key = 'admin-fail:' + await rateLimitClientKey(request, env, now);
      if (!(await env.RATE_LIMITER.limit({ key })).success) return 429;
    } catch { return 429; }
  }
  return 401;
}
