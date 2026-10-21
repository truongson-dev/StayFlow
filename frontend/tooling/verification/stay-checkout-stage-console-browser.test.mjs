import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { cleanupAll } from './cleanup.mjs';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { checkStayCheckoutStageCards, stayCheckoutStageFixture } from './stay-checkout-stage-fixture.mjs';

it.runIf(process.env.FE_STAY_STAGE_BROWSER_TEST === '1')(
  'Console room cards show server stages and refresh them on the existing poll',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
      const fixture = stayCheckoutStageFixture();
      await fixture.install(page);
      await rememberConsoleSession(page, origin, fixture.session);
      await page.clock.install();
      await page.goto(`${origin}/hotel/reservations`);
      await checkStayCheckoutStageCards(page, fixture, 'console');
      expect(fixture.errors).toEqual([]);
      expect(fixture.unexpected).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  60_000,
);
