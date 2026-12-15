import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright-core';

const dist = resolve('apps/site/dist');
const host = 'https://rhythmarchive.github.io';
const chrome = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const fixture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

test('production navigation, search, download and mobile controls', { timeout: 90_000 }, async t => {
  assert.ok(existsSync(join(dist, 'index.html')), 'Run npm run site:build first');
  const browser = await chromium.launch({ ...(chrome ? { executablePath: chrome } : { channel: 'chrome' }) });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.text().startsWith('CSP violation:')) errors.push(message.text());
  });
  // Render real built files, but never contact storage, analytics, or third-party services.
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== host) {
      if (url.hostname.endsWith('.rains3.com') || url.hostname === 'dl.rhythmarchive.top') {
        return route.fulfill({ body: fixture, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': host } });
      }
      return route.abort();
    }
    const name = decodeURIComponent(url.pathname).replace(/\/$/u, '/index.html');
    const path = resolve(dist, '.' + name);
    return path.startsWith(dist + sep) && existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 });
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', event => console.error('CSP violation: ' + event.effectiveDirective));
    Object.defineProperty(AbortSignal, 'any', { value: undefined });
  });
  await t.test('search → detail → back restores the query', async () => {
    await page.goto(host + '/search/?q=Tempestissimo');
    assert.equal(await page.locator('meta[http-equiv="Content-Security-Policy"]').count(), 1);
    await page.locator('.resource-card-link').first().click();
    await page.waitForURL(url => url.pathname.startsWith('/r/'));
    assert.match(await page.locator('h1').first().innerText(), /Tempestissimo/i);
    await page.goBack();
    await page.waitForURL(url => url.pathname === '/search/' && url.searchParams.get('q') === 'Tempestissimo');
    await page.locator('.resource-card-link').first().waitFor();
  });
  await t.test('download works on browsers without AbortSignal.any', async () => {
    await page.goto(host + '/r/01a00093-08e4-7c10-9ad6-3e0c53af9c7e/');
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('[data-download-kind]:visible').first().click()]);
    assert.deepEqual(await readFile(await file.path()), fixture);
  });
  await t.test('sticky navigation remains available on the updates page', async () => {
    await page.goto(host + '/updates/');
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
    await page.waitForFunction(() => scrollY > 100);
    const header = await page.locator('.site-header').boundingBox();
    assert.ok(header && Math.abs(header.y) < 2);
  });
  await t.test('mobile menu opens and closes by keyboard', async () => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(host + '/');
    const toggle = page.locator('[data-menu-toggle]');
    await toggle.click();
    await page.locator('#site-primary-nav').waitFor({ state: 'visible' });
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Escape');
    await page.locator('#site-primary-nav').waitFor({ state: 'hidden' });
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  });
  assert.deepEqual(errors, []);
});
