import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { chromium } from 'playwright-core';

const dist = resolve('apps/site/dist');
const host = 'https://rhythmarchive.github.io';
const chrome = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const fixture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

test('production navigation, search, download and mobile controls', { timeout: 180_000 }, async t => {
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

  // Expected values come from the built data files, so content updates do not touch these checks.
  const data = async file => JSON.parse(await readFile(join(dist, 'data', file), 'utf8'));
  await page.setViewportSize({ width: 1280, height: 900 });

  await t.test('every game is listed with its icon, and a broken icon falls back to its letter', async () => {
    const games = await data('game-index.json');
    const broken = games.find(game => existsSync(join(dist, 'game-icons', `${game.slug}.png`))).slug;
    const blockIcon = route => route.abort();
    await page.route(`**/game-icons/${broken}.*`, blockIcon);
    await page.goto(host + '/games/');
    assert.deepEqual(await page.locator('.game-card').evaluateAll(cards => cards.map(card => card.pathname.split('/')[1]).sort()), games.map(game => game.slug).sort());
    for (const { slug } of games) {
      const icon = page.locator(`.game-card.game-${slug} .game-icon`);
      await icon.scrollIntoViewIfNeeded();
      const image = icon.locator('img');
      if (slug === broken) {
        await image.waitFor({ state: 'hidden' });
        assert.ok((await icon.locator('.game-icon-mark').innerText()).trim(), `${slug} shows its letter`);
      } else await page.waitForFunction(node => node.complete && node.naturalWidth > 0 && node.width > 0 && node.hasAttribute('height'), await image.elementHandle());
    }
    await page.unroute(`**/game-icons/${broken}.*`, blockIcon);
  });
  await t.test('native pixel art stays pixelated in the gallery and on its page', async () => {
    const [jacket] = (await data('galleries/vividstasis/jacket.json')).filter(item => item.preview.small?.width === 100);
    await page.goto(host + '/vividstasis/jacket/?q=' + encodeURIComponent(jacket.displayTitle));
    const rendering = locator => locator.evaluate(image => [image.getAttribute('width'), getComputedStyle(image).imageRendering]);
    const card = page.locator(`[data-resource-card]:has(a[href*="${jacket.resourceId}"]) img`).first();
    assert.deepEqual(await rendering(card), ['100', 'pixelated']);
    await page.goto(host + jacket.route);
    assert.deepEqual(await rendering(page.locator('[data-detail-root] img[width="100"]').first()), ['100', 'pixelated']);
  });
  await t.test('difficulty and constant filters apply to one chart, survive reload and clear', async () => {
    const jackets = await data('galleries/berrymelody/jacket.json');
    const charts = jackets.flatMap(item => item.charts ?? []);
    // Pick a case where matching the two filters on different charts of one song would give another count.
    const [difficulty, threshold, matches] = [...new Set(charts.map(chart => chart.difficulty))].map(name => {
      const constants = charts.filter(chart => chart.difficulty === name && chart.constant).map(chart => Number(chart.constant)).sort((a, b) => a - b);
      const middle = constants[Math.floor(constants.length / 2)];
      const same = jackets.filter(item => item.charts?.some(chart => chart.difficulty === name && Number(chart.constant) >= middle)).length;
      const mixed = jackets.filter(item => item.charts?.some(chart => chart.difficulty === name) && item.charts.some(chart => Number(chart.constant) >= middle)).length;
      return [name, middle, same, mixed];
    }).find(([, , same, mixed]) => same > 0 && same < mixed);
    await page.goto(host + '/berrymelody/jacket/');
    await page.locator('[data-gallery-root][data-gallery-initialized]').waitFor();
    const total = page.locator('[data-gallery-result-count]');
    await assertCount(total, jackets.length);
    await page.locator('[data-gallery-facet="chart"]').selectOption(difficulty, { force: true });
    const minimum = page.locator('[data-gallery-range="constant"] [data-gallery-range-min-input]');
    await minimum.fill(String(threshold));
    await minimum.press('Enter');
    await assertCount(total, matches);
    await page.reload();
    await assertCount(total, matches);
    await page.locator('[data-gallery-active] [data-gallery-reset]').click();
    await assertCount(total, jackets.length);
    assert.equal(new URL(page.url()).search, '');
  });
  await t.test('filtered results download as one ZIP with the published file names', async () => {
    const [target] = await data('galleries/milthm/jacket.json');
    const files = (await data('batch/milthm/jacket.json'))[target.resourceId];
    await page.goto(host + '/milthm/jacket/?q=' + encodeURIComponent(target.displayTitle));
    const total = page.locator('[data-gallery-result-count]');
    await assertCount(total, 1);
    await page.locator('[data-result-download]').click();
    const [archive] = await Promise.all([page.waitForEvent('download'), page.locator('[data-result-confirm]').click()]);
    const entries = unzipSync(await readFile(await archive.path()));
    assert.deepEqual(Object.keys(entries).map(name => name.split('/').at(-1)), [files.original.downloadFilename]);
    assert.deepEqual(Buffer.from(Object.values(entries)[0]), fixture);
  });
  await t.test('story CG opens from its gallery and offers the original', async () => {
    const stories = await data('galleries/phigros/story-cg.json');
    await page.goto(host + '/phigros/story-cg/');
    await assertCount(page.locator('[data-gallery-result-count]'), stories.length);
    await page.locator('.resource-card-link').first().click();
    await page.waitForURL(url => url.pathname.startsWith('/r/'));
    assert.ok(stories.some(item => page.url().includes(item.resourceId)));
    assert.ok(await page.locator('[data-download-kind="original"]').first().getAttribute('data-download-url'));
  });
  await t.test('videos hide spoilers, switch between items and report a failed playback', async () => {
    const videos = await data('galleries/phigros/video.json');
    await page.goto(host + '/phigros/video/');
    const items = page.locator('[data-video-gallery] [data-item]');
    assert.equal(await items.count(), videos.length);
    for (const item of await items.all()) {
      await item.click();
      const spoiler = await page.locator('[data-spoiler]').isVisible();
      assert.equal(await page.locator('[data-play]').isVisible(), !spoiler);
      assert.equal(await page.locator('[data-poster]').getAttribute('src') === null, spoiler);
    }
    if (await page.locator('[data-reveal]').isVisible()) await page.locator('[data-reveal]').click();
    // The fixture is not a video, so playback must end in a visible error with a retry.
    await page.locator('[data-play]').click();
    await page.locator('[data-player-error]').waitFor({ state: 'visible' });
    assert.ok(await page.locator('[data-player-retry]').isVisible());
  });
  assert.deepEqual(errors, []);
});

async function assertCount(locator, expected) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (Number((await locator.innerText()).replace(/\D/gu, '')) === expected) return;
    await new Promise(done => setTimeout(done, 100));
  }
  assert.equal(await locator.innerText(), `${expected} results`);
}
