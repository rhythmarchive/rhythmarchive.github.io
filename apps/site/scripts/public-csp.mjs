import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const digest = text => "'sha256-" + createHash('sha256').update(text.replace(/\r\n?/gu, '\n')).digest('base64') + "'";
const charset = '<meta charset="utf-8">';

// ClientRouter keeps the initial document policy during navigation. Collect the
// small set of shared executable scripts before writing a single site-wide policy.
// Non-executable JSON, external scripts, and stand-alone verification files are excluded.
export function applyPublicCsp(dir) {
  const origins = new Set(['https://dl.rhythmarchive.top', 'https://rhythm-assets.cn-nb1.rains3.com']);
  const addOrigin = value => {
    if (!value?.trim()) return;
    const url = new URL(value);
    if (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
      origins.add(url.origin);
    }
  };
  addOrigin(process.env.PUBLIC_ROS_BASE_URL);
  addOrigin(process.env.PUBLIC_STATS_API_URL);
  addOrigin(process.env.PUBLIC_ARCAEA_R2_BASE_URL);
  const pages = [];
  const hashes = new Set();
  for (const name of readdirSync(dir, { recursive: true }).sort()) {
    if (!name.endsWith('.html')) continue;
    const path = join(dir, name);
    const html = readFileSync(path, 'utf8');
    if (!html.includes(charset)) {
      if (html.includes('id="main-content"')) throw Error('Missing charset in ' + name);
      continue;
    }
    if (!pages.length) addOrigin(/data-stats-api-url="([^"]+)"/u.exec(html)?.[1]);
    pages.push(path);
    for (const [, attrs, source] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/giu)) {
      if (!source.trim() || /\b(?:src=|type="application\/(?:ld\+)?json")/iu.test(attrs)) continue;
      if (!attrs.includes('data-astro-rerun') && !attrs.includes('type="module"') && !source.includes('site-announcement-notice')) {
        throw Error('Review new inline script in ' + name);
      }
      hashes.add(digest(source));
    }
  }
  if (!pages.length || !hashes.size) throw Error('No static site scripts found');
  const hosts = [...origins].sort().join(' ');
  const policy = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    "script-src 'self' " + [...hashes].sort().join(' ') + ' https://giscus.app/client.js https://challenges.cloudflare.com',
    "script-src-attr 'unsafe-hashes' " + digest("this.style.display = 'none'"),
    "style-src 'self' 'unsafe-inline' https://giscus.app",
    "img-src 'self' data: blob: " + hosts,
    "connect-src 'self' https://challenges.cloudflare.com https://giscus.app " + hosts,
    "media-src 'self' blob: " + hosts,
    "frame-src https://giscus.app https://challenges.cloudflare.com",
    "worker-src 'self' blob:",
  ].join('; ');
  const meta = '<meta http-equiv="Content-Security-Policy" content="' + policy + '">';
  for (const path of pages) {
    const html = readFileSync(path, 'utf8');
    writeFileSync(path, html.replace(charset, charset + meta));
  }
}

export const publicCsp = {
  name: 'public-csp',
  hooks: { 'astro:build:done': ({ dir }) => applyPublicCsp(fileURLToPath(dir)) },
};
