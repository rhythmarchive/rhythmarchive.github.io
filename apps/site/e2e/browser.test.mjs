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
  const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.text().startsWith('CSP violation:')) errors.push(message.text());
  });
  // Render real built files, but never contact storage, analytics, or third-party services.
  await context.route('**/*', async route => {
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
    await page.locator('[data-search-results][data-density=normal] .resource-card-link').first().click();
    await page.waitForURL(url => url.pathname.startsWith('/r/'));
    await page.locator('[data-settings-toggle]').click();
    await page.locator('[data-settings-panel]').waitFor();
    assert.ok(await page.locator('[data-card-density]').isHidden());
    await page.keyboard.press('Escape');
    assert.match(await page.locator('h1').first().innerText(), /Tempestissimo/i);
    await page.goBack();
    await page.waitForURL(url => url.pathname === '/search/' && url.searchParams.get('q') === 'Tempestissimo');
    await page.locator('[data-search-results][data-density=normal] .resource-card-link').first().waitFor();
    assert.equal(await page.locator('[data-card-density] input:checked').inputValue(), 'normal');
  });
  await t.test('download works on browsers without AbortSignal.any', async () => {
    await page.goto(host + '/r/01a00093-08e4-7c10-9ad6-3e0c53af9c7e/');
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('[data-download-kind]:visible').first().click()]);
    assert.deepEqual(await readFile(await file.path()), fixture);
  });
  await t.test('automatic downloads use one grant per file, reverse the backup and respect manual choices and cancellation', async t => {
    // The default build has no API or mirror. Use origins allowed by its real CSP,
    // and add the optional backup before the detail module binds the row.
    const api = 'https://dl.rhythmarchive.top/__routing__';
    const endpoint = api + '/v1/download-route';
    const r2 = api + '/r2';
    const ros = 'https://rhythm-assets.cn-nb1.rains3.com/__routing__/ros';
    await page.addInitScript(({ r2, ros }) => {
      if (location.search !== '?routing-fixture') return;
      document.addEventListener('readystatechange', () => {
        if (document.readyState !== 'interactive') return;
        const main = document.querySelector('[data-download-panel]:not([hidden]) [data-download-kind="original"]');
        const backup = main.parentElement.querySelector('[data-download-kind="backup"]') ?? main.cloneNode(true);
        for (const button of [main, backup]) Object.assign(button.dataset, { downloadUrl: r2, backupUrl: ros });
        backup.dataset.downloadKind = 'backup';
        backup.className = 'button detail-file-download download-file-backup';
        backup.textContent = '备用下载';
        main.after(backup);
      });
    }, { r2, ros });
    const headers = { 'Access-Control-Allow-Origin': host };
    const requests = [];
    const resume = Promise.withResolvers();
    let mirror = 'ok';
    const intercept = async route => {
      const request = route.request();
      const url = request.url();
      if (![endpoint, r2, ros].includes(url)) return route.fallback();
      requests.push(request);
      if (url === endpoint) return route.fulfill({ json: { line: 'ros' }, headers });
      if (url === ros && mirror === 'paused') await resume.promise;
      if (url === ros && mirror === 'failed') return route.fulfill({ status: 429, headers });
      return route.fulfill({ body: fixture, contentType: 'image/png', headers });
    };
    await page.route('**/__routing__/**', intercept);
    t.after(async () => {
      resume.resolve();
      await page.unroute('**/__routing__/**', intercept);
      await page.evaluate(() => localStorage.removeItem('rhythm-archive-download-line'));
    });
    await page.goto(host + '/r/01a00093-08e4-7c10-9ad6-3e0c53af9c7e/?routing-fixture');
    await page.evaluate(url => { document.documentElement.dataset.statsApiUrl = url; }, api);
    const main = page.locator('[data-download-kind="original"]:visible').first();
    const backup = page.locator('[data-download-kind="backup"]:visible').first();
    const bytes = Number(await main.getAttribute('data-file-bytes'));
    assert.ok(Number.isSafeInteger(bytes) && bytes > 0);
    assert.equal(await backup.getAttribute('data-file-bytes'), String(bytes));
    const checkRequests = (...urls) => {
      assert.deepEqual(requests.map(request => request.url()), urls);
      for (const request of requests.splice(0)) {
        if (request.url() !== endpoint) {
          assert.equal(request.resourceType(), 'xhr');
          continue;
        }
        assert.equal(request.method(), 'POST');
        assert.match(request.headers()['content-type'], /^text\/plain\b/iu);
        assert.equal(request.headers().referer, undefined);
        assert.deepEqual(request.postDataJSON(), { bytes });
      }
    };
    const download = async (button, ...urls) => {
      const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
      assert.deepEqual(await readFile(await file.path()), fixture);
      checkRequests(...urls);
    };
    const select = async line => {
      await page.locator('[data-settings-toggle]').click();
      await page.locator(`label:has([data-download-line-option][value="${line}"])`).click();
      await page.keyboard.press('Escape');
    };
    await download(main, endpoint, ros);
    await download(backup, r2);
    await select('r2');
    await download(main, r2);
    await download(backup, ros);
    await select('auto');

    mirror = 'paused';
    await Promise.all([page.waitForRequest(ros), main.click()]);
    assert.ok(await backup.isDisabled());
    const cancel = page.locator('.download-cancel');
    await Promise.all([page.waitForEvent('requestfailed', { predicate: request => request.url() === ros }), cancel.click()]);
    await cancel.waitFor({ state: 'detached' });
    resume.resolve();
    assert.ok(await main.evaluate(button => button === document.activeElement));
    assert.ok(await backup.isEnabled());
    checkRequests(endpoint, ros);

    mirror = 'failed';
    await download(main, endpoint, ros, r2);
    await download(main, r2);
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
    assert.ok(await toggle.evaluate(button => button === document.activeElement));
    await toggle.click();
    await page.locator('#site-primary-nav').waitFor({ state: 'visible' });
    await toggle.click();
    await page.locator('#site-primary-nav').waitFor({ state: 'hidden' });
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
  await t.test('a pending views sort cannot pack a previous gallery query', async () => {
    for (const [game, first, next] of [['rotaeno', '9876734123', 'Snowblind'], ['arcaea', 'Tempestissimo', 'Grievous Lady']]) {
      await page.goto(host + '/' + game + '/jacket/?q=' + encodeURIComponent(first));
      await page.locator('[data-gallery-initialized][data-ready="true"]').waitFor();
      const card = page.locator('[data-gallery-grid] [data-resource-card]');
      const previous = await card.getAttribute('data-resource-id');
      const pack = page.locator('[data-result-download]');
      // Hold the second query's view counts. Both queries have a single, different result.
      await page.evaluate(id => {
        const pending = Promise.withResolvers();
        window.__rhythmArchiveStatsClient.getResourceStats = async ids => {
          if (!ids.includes(id)) {
            window.releaseViews = pending.resolve;
            await pending.promise;
          }
          return new Map(ids.map(key => [key, { views: 1, downloads: 0 }]));
        };
      }, previous);
      await page.locator('[data-gallery-sort], [data-browse-sort]').selectOption('views-desc');
      await assertCount(page.locator('[data-gallery-result-count]'), 1);
      assert.ok(await pack.isEnabled());
      await page.locator('[data-gallery-search], [data-browse-search]').fill(next);
      await page.waitForFunction(() => window.releaseViews !== undefined);
      assert.ok(await pack.isDisabled());
      assert.ok(await page.locator('[data-result-confirm]').isDisabled());
      await page.evaluate(() => window.releaseViews());
      await card.filter({ hasText: next }).waitFor();
      const current = await card.getAttribute('data-resource-id');
      assert.notEqual(current, previous);
      await pack.click();
      const [archive] = await Promise.all([page.waitForEvent('download'), page.locator('[data-result-confirm]').click()]);
      const files = (await data('batch/' + game + '/jacket.json'))[current];
      assert.deepEqual(Object.keys(unzipSync(await readFile(await archive.path()))), [files.original.downloadFilename]);
    }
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
  await t.test('settings switch control labels and leave the saved interface usable', async () => {
    await page.goto(host + '/');
    await page.locator('html.has-js').waitFor();
    await page.locator('[data-settings-toggle]').click();
    const language = value => page.locator('label:has([data-ui-language-option][value="' + value + '"])');
    const source = value => page.locator('label:has([data-download-line-option][value="' + value + '"])');
    const current = page.locator('[data-download-line-current]');
    const auto = await current.innerText();
    await language('en').click();
    await page.locator('html[data-ui-language=en] #home-heading:text-is("Rhythm game art")').waitFor();
    const hint = page.locator('fieldset:has([data-download-line-option]) .settings-hint');
    assert.match(await hint.innerText(), /Cloudflare/);
    assert.doesNotMatch(await hint.innerText(), /\p{Script=Han}/u);
    await source('ros').click();
    assert.equal(await current.innerText(), 'Preferred: RainYun');
    await source('auto').click();
    assert.equal(await current.innerText(), auto === '下载时自动选择' ? 'Auto at download time' : 'Preferred: Cloudflare');
    await language('zh-CN').click();
    await page.locator('#home-heading:text-is("音游图片下载站")').waitFor();
    assert.equal(await current.innerText(), auto);
  });

  await t.test('English follows client navigation, live filters and the album without changing their values', async () => {
    const language = async value => {
      await page.locator('[data-settings-toggle]').click();
      await page.locator('label:has([data-ui-language-option][value="' + value + '"])').click();
      await page.locator('html[lang="' + value + '"]').waitFor({ state: 'attached' });
      await page.keyboard.press('Escape');
    };
    await page.goto(host + '/search/');
    await language('en');
    assert.doesNotMatch(await page.locator('.discovery-game-row > span').allTextContents().then(values => values.join(' ')), /个分类|曲绘|项/);
    const game = page.locator('[data-search-game] option[value="paradigm-reboot"]');
    assert.equal(await game.textContent(), 'Paradigm: Reboot');
    assert.equal(await page.locator('#browse-paradigm-reboot strong').first().innerText(), 'Paradigm: Reboot');
    await language('zh-CN');
    assert.equal(await game.textContent(), '范式：起源');
    await language('en');
    const updates = page.locator('#site-primary-nav .nav-updates');
    await updates.click();
    await page.locator('html[lang=en] #updates-heading').waitFor();
    assert.equal(await page.locator('#updates-heading').innerText(), 'Updates');
    assert.ok((await page.locator('footer.site-footer').innerText()).includes('Privacy'));
    await page.locator('[data-update-game]').selectOption('phigros');
    await page.waitForFunction(() => /\d+ updates?$/u.test(document.querySelector('[data-update-status]').textContent));
    await language('zh-CN');
    assert.equal(await page.locator('[data-update-game]').inputValue(), 'phigros');
    assert.equal(await page.locator('#updates-heading').innerText(), '更新记录');
    assert.match(await page.locator('[data-update-status]').innerText(), /批更新/);

    await page.goto(host + '/achievements/');
    await language('en');
    await page.locator('#openRack').click();
    const tracks = page.locator('.achievement-book .record');
    const games = page.locator('.achievement-book #games button');
    const total = await tracks.count();
    await games.nth(1).click();
    assert.ok(await tracks.count() < total);
    await games.first().click();
    assert.equal(await tracks.count(), total);
    await language('zh-CN');
    assert.equal(await games.first().innerText(), '全部');
  });

  await t.test('a translated gallery restores the original filter labels after a popover refresh', async () => {
    await page.goto(host + '/arcaea/jacket/');
    const pack = page.locator('.searchable-filter-trigger:visible').first();
    await pack.waitFor();
    const original = await pack.innerText();
    const aria = await pack.getAttribute('aria-label');
    for (const lang of ['en', 'zh-CN']) {
      await page.locator('[data-settings-toggle]').click();
      await page.locator('label:has([data-ui-language-option][value="' + lang + '"])').click();
      await page.locator('html[lang="' + lang + '"]').waitFor({ state: 'attached' });
      await page.keyboard.press('Escape');
      if (lang === 'en') {
        await pack.click();
        await page.keyboard.press('Escape');
        assert.equal(await pack.innerText(), 'All');
      }
    }
    assert.equal(await pack.innerText(), original);
    assert.equal(await pack.getAttribute('aria-label'), aria);
  });

  await t.test('song suggestion keeps its credit across reload, free text remains broader', async () => {
    await page.goto(host + '/search/');
    const input = page.locator('[data-search-entry] input[name=q]');
    await input.fill('Alexandrite');
    await page.locator('[data-search-songs] [role=option]').filter({ hasText: /范式：起源.*onoken/i }).click();
    await page.waitForURL(url => url.searchParams.get('field') === 'song' && url.searchParams.get('credit') === 'onoken');
    await page.reload();
    const cards = page.locator('[data-search-results] .resource-card-link');
    await cards.first().waitFor();
    const exact = await cards.allTextContents();
    assert.ok(exact.every(text => /onoken/i.test(text)));
    await page.goto(host + '/search/?q=Alexandrite');
    await cards.first().waitFor();
    assert.ok(await cards.count() > exact.length);
  });

  await t.test('a group is editable on demand and persists when management closes', async () => {
    await page.goto(host + '/library/');
    const manage = page.locator('[data-library-filter-toggle]');
    await page.locator('[data-library-import]').waitFor();
    assert.ok(await manage.isHidden());
    await page.goto(host + '/search/?q=Tempestissimo');
    const save = page.locator('[data-card-favorite]').first();
    await save.click();
    await page.goto(host + '/library/');
    const group = page.locator('[data-library-set-group]').first();
    await manage.waitFor();
    assert.ok(await group.isHidden());
    await manage.press('Enter');
    await group.click();
    await page.locator('[data-library-group-name]').fill('测试分组');
    await page.locator('[data-library-group-editor] [type=submit]').click();
    await page.locator('[data-library-group]').selectOption({ label: '测试分组' });
    await manage.click();
    assert.equal(await manage.innerText(), '管理收藏 · 1');
    assert.ok(await group.isHidden());
    await page.reload();
    await manage.click();
    assert.ok((await page.locator('[data-library-group] option').allTextContents()).includes('测试分组'));
    await page.goto(host + '/search/?q=Tempestissimo');
    await page.locator('[data-card-favorite][aria-pressed=true]').click();
  });

  await t.test('a history change in another tab keeps the selected favorites', async () => {
    await page.goto(host + '/search/?q=Alexandrite');
    const resizeCards = async density => {
      await page.locator('[data-settings-toggle]').click();
      await page.locator('[data-card-density] label:has(input[value="' + density + '"])').click();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('[data-search-results]').getAttribute('data-density'), density);
    };
    await resizeCards('compact');
    await page.reload();
    await page.locator('[data-search-results][data-density="compact"] .resource-card-link').first().waitFor();
    await page.locator('[data-card-favorite]').first().click();
    assert.equal(await page.locator('[data-card-favorite]').first().getAttribute('aria-pressed'), 'true');
    await page.locator('[data-card-favorite]').nth(1).click();
    await resizeCards('normal');
    await page.goto(host + '/library/');
    const choices = page.locator('[data-select-resource]');
    await choices.nth(1).waitFor();
    await choices.first().click();
    await choices.nth(1).click();
    const selected = page.locator('[data-select-resource][aria-pressed=true]');
    const key = 'rhythm-archive-library-v1';
    const other = await context.newPage();
    try {
      await other.goto(host + '/games/');
      await other.locator('html.has-js').waitFor();
      await page.evaluate(key => {
        window.storageReceived = false;
        window.addEventListener('storage', event => {
          if (event.key === key) requestAnimationFrame(() => { window.storageReceived = true; });
        });
      }, key);
      await other.evaluate(key => {
        const data = JSON.parse(localStorage.getItem(key));
        data.history = [data.favorites[0]];
        localStorage.setItem(key, JSON.stringify(data));
      }, key);
      await page.waitForFunction(() => window.storageReceived);
      assert.equal(await selected.count(), 2);
      await other.evaluate(key => {
        const data = JSON.parse(localStorage.getItem(key));
        data.favorites.pop();
        localStorage.setItem(key, JSON.stringify(data));
      }, key);
      await choices.nth(1).waitFor({ state: 'detached' });
      assert.equal(await selected.count(), 1);
    } finally { await other.close(); }
  });

  await t.test('history confirmation keeps later visits and favorites from another tab', async () => {
    const key = 'rhythm-archive-library-v1';
    const [first, second] = await data('galleries/arcaea/jacket.json');
    const other = await context.newPage();
    try {
      await page.evaluate(key => localStorage.removeItem(key), key);
      await other.goto(host + first.route);
      await other.locator('[data-favorite-toggle]').waitFor();
      await page.goto(host + '/library/?tab=history');
      const cards = page.locator('[data-library-grid] [data-resource-card]');
      await cards.first().waitFor();
      await page.locator('[data-history-tools-toggle]').click();
      await page.locator('[data-history-game]').selectOption('arcaea');
      await page.locator('[data-history-delete]').click();
      const accept = page.locator('[data-library-accept]');
      await accept.waitFor();
      assert.equal(await accept.innerText(), '删除 1 条记录');
      await other.goto(host + second.route);
      await other.locator('[data-favorite-toggle]').click();
      await cards.nth(1).waitFor({ state: 'attached' });
      assert.equal(await cards.first().getAttribute('data-resource-id'), second.resourceId);
      assert.equal(await accept.innerText(), '删除 1 条记录');
      await accept.click();
      await cards.nth(1).waitFor({ state: 'detached' });
      const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
      assert.deepEqual(saved.history.map(item => item.id), [second.resourceId]);
      assert.deepEqual(saved.favorites.map(item => item.id), [second.resourceId]);
      await page.locator('[data-history-tools-toggle]').click();
      await page.locator('[data-clear-history]').click();
      await page.keyboard.press('Escape');
      await accept.waitFor({ state: 'hidden' });
      assert.equal(await cards.count(), 1);
      assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key), saved);
    } finally { await other.close(); }
  });

  await t.test('favorite import merges with visits and saves made while confirming', async () => {
    const key = 'rhythm-archive-library-v1';
    const [item, incoming] = await data('galleries/arcaea/jacket.json');
    const backup = { format: 'rhythm-archive-favorites', version: 1, favorites: [{
      id: item.resourceId, game: 'arcaea', category: 'jacket', title: item.displayTitle, at: Date.now() - 1000,
    }] };
    const other = await context.newPage();
    try {
      await page.evaluate(key => localStorage.removeItem(key), key);
      await page.goto(host + '/library/');
      await page.locator('[data-library-import]').waitFor();
      await page.locator('[data-library-file]').setInputFiles({
        name: 'favorites.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
      });
      const accept = page.locator('[data-library-accept]');
      await accept.waitFor();
      await other.goto(host + incoming.route);
      await other.locator('[data-favorite-toggle]').click();
      const cards = page.locator('[data-library-grid] [data-resource-card]');
      await cards.first().waitFor({ state: 'attached' });
      await accept.click();
      await cards.nth(1).waitFor();
      const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
      assert.deepEqual(saved.history.map(entry => entry.id), [incoming.resourceId]);
      assert.deepEqual(saved.favorites.map(entry => entry.id), [incoming.resourceId, item.resourceId]);
    } finally { await other.close(); }
  });

  await t.test('image filters work without keywords and survive a collapsed panel and reload', async () => {
    await page.goto(host + '/search/');
    await page.locator('[data-discovery-scope-trigger]').click();
    assert.ok(await page.locator('[data-color-open]').isHidden());
    await page.locator('[data-search-shape]').selectOption('square');
    await page.locator('[data-search-size]').selectOption('1024');
    await page.locator('[data-discovery-apply]').click();
    await page.locator('[data-search-results] .resource-card-link').first().waitFor();
    const toggle = page.locator('[data-image-filters-toggle]');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    await page.locator('[data-search-size]').focus();
    await page.keyboard.press('Escape');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.ok(await toggle.evaluate(button => button === document.activeElement));
    assert.equal(await page.locator('[data-image-count]').textContent(), '2');
    const url = new URL(page.url());
    assert.equal(url.searchParams.get('shape'), 'square');
    assert.equal(url.searchParams.get('minEdge'), '1024');
    await page.reload();
    await page.locator('[data-search-results] .resource-card-link').first().waitFor();
    assert.equal(await page.locator('[data-search-shape]').inputValue(), 'square');
    assert.equal(await page.locator('[data-search-size]').inputValue(), '1024');
    await page.locator('[data-discovery-reset]').click();
    await page.locator('[data-discovery-scope-trigger]').waitFor();
    assert.equal(await page.locator('[data-search-size]').inputValue(), '');
    await page.goto(host + '/search/?shape=portrait');
    await page.locator('[data-search-results] .resource-card-link').first().waitFor();
    await page.locator('[data-search-shape]').focus();
    await page.locator('[data-search-shape]').selectOption('');
    await page.locator('[data-discovery-scope-trigger]').waitFor();
    assert.ok(await page.locator('[data-search-entry] input[name=q]').evaluate(input => input === document.activeElement));
  });

  await t.test('Rotaeno gallery keeps decimal chart constants distinct from compact numeric names', async () => {
    await page.goto(host + '/rotaeno/jacket/?q=11.5+Silentroom');
    await page.locator('[data-gallery-root][data-gallery-initialized]').waitFor();
    const card = page.locator('[data-resource-card]').filter({ hasText: '9876734123' });
    await card.waitFor();
    const input = page.locator('[data-gallery-search]');
    await input.fill('115');
    await page.waitForURL(url => url.searchParams.get('q') === '115');
    assert.equal(await card.count(), 0);
    await input.fill('11.5 Silentroom');
    await card.waitFor();
  });

  await t.test('Milthm filters use the same original for both shape and long edge across variants', async () => {
    await page.goto(host + '/search/?q=Houen+Ranka&shape=square');
    const card = page.locator('[data-search-results] [data-resource-id="2a456db6-78cd-737e-ae61-ee2ae3fb1aef"][data-resource-card]');
    const size = page.locator('[data-search-size]');
    const empty = page.locator('[data-search-empty]');
    // Its square original is 1080×1080. Only the landscape version reaches 1920.
    await card.waitFor();
    await size.selectOption('1920');
    await empty.waitFor();
    assert.equal(await card.count(), 0);
    const params = new URL(page.url()).searchParams;
    assert.equal(params.get('shape'), 'square');
    assert.equal(params.get('minEdge'), '1920');
    await page.reload();
    await empty.waitFor();
    await size.selectOption('1024');
    await card.waitFor();
  });

  await t.test('an exact artist survives category changes and reload until explicitly cleared', async () => {
    await page.goto(host + '/search/');
    await page.locator('[data-search-entry] input[name=q]').fill('-45');
    await page.locator('[data-search-artists] [role=option] > span:text-is("-45")').click();
    await page.waitForURL(url => url.searchParams.get('field') === 'artist');
    const category = page.locator('[data-search-category]');
    const cards = page.locator('[data-search-results] .resource-card-link');
    const empty = page.locator('[data-search-empty]');
    const clear = page.locator('[data-search-identity-clear]');
    const checkScope = expected => {
      const params = new URL(page.url()).searchParams;
      assert.equal(params.get('q'), '-45');
      assert.equal(params.get('category'), expected);
      assert.equal(params.get('field'), 'artist');
    };
    await category.selectOption('rizcard');
    checkScope('rizcard');
    await empty.waitFor();
    assert.equal(await cards.count(), 0);
    await page.reload();
    await empty.waitFor();
    checkScope('rizcard');
    assert.ok(await clear.isVisible());
    await category.selectOption('jacket');
    await cards.first().waitFor();
    checkScope('jacket');
    assert.ok((await cards.allTextContents()).every(text => text.includes('-45')));
    await category.selectOption('rizcard');
    await empty.waitFor();
    await clear.click();
    await cards.filter({ hasText: 'Layout 00045' }).waitFor();
    const params = new URL(page.url()).searchParams;
    assert.equal(params.get('field'), null);
    assert.equal(params.get('q'), '-45');
    assert.equal(params.get('category'), 'rizcard');
    assert.ok(await clear.isHidden());
  });

  await t.test('loaded previews can be grouped by color without affecting the search', async () => {
    await page.goto(host + '/search/?q=Tempestissimo');
    const image = page.locator('[data-search-results] .resource-card-media img').first();
    await image.scrollIntoViewIfNeeded();
    await page.waitForFunction(img => img.complete && img.naturalWidth > 0, await image.elementHandle());
    const url = page.url();
    assert.ok(await page.locator('[data-color-open]').isHidden());
    await page.locator('[data-image-filters-toggle]').click();
    await page.locator('[data-color-open]').click();
    await page.locator('[data-color-filters] button').nth(1).click();
    await page.locator('[data-color-results] a').first().waitFor();
    await page.keyboard.press('Escape');
    await page.locator('[data-color-dialog]').waitFor({ state: 'hidden' });
    assert.equal(page.url(), url);
  });

  await t.test('following a color result keeps the filtered list, neighbors and return focus', async () => {
    await page.goto(host + '/search/?q=world&shape=square');
    const image = page.locator('[data-search-results] .resource-card-media img').first();
    await image.scrollIntoViewIfNeeded();
    await page.waitForFunction(img => img.complete && img.naturalWidth > 0, await image.elementHandle());
    const original = page.url();
    const cards = page.locator('[data-search-results] [data-resource-card]');
    const ids = await cards.evaluateAll(nodes => nodes
      .sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft).map(node => node.dataset.resourceId));
    assert.ok(ids.length > 1);
    // The square filter from the URL already expands the image controls.
    assert.equal(await page.locator('[data-image-filters-toggle]').getAttribute('aria-expanded'), 'true');
    await page.locator('[data-color-open]').click();
    const preview = page.locator('[data-color-results] a').first();
    await preview.waitFor();
    const selected = await preview.getAttribute('data-resource-id');
    const index = ids.indexOf(selected);
    assert.ok(index >= 0);
    await preview.locator('img').click();
    await page.locator('[data-detail-navigation]:visible').waitFor();
    assert.ok(new URL(page.url()).searchParams.get('list'));
    assert.equal(await page.locator('[data-detail-position]').innerText(), (index + 1) + ' / ' + ids.length);
    const neighbor = page.locator(index > 0 ? '[data-detail-previous]' : '[data-detail-next]');
    assert.ok((await neighbor.getAttribute('href')).includes(ids[index > 0 ? index - 1 : index + 1]));
    await page.locator('[data-detail-return]').click();
    await page.waitForURL(original);
    await page.waitForFunction(id => document.activeElement?.closest('[data-resource-card]')?.dataset.resourceId === id, selected);
  });

  await t.test('a shared variant restores the correct download and supports stepping', async () => {
    await page.goto(host + '/r/ec396b44-893f-7eb2-8457-4b2bc82c4cfa/?variant=obsolete');
    const dropdown = page.locator('[data-variant-dropdown]');
    await page.locator('[data-image-tools]').waitFor();
    const ids = await dropdown.locator('option').evaluateAll(options => options.map(o => o.value));
    assert.equal(await dropdown.inputValue(), ids[0]);
    const preview = page.locator('[data-variant-panel]:visible img[data-detail-image]').first();
    await preview.waitFor();
    const defaultUrl = await preview.evaluate(img => img.currentSrc || img.src);
    assert.ok(defaultUrl);
    await dropdown.selectOption(ids[6]);
    await page.waitForURL(url => url.searchParams.get('variant') === ids[6]);
    const images = new Set();
    const recordImage = request => { if (request.resourceType() === 'image') images.add(request.url()); };
    page.on('request', recordImage);
    await page.reload();
    await page.locator('[data-image-tools]').waitFor();
    await preview.evaluate(img => img.decode());
    page.off('request', recordImage);
    assert.ok(images.has(await preview.evaluate(img => img.currentSrc)));
    assert.ok(!images.has(defaultUrl), 'shared variant should not request the default preview');
    const active = page.locator('[data-download-panel]:visible');
    assert.equal(await active.getAttribute('data-download-variant'), ids[6]);
    await page.locator('[data-image-step="1"]').click();
    assert.equal(await active.getAttribute('data-download-variant'), ids[7]);
    await page.goto(host + '/');
    const resume = page.locator('[data-home-resume]');
    await resume.waitFor();
    assert.equal(new URL(await resume.getAttribute('href'), host).searchParams.get('variant'), ids[7]);
    await resume.click();
    await page.locator('[data-image-tools]').waitFor();
    assert.equal(await dropdown.inputValue(), ids[7]);
  });

  await t.test('image source panels are named by the active keyboard tab', async () => {
    await page.goto(host + '/r/e112b39b-37ea-7860-aceb-3f4ad3746294/');
    const original = page.getByRole('tab', { name: '原图', exact: true });
    const upscaled = page.getByRole('tab', { name: '超分版', exact: true });
    await page.getByRole('tabpanel', { name: '原图', exact: true }).waitFor();
    await original.press('ArrowRight');
    await page.getByRole('tabpanel', { name: '超分版', exact: true }).waitFor();
    assert.equal(await upscaled.getAttribute('aria-selected'), 'true');
    await upscaled.press('Home');
    assert.equal(await original.getAttribute('aria-selected'), 'true');
  });

  await t.test('ZIP includes every original even when a variant contains two files', async () => {
    await page.goto(host + '/r/a19690dd-b3a6-788a-945f-bbd10b31da00/');
    const originals = await page.locator('[data-download-kind=original]').evaluateAll(items => items.map(i => i.dataset.downloadFilename));
    await page.locator('[data-image-choose]').click();
    const choices = page.locator('[data-image-choices] input');
    await choices.first().waitFor();
    assert.equal(await choices.count(), originals.length);
    for (const box of await choices.all()) await box.check();
    const [zip] = await Promise.all([page.waitForEvent('download'), page.locator('[data-pick-zip]').click()]);
    const files = unzipSync(await readFile(await zip.path()));
    assert.deepEqual(Object.keys(files).sort(), originals.sort());
    for (const bytes of Object.values(files)) assert.deepEqual(Buffer.from(bytes), fixture);
    await page.keyboard.press('Escape');
  });

  await t.test('the image picker follows the saved mode and routes both files as one ZIP', async t => {
    await page.goto(host + '/r/11743082-897f-7efe-9056-a69519a55dd7/');
    // Support both the original automatic preference and the optional per-ZIP routing service.
    const adaptive = await page.locator('[data-download-line-current]').textContent() === '下载时自动选择';
    const decisions = [], files = [];
    const intercept = route => {
      const request = route.request();
      if (request.url().endsWith('/v1/download-route')) {
        decisions.push(request.postDataJSON());
        return route.fulfill({ json: { line: 'ros' } });
      }
      files.push(new URL(request.url()).pathname);
      return route.fulfill({ body: fixture, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': host } });
    };
    await page.route('**/__picker__/**', intercept);
    t.after(async () => {
      await page.unroute('**/__picker__/**', intercept);
      await page.evaluate(() => localStorage.removeItem('rhythm-archive-download-line'));
    });
    const indices = [0, 3];
    const bytes = await page.locator('[data-download-kind=original]').evaluateAll((buttons, indices) => {
      document.documentElement.dataset.statsApiUrl = location.origin + '/__picker__';
      return indices.reduce((sum, index) => {
        const data = buttons[index].dataset;
        data.downloadUrl = 'https://dl.rhythmarchive.top/__picker__/r2/' + index;
        data.backupUrl = 'https://rhythm-assets.cn-nb1.rains3.com/__picker__/ros/' + index;
        return sum + Number(data.fileBytes);
      }, 0);
    }, indices);
    assert.ok(Number.isSafeInteger(bytes) && bytes > 0);
    const open = page.locator('[data-image-choose]');
    const line = page.locator('[data-picker-line] select');
    await open.click();
    for (const index of indices) await page.locator('[data-image-choices] input').nth(index).check();
    assert.equal(await line.inputValue(), 'auto');
    const download = async expected => {
      const [zip] = await Promise.all([page.waitForEvent('download'), page.locator('[data-pick-zip]').click()]);
      const entries = Object.values(unzipSync(await readFile(await zip.path())));
      assert.equal(entries.length, 2);
      for (const entry of entries) assert.deepEqual(Buffer.from(entry), fixture);
      assert.deepEqual(files.splice(0).sort(), indices.map(index => '/__picker__/' + expected + '/' + index));
    };
    await download(adaptive ? 'ros' : 'r2');
    assert.deepEqual(decisions.splice(0), adaptive ? [{ bytes }] : []);
    for (const source of ['ros', 'r2']) {
      await line.selectOption(source);
      await download(source);
      assert.deepEqual(decisions, []);
    }
    await page.keyboard.press('Escape');
    await page.locator('[data-settings-toggle]').click();
    await page.locator('label:has([data-download-line-option][value="ros"])').click();
    await page.keyboard.press('Escape');
    await open.click();
    assert.equal(await line.inputValue(), 'ros');
    assert.ok(await line.locator('[value=auto]').isDisabled());
    await page.keyboard.press('Escape');
  });

  await t.test('landscape comparison slider remains reachable and zoom resets', async () => {
    await page.setViewportSize({ width: 720, height: 320 });
    await page.goto(host + '/r/01a00090-75a2-7e7f-a8ca-a7477fccd682/');
    await page.locator('[data-image-compare]').click();
    await page.locator('[data-compare-stage]').waitFor();
    const slider = page.locator('[data-divider]');
    await slider.click();
    await slider.press('End');
    assert.equal(await slider.inputValue(), '100');
    await page.keyboard.press('Escape');
    const open = page.locator('[data-lightbox-open]:visible').first();
    await open.click();
    await page.locator('[data-zoom="1"]').click();
    await page.locator('[data-lightbox-image].is-zoomed').waitFor();
    await page.keyboard.press('Escape');
    await open.click();
    await page.locator('[data-lightbox-image]:visible').waitFor();
    assert.equal(await page.locator('[data-lightbox-image].is-zoomed').count(), 0);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await t.test('following a game stays local and links to its filtered timeline', async () => {
    await page.goto(host + '/');
    const open = page.locator('[data-follow-open]');
    const links = page.locator('[data-follow-game]:visible');
    await open.click();
    const box = page.locator('[data-following] input').first();
    const game = await box.inputValue();
    await box.check();
    await page.keyboard.press('Escape');
    assert.equal(await links.count(), 0);
    await open.click();
    assert.equal(await box.isChecked(), false);
    await box.check();
    await page.locator('[data-following] [type=submit]').click();
    await page.reload();
    await links.first().waitFor();
    assert.equal(await links.count(), 1);
    // Changes from another tab should not undo edits in an open dialog.
    const boxes = page.locator('[data-following] input');
    if (await boxes.count() >= 3) {
      await open.click();
      await boxes.nth(1).check();
      const other = await context.newPage();
      try {
        await other.goto(host + '/');
        await other.locator('[data-follow-open]').click();
        await other.locator('[data-following] input').nth(2).check();
        await other.locator('[data-following] [type=submit]').click();
        await page.waitForFunction(() => document.querySelectorAll('[data-following] input')[2].checked);
        assert.ok(await boxes.nth(1).isChecked());
        await page.locator('[data-following] [type=submit]').click();
        await page.reload();
        await links.nth(2).waitFor();
        assert.equal(await links.count(), 3);
      } finally { await other.close(); }
    }
    await links.first().click();
    await page.waitForURL(url => url.pathname.endsWith('/updates/') && url.searchParams.get('game') === game);
    await page.waitForFunction(game => document.querySelector('[data-update-game]')?.value === game, game);
  });

  await t.test('a single Rizline variant can pack its four originals without variant navigation', async () => {
    await page.goto(host + '/r/11ed954c-804d-78a5-a5db-8b689412b303/');
    const names = await page.locator('[data-download-kind=original]').evaluateAll(items => items.map(item => item.dataset.downloadFilename));
    assert.equal(names.length, 4);
    assert.equal(await page.locator('[data-variant-select], [data-image-step]').count(), 0);
    const picker = page.locator('[data-image-choose]');
    assert.equal(await picker.count(), 1);
    await picker.click();
    const boxes = page.locator('[data-image-choices] input');
    await boxes.first().waitFor();
    assert.equal(await boxes.count(), 4);
    for (const box of await boxes.all()) await box.check();
    const [zip] = await Promise.all([page.waitForEvent('download'), page.locator('[data-pick-zip]').click()]);
    const files = unzipSync(await readFile(await zip.path()));
    assert.deepEqual(Object.keys(files).sort(), names.sort());
    for (const bytes of Object.values(files)) assert.deepEqual(Buffer.from(bytes), fixture);
    await page.keyboard.press('Escape');
  });

  await t.test('lightbox arrows pan to the edges and resume navigation after zoom reset', async () => {
    await page.goto(host + '/phigros/story-cg/');
    await page.locator('[data-gallery-initialized]:not([aria-busy=true]) .resource-card-link').first().click();
    const next = await page.locator('a[data-detail-next]').getAttribute('href');
    assert.ok(next);
    const current = page.url();
    await page.locator('[data-lightbox-open]:visible').first().press('Enter');
    await page.locator('[data-zoom="1"]').press('Enter');
    const image = page.locator('[data-lightbox-image].is-zoomed');
    await image.waitFor();
    for (const key of ['ArrowDown', 'ArrowRight']) {
      for (let step = 0; step < 8; step++) await page.keyboard.press(key);
    }
    assert.equal(page.url(), current);
    assert.ok(await image.evaluate(img => {
      const offset = new DOMMatrix(img.style.transform);
      return img.clientWidth > 0 && img.clientHeight > 0 &&
        Math.abs(offset.e + img.clientWidth / 4) < 0.01 && Math.abs(offset.f + img.clientHeight / 4) < 0.01;
    }));
    await page.locator('[data-zoom="0"]').press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.waitForURL(next);
    await page.locator('[data-lightbox-image]:visible').waitFor();
    await page.keyboard.press('Escape');
  });

  await t.test('a credit query includes only the exact credited artist across games', async () => {
    const entries = await data('credits.json');
    const { artist } = entries.find(entry => entry.artist);
    await page.goto(host + '/credits/?artist=' + encodeURIComponent(artist));
    const links = page.locator('[data-credits-grid] .resource-card-link');
    await links.first().waitFor();
    const ids = await links.evaluateAll(items => items.map(a => a.pathname.split('/')[2]));
    const matches = entries.filter(entry => entry.artist === artist);
    assert.equal(ids.length, Math.min(24, matches.length));
    assert.ok(ids.every(id => matches.some(entry => entry.resourceId === id)));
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
