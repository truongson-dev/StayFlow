import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { guestIdentityFixture } from './guest-identity-fixture.mjs';
import { verifyGuestIdentity } from './guest-identity-scenario.mjs';
import { cleanupAll } from './cleanup.mjs';

it.runIf(process.env.FE_GUEST_IDENTITY_CONSOLE_BROWSER_TEST === '1')(
  'Console views and corrects assigned documents in the stay detail drawer',
  async () => {
    const host = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1536, height: 1024 }, locale: 'vi-VN' });
      const fixture = guestIdentityFixture();
      // Console's existing nativeOnly route gate is outside document correction scope.
      fixture.hotel.pmsProfileId = 'StayFlow';
      fixture.stays[0].nativePms = true;
      await fixture.install(page);
      await rememberConsoleSession(page, host.origin, fixture.session);
      await page.goto(`${host.origin}/hotel/reservations`);
      await verifyGuestIdentity({
        page,
        fixture,
        app: 'console',
        reports: fixture.reports,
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
