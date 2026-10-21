// Run against a local dev/preview URL, including its deployment base path.
/* global document, location, getComputedStyle, innerWidth, innerHeight */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const base = process.argv[2]?.replace(/\/$/, '');
assert(base, 'Usage: pnpm --filter @repo/console test:policy-browser <website-base-url>');
const output = resolve(process.env.SHOTS || '/tmp/landing-shots', 'policy-browser');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  ...(process.env.FE_BROWSER_EXECUTABLE ? { executablePath: process.env.FE_BROWSER_EXECUTABLE } : {}),
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));

async function assertSection(id) {
  await page.waitForFunction((sectionId) => location.hash === `#${sectionId}`, id);
  await page.evaluate(() => document.fonts.ready);
  // Wait for the native scroll and reveal to reach the responsive anchor offset.
  await page.waitForFunction((sectionId) => {
    const section = document.getElementById(sectionId);
    const margin = parseFloat(getComputedStyle(section).scrollMarginTop);
    // The reveal translates sections by 14px while the browser resolves an anchor.
    return Math.abs(section.getBoundingClientRect().top - margin) < 16;
  }, id);
  const state = await page.evaluate((sectionId) => {
    const heading = document.querySelector(`#${sectionId} h2`).getBoundingClientRect();
    const bar = document.querySelector('main button[aria-expanded]');
    const bottom =
      innerWidth < 1024
        ? bar.getBoundingClientRect().bottom
        : document.querySelector('header').getBoundingClientRect().bottom;
    return {
      hash: location.hash,
      clear: heading.top > bottom && heading.top < innerHeight,
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  }, id);
  assert.equal(state.hash, `#${id}`);
  assert(state.clear, `Heading hidden by navigation: ${JSON.stringify(state)}`);
  assert(!state.overflow, 'Document overflows horizontally');
}

try {
  for (const [lang, route] of [
    ['vi', '/chinh-sach-bao-mat'],
    ['en', '/privacy-policy'],
    ['ko', '/ko/privacy-policy'],
  ]) {
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      // A same-URL goto may only change the hash; exercise a fresh direct load at each width.
      await page.goto('about:blank');
      await page.goto(`${base}${route}#du-lieu-xu-ly`);
      await assertSection('du-lieu-xu-ly');
      assert.equal(await page.locator('article section[id]').count(), 12);
      assert.match(await page.locator('#du-lieu-xu-ly').innerText(), /PMS/);
      assert.equal(await page.locator('article a[href="mailto:info@diid.vn"]').count(), 3);
      await page.screenshot({ path: resolve(output, `${lang}-${width}.png`), animations: 'disabled' });
    }
  }
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('about:blank');
    await page.goto(`${base}/chinh-sach-bao-mat#du-lieu-xu-ly`);
    await assertSection('du-lieu-xu-ly');
    for (const [label, route] of [
      ['English', '/privacy-policy'],
      ['한국어', '/ko/privacy-policy'],
      ['Tiếng Việt', '/chinh-sach-bao-mat'],
    ]) {
      await page.getByRole('button', { name: /^Language:/ }).click();
      await page.getByRole('menuitemradio', { name: label, exact: true }).click();
      await page.waitForURL(`${base}${route}#du-lieu-xu-ly`);
      await assertSection('du-lieu-xu-ly');
    }
    if (width < 1024) await page.getByRole('button', { name: /Mục lục chính sách/ }).click();
    await page
      .getByRole('link', { name: '10. Trách nhiệm của Khách hàng và DiiD', exact: true })
      .filter({ visible: true })
      .click();
    await assertSection('trach-nhiem');
    await page
      .locator('#bao-ve-du-lieu')
      .evaluate((section) => section.scrollIntoView({ behavior: 'instant', block: 'start' }));
    await assertSection('bao-ve-du-lieu');
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('about:blank');
  await page.goto(`${base}/chinh-sach-bao-mat#du-lieu-xu-ly`);
  await assertSection('du-lieu-xu-ly');
  await page.getByRole('button', { name: /Mục lục chính sách/ }).click();
  await page.getByRole('link', { name: '6. Bảo vệ dữ liệu cá nhân', exact: true }).first().click();
  await assertSection('bao-ve-du-lieu');
  await page.getByRole('button', { name: 'Chuyển sang giao diện tối' }).click();
  await page.screenshot({ path: resolve(output, 'vi-mobile-dark.png'), animations: 'disabled' });
  assert.deepEqual(errors, [], 'Browser runtime errors');
  console.info(
    'Policy browser checks passed: VI/EN/KO, four widths, language switching, contents, scroll tracking, reduced motion and dark mode.',
  );
} catch (error) {
  await page.screenshot({ path: resolve(output, 'failure.png') });
  console.error(
    await page.evaluate(() => ({
      url: location.href,
      width: innerWidth,
      section: document.querySelector(location.hash)?.getBoundingClientRect().toJSON(),
      margin: getComputedStyle(document.querySelector(location.hash)).scrollMarginTop,
    })),
  );
  throw error;
} finally {
  await browser.close();
}
