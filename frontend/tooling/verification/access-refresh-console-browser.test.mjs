import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { guestIdentityFixture } from './guest-identity-fixture.mjs';
import { verifyAccessRefresh } from './access-refresh-scenario.mjs';
import { cleanupAll } from './cleanup.mjs';

it.runIf(process.env.FE_ACCESS_REFRESH_CONSOLE_BROWSER_TEST === '1')(
  'Console keeps an open dialog when the rights cannot be read again and never reads them on a timer',
  async () => {
    const host = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1536, height: 1024 }, locale: 'vi-VN' });
      await page.clock.install();
      const fixture = guestIdentityFixture();
      // Console's existing nativeOnly route gate is outside this scenario.
      fixture.hotel.pmsProfileId = 'StayFlow';
      fixture.stays[0].nativePms = true;
      await fixture.install(page);
      let reads = 0;
      let failing = false;
      // Registered after the fixture, so it sees the rights request first.
      await page.route('**/api/authorization/accommodations/hotel/me', (route) => {
        reads++;
        return failing ? route.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } }) : route.fallback();
      });
      await rememberConsoleSession(page, host.origin, fixture.session);
      await page.goto(`${host.origin}/hotel/reservations`);
      await verifyAccessRefresh({
        page,
        fixture,
        reports: fixture.reports,
        access: {
          reads: () => reads,
          fail: (on) => {
            failing = on;
          },
        },
        openStay: async () => {
          await page
            .getByRole('main')
            .getByRole('button', { name: /^Phòng 101,/ })
            .click();
          await page.getByRole('region', { name: 'Chi tiết lưu trú', exact: true }).waitFor();
        },
      });
      expect(fixture.errors).toEqual([]);
      expect(fixture.unexpected).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), host.stop);
    }
  },
  120000,
);
