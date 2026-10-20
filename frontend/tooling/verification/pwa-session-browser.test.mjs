import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { chromium } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { recordClientReports } from './client-reports.mjs';
import { startPwaComponentHost } from './pwa-host';
import { acceptPwaTerms } from './pwa-browser-controls.mjs';
import { installGuestSessionFixture, assertGuestCookieTransport, guestCookieName } from './pwa-session-fixture.mjs';

const enabled = process.env.FE_GUEST_SESSION_BROWSER_TEST === '1';
let host;
beforeAll(async () => {
  if (enabled) host = await startPwaComponentHost();
}, 35000);
afterAll(async () => host?.stop());

it.runIf(enabled)(
  'restores the HttpOnly guest session after reload and reopen, retries network failure and logs out this device',
  async () => {
    const browser = await chromium.launch(browserOptions());
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'vi-VN' });
    const state = {};
    const reports = [];
    let serviceReads = 0;
    async function prepare(page) {
      await page.route('**/api/**', async (route) => {
        await assertGuestCookieTransport(route.request());
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/notification/guest-web-push/config')
          return route.fulfill({ json: { enabled: false, applicationServerKey: null, subscribed: false } });
        if (path === '/api/notification/guest-web-push/acknowledgements') return route.fulfill({ status: 204 });
        if (path === '/api/task/accommodations/hotel/tasks') {
          serviceReads++;
          return route.fulfill({ json: { items: [], page: 0, size: 20, hasNext: false } });
        }
        if (path === '/api/communication/accommodations/hotel/channels')
          return route.fulfill({ json: { items: [], nextAfterId: null } });
        if (path === '/api/booking/guest/checkout-request') return route.fulfill({ status: 204 });
        if (
          path === '/api/inventory/accommodations/hotel/guest/items' ||
          path === '/api/inventory/accommodations/hotel/guest/orders'
        )
          return route.fulfill({ json: { items: [], page: 0, size: 100, hasNext: false } });
        throw new Error(`Unexpected fixture endpoint: ${path}`);
      });
      await recordClientReports(page, reports);
      await installGuestSessionFixture(page, { state });
    }
    async function assertPrivate(page) {
      assert.equal(new URL(page.url()).hash, '');
      assert.equal(
        await page.evaluate(() =>
          JSON.stringify([globalThis.localStorage, globalThis.sessionStorage, globalThis.document.cookie]).includes(
            'fixture-bearer',
          ),
        ),
        false,
      );
      assert.equal(await page.evaluate((name) => globalThis.document.cookie.includes(name), guestCookieName), false);
      const cookie = (await context.cookies()).find((item) => item.name === guestCookieName);
      assert.ok(cookie?.httpOnly && cookie.secure && cookie.expires > Date.now() / 1000);
    }
    try {
      let page = await context.newPage();
      await prepare(page);
      const claims = Buffer.from(
        JSON.stringify({ sub: 'stay', subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
      ).toString('base64url');
      await page.goto(`${host.origin}/#access_token=fixture-bearer.${claims}.signature`);
      await acceptPwaTerms(page, { stay: true });
      await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).waitFor();
      await assertPrivate(page);
      await page.reload();
      await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).waitFor();
      await assertPrivate(page);
      await page.close();
      page = await context.newPage();
      await prepare(page);
      await page.goto(host.origin);
      await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).waitFor();
      assert.equal(state.established, 1, 'reopen never requires another QR exchange');
      state.offline = true;
      await page.reload();
      await page.getByRole('button', { name: 'Thử lại', exact: true }).waitFor();
      assert.equal(await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).count(), 0);
      state.offline = false;
      await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
      await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).waitFor();
      await assertPrivate(page);
      await page.getByRole('button', { name: 'Thoát', exact: true }).click();
      const logoutDialog = page.getByRole('dialog', { name: 'Thoát khỏi phòng?', exact: true });
      state.logoutOffline = true;
      await logoutDialog.getByRole('button', { name: 'Thoát', exact: true }).click();
      await logoutDialog.getByRole('button', { name: 'Thử lại', exact: true }).waitFor();
      await expect.poll(() => state.deleted).toBe(1);
      await assertPrivate(page);
      assert.equal(
        await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).count(),
        1,
        'failed logout retains the service session',
      );
      state.logoutOffline = false;
      await logoutDialog.getByRole('button', { name: 'Thử lại', exact: true }).click();
      await page.getByRole('button', { name: 'Quét mã QR', exact: true }).waitFor();
      assert.equal(state.deleted, 2);
      assert.equal(
        (await context.cookies()).some((cookie) => cookie.name === guestCookieName),
        false,
      );
      await page.reload();
      await page.getByRole('button', { name: 'Quét mã QR', exact: true }).waitFor();
      assert.ok(serviceReads >= 3, 'each restored service screen uses authenticated cookie transport');
      // The offline restore and the offline logout are cut off on purpose, the only failures the app counts.
      await expect.poll(() => [...new Set(reports)]).toEqual(['network']);
    } finally {
      await browser.close();
    }
  },
  120000,
);
