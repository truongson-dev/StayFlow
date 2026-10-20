// Public-only regression against the packaged Console through its public edge.
// reCAPTCHA is a provider fixture: this verifies wiring, not Google acceptance.
/* global document, getComputedStyle, requestAnimationFrame */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { browserOptions } from './browser-fixture.ts';
import { LOCALIZED_ROUTES } from '../../app/console/src/shared/landing-routing/localized-routes.ts';

const frontend = fileURLToPath(new URL('../..', import.meta.url));
const publicRoot = resolve(frontend, 'app/console/public/landing-page');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const routes = ['/', '/dung-thu', '/brochure', ...LOCALIZED_ROUTES.map(({ path }) => path), '/ung-dung'];
const comparisons = new Set([
  '/',
  '/dung-thu',
  '/brochure',
  '/chinh-sach-bao-mat',
  '/huong-dan-su-dung/trang-quan-tri',
]);
async function readyForScreenshot(page) {
  await page.locator('main').waitFor();
  if (new URL(page.url()).pathname.endsWith('/brochure')) {
    await page.locator('.pg-canvas').first().waitFor();
    await page.locator('.loader').waitFor({ state: 'hidden' });
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const image of document.images) image.loading = 'eager';
    await Promise.race([
      Promise.all([...document.images].map((image) => image.decode())),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Public images did not decode')), 30_000)),
    ]);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}
async function files(directory, prefix = '') {
  const found = [];
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const relative = `${prefix}${item.name}`;
    if (item.isDirectory()) found.push(...(await files(resolve(directory, item.name), `${relative}/`)));
    else found.push(relative);
  }
  return found;
}
const captchaFixture = `window.grecaptcha = {
  render(host, options) {
    document.documentElement.dataset.captchaKey = options.sitekey;
    options.callback('local-captcha-fixture-token');
    return 0;
  }, reset() {}
}; window.__stayflowRecaptchaReady();`;

export async function verifyLanding({ origin, baseline, shots = process.env.SHOTS || '/tmp/landing-shots', siteKey }) {
  await mkdir(shots, { recursive: true });
  const root = await fetch(`${origin}/landing-page/`);
  assert.equal(root.status, 200);
  const csp = root.headers.get('content-security-policy');
  assert(csp && !/script-src[^;]*unsafe-inline/.test(csp));
  assert.equal(root.headers.get('referrer-policy'), 'no-referrer');
  if (baseline) {
    const before = await fetch(`${baseline}/landing-page/`);
    assert.equal(csp, before.headers.get('content-security-policy'));
  }
  const assets = [];
  for (const file of await files(publicRoot)) {
    const urlPath = file.split('/').map(encodeURIComponent).join('/');
    const response = await fetch(`${origin}/landing-page/${urlPath}`);
    assert.equal(response.status, 200, file);
    const expected = await readFile(resolve(publicRoot, file));
    assert.equal(digest(Buffer.from(await response.arrayBuffer())), digest(expected), file);
    assert.equal(response.headers.get('content-security-policy'), csp, file);
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer', file);
    if (file.startsWith('download/')) assert.equal(response.headers.get('content-disposition'), 'attachment', file);
    if (baseline) {
      const before = await fetch(`${baseline}/landing-page/${urlPath}`);
      assert.equal(
        response.headers.get('content-type')?.split(';')[0],
        before.headers.get('content-type')?.split(';')[0],
        file,
      );
    }
    assets.push({ file, bytes: expected.length, sha256: digest(expected) });
  }
  for (const path of [
    '/missing-static.svg',
    '/qr/missing.svg',
    '/download/missing',
    '/brochure/downloads/missing.pdf',
  ]) {
    const response = await fetch(`${origin}/landing-page${path}`);
    assert.equal(response.status, 404, path);
  }
  const browser = await chromium.launch(browserOptions());
  const checked = [];
  try {
    // A cold direct document link must wait for fonts discovered after dynamic mount.
    const anchorContext = await browser.newContext({ viewport: { width: 320, height: 900 } });
    try {
      const anchorPage = await anchorContext.newPage();
      await anchorPage.goto(`${origin}/landing-page/chinh-sach-bao-mat#du-lieu-xu-ly`);
      await anchorPage.waitForFunction(() => {
        const section = document.getElementById('du-lieu-xu-ly');
        return (
          section &&
          document.fonts.status === 'loaded' &&
          Math.abs(section.getBoundingClientRect().top - parseFloat(getComputedStyle(section).scrollMarginTop)) < 16
        );
      });
    } finally {
      await anchorContext.close();
    }
    for (const width of [1440, 390]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        locale: 'vi-VN',
        reducedMotion: 'reduce',
      });
      await context.route('https://www.google.com/recaptcha/api.js*', (route) =>
        route.fulfill({ contentType: 'application/javascript', body: captchaFixture }),
      );
      const pricesPath = '/api/subscriptions/public/prices';
      await context.route(origin + pricesPath, async (route) => {
        assert.equal(route.request().method(), 'GET');
        assert.equal(route.request().headers().authorization, undefined);
        await route.fulfill({
          json: [
            {
              code: 'PRO',
              prices: [
                { months: 1, amount: 449000, currency: 'VND' },
                { months: 3, amount: 1280000, currency: 'VND' },
              ],
            },
          ],
        });
      });
      const page = await context.newPage();
      const errors = [];
      const api = [];
      const failedAssets = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('response', (response) => {
        const url = new URL(response.url());
        if (url.origin === origin && response.status() >= 400) failedAssets.push(url.pathname);
      });
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.origin === origin && url.pathname.startsWith('/api/')) api.push(url.pathname);
      });
      for (const path of routes) {
        const response = await page.goto(`${origin}/landing-page${path}`);
        assert.equal(response.status(), 200, path);
        await page.locator('.website-shell').waitFor();
        if (path === '/') {
          // Reduced motion must expose the hero immediately, without delayed entrance frames.
          const hero = await page.locator('#top').evaluate((section) => {
            const heading = section.querySelector('h1');
            return {
              headingVisible:
                heading && [...heading.children].every((child) => Number(getComputedStyle(child).opacity) === 1),
              animated: section
                .getAnimations({ subtree: true })
                .filter((animation) => animation.playState === 'running').length,
            };
          });
          assert(hero.headingVisible, 'Reduced-motion hero copy must be visible immediately');
          assert.equal(hero.animated, 0, 'Reduced-motion hero must not run entrance/float animations');
          const pricing = page.locator('#bang-gia');
          await pricing.getByText('449.000đ', { exact: true }).waitFor();
          await pricing.getByRole('button', { name: '3 tháng', exact: true }).click();
          await pricing.getByText('1.280.000đ', { exact: true }).waitFor();
          await pricing.getByRole('button', { name: '1 tháng', exact: true }).click();
        }
        if (path === '/ung-dung') await page.waitForURL('**/landing-page/#ung-dung');
        assert(new URL(page.url()).pathname.startsWith('/landing-page'), page.url());
        if (siteKey)
          assert.equal(
            await page
              .locator('#__NEXT_DATA__')
              .evaluate((node) => JSON.parse(node.textContent).props.pageProps.captchaSiteKey),
            siteKey,
          );
        if (path === '/' || path === '/dung-thu') {
          await page.waitForFunction(() => document.documentElement.dataset.captchaKey);
          if (siteKey) assert.equal(await page.evaluate(() => document.documentElement.dataset.captchaKey), siteKey);
          assert.equal(await page.locator('a[href="/console"]').count(), 1);
        }
        await readyForScreenshot(page);
        const name = path === '/' ? 'home' : path.slice(1).replaceAll('/', '-');
        await page.screenshot({ path: resolve(shots, `${width}-${name}.png`), fullPage: true, animations: 'disabled' });
        checked.push({ width, path, status: response.status() });
        if (baseline && comparisons.has(path)) {
          const before = await context.newPage();
          await before.goto(`${baseline}/landing-page${path}`);
          await before.locator('.website-shell').waitFor();
          await readyForScreenshot(before);
          await before.screenshot({
            path: resolve(shots, `before-${width}-${name}.png`),
            fullPage: true,
            animations: 'disabled',
          });
          await before.close();
        }
      }
      await page.goto(`${origin}/landing-page/unknown-page`);
      await page.getByRole('heading', { name: '404', exact: true }).waitFor();
      for (const hash of ['ung-dung', 'xem-demo']) {
        await page.goto(`${origin}/landing-page/#${hash}`);
        await page.locator(`#${hash}`).waitFor();
        assert.equal(new URL(page.url()).hash, `#${hash}`);
      }
      assert.deepEqual(errors, [], 'Landing JavaScript errors');
      assert.deepEqual(failedAssets, [], 'Landing resources must load, including CSS backgrounds');
      assert(api.includes(pricesPath), 'Landing reads published prices');
      assert(
        api.every((path) => path === pricesPath),
        'Landing only invokes the public prices API before submission',
      );
      let submitted;
      await context.route(`${origin}/api/support/trial-requests`, async (route) => {
        assert.equal(route.request().method(), 'POST');
        submitted = route.request().postDataJSON();
        await route.fulfill({
          status: 201,
          json: { id: 'fixture', code: 'TR-fixture', status: 'OPEN', createdAt: '2026-10-30T00:00:00Z' },
        });
      });
      await page.goto(`${origin}/landing-page/dung-thu`);
      await page.waitForFunction(() => document.documentElement.dataset.captchaKey);
      for (const [name, value] of Object.entries({
        fullname: 'Public trial fixture',
        phone: '0901234567',
        email: 'trial@example.test',
        need: 'Trial fixture',
      })) {
        await page.locator(`[name="${name}"]`).fill(value);
      }
      const sent = page.waitForResponse(`${origin}/api/support/trial-requests`);
      await page.locator('button[type="submit"]').click();
      assert.equal((await sent).status(), 201);
      assert.equal(submitted.captchaToken, 'local-captcha-fixture-token');
      assert.deepEqual(
        api.filter((path) => path !== pricesPath),
        ['/api/support/trial-requests'],
      );
      await context.close();
    }
  } finally {
    await browser.close();
  }
  const report = {
    routes: checked,
    assets,
    csp,
    authenticatedApiCalls: 0,
    captcha: 'provider fixture; runtime key verified when supplied',
  };
  await writeFile(resolve(shots, 'verification.json'), JSON.stringify(report, null, 2));
  return report;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const report = await verifyLanding({
    origin: process.argv[2],
    baseline: process.argv[3],
    siteKey: process.env.RECAPTCHA_SITE_KEY,
  });
  console.info(`Landing verified: ${report.routes.length} route/viewports, ${report.assets.length} static files`);
}
