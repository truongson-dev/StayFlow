import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { cleanupAll } from './cleanup.mjs';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { stayCheckoutStageFixture } from './stay-checkout-stage-fixture.mjs';

/**
 * A laptop that slept: the browser clock the session measures expiry with stood still, so Console still trusts its
 * access token while the server no longer does. Real built Console, synthetic HTTP.
 */
async function sleptConsole(page, origin, { refreshAccepted }) {
  const fixture = stayCheckoutStageFixture();
  await fixture.install(page);
  const server = { valid: null, refreshes: 0, rejected: 0, servedAfterRenewal: 0 };
  // Registered after the fixture, so it answers first and defers to the fixture for everything it accepts.
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    if (new URL(request.url()).pathname.endsWith('/refresh')) {
      server.refreshes += 1;
      if (server.refreshes > 1 && !refreshAccepted)
        return route.fulfill({ status: 401, json: { code: 'AUTHENTICATION_FAILED' } });
      server.valid = `fixture-access-${server.refreshes}`;
      return route.fulfill({ json: { ...fixture.session, accessToken: server.valid } });
    }
    // The notification stream is not under test here: it stays up, so the reservations poll is the first to meet the 401.
    if (new URL(request.url()).pathname.endsWith('/stream')) return route.fallback();
    const bearer = request.headers().authorization;
    if (bearer && server.valid && bearer !== `Bearer ${server.valid}`) {
      server.rejected += 1;
      return route.fulfill({ status: 401, json: { code: 'AUTHENTICATION_FAILED' } });
    }
    if (server.refreshes > 1) server.servedAfterRenewal += 1;
    return route.fallback();
  });
  await rememberConsoleSession(page, origin, fixture.session);
  await page.goto(`${origin}/hotel/reservations`);
  await page.getByRole('button', { name: /^Phòng 101(,|$)/ }).waitFor();
  expect(server.refreshes).toBe(1);
  return { fixture, server };
}

/**
 * Back from sleep: the server dropped the token while the page's monotonic clock stood still (the clock is not moved
 * here, so the session still counts the token as fresh). The reservations page reloads on its own 30 s poll.
 */
function wake(server) {
  server.valid = 'revoked-while-asleep';
}

it.runIf(process.env.FE_SESSION_RECOVERY_CONSOLE_BROWSER_TEST === '1')(
  'Console renews a session the server rejected after the device slept and keeps the user in the workspace',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
      const { fixture, server } = await sleptConsole(page, origin, { refreshAccepted: true });
      wake(server);
      await expect.poll(() => server.refreshes, { timeout: 45_000 }).toBe(2);
      expect(server.rejected).toBeGreaterThan(0);
      await expect.poll(() => server.servedAfterRenewal).toBeGreaterThan(0);
      await page.getByRole('button', { name: /^Phòng 101(,|$)/ }).waitFor();
      expect(await page.getByText('Chưa tải được tài khoản Console.', { exact: true }).count()).toBe(0);
      expect(server.refreshes).toBe(2);
      expect(fixture.errors).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120_000,
);

it.runIf(process.env.FE_SESSION_RECOVERY_CONSOLE_BROWSER_TEST === '1')(
  'Console returns to the sign-in screen, not an error screen, when the refresh token is rejected after sleep',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
      const { fixture, server } = await sleptConsole(page, origin, { refreshAccepted: false });
      wake(server);
      await page.getByRole('heading', { name: 'Đăng nhập StayFlow', exact: true }).waitFor({ timeout: 45_000 });
      expect(await page.getByText('Chưa tải được tài khoản Console.', { exact: true }).count()).toBe(0);
      expect(server.refreshes).toBe(2);
      expect(fixture.errors).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120_000,
);
