import { acceptPwaTerms } from './pwa-browser-controls.mjs';
// Developer-only regression. Release E2E validates production artifacts without starting another compiler.
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { generateReservationQrMutationOptions } from '../../packages/features/generate-reservation-qr';
import { inHouseStay, mutate, required, runtime } from './live-fixtures';
import { browserOptions } from './browser-fixture';
import { startNext, startPwaGateway, pwaGatewayAddress } from './pwa-host';

it.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))(
  'development Strict Mode remount preserves a usable guest QR session',
  async () => {
    const manager = runtime();
    const host = await startNext(true);
    const gateway = await startPwaGateway(host.port, required('FE_HEADLESS_LIVE_URL'));
    const address = pwaGatewayAddress(gateway);
    if (!address || typeof address === 'string') throw new Error('Missing gateway port');
    const origin = `http://127.0.0.1:${address.port}${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}`;
    const browser = await chromium.launch(browserOptions());
    const context = await browser.newContext({
      locale: 'vi-VN',
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
    let passed = false;
    try {
      await expect
        .poll(
          async () => {
            try {
              return (await fetch(origin)).status;
            } catch {
              return 0;
            }
          },
          { timeout: 90_000 },
        )
        .toBe(200);
      await manager.login('manager');
      const stay = await inHouseStay(manager, 'DEV-QR', 'Nguyễn Hoàng Nam');
      const qr = await mutate(
        manager.queryClient,
        generateReservationQrMutationOptions({ ...manager.dependencies(), reservationId: stay.reservationId }),
        undefined,
      );
      const page = await context.newPage();
      try {
        await page.goto(`${origin}/${new URL(qr.guestUrl).hash}`);
      } catch {
        throw new Error('Guest QR navigation failed');
      }
      await acceptPwaTerms(page, { stay: true });
      await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).waitFor();
      await page.reload();
      await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).waitFor();
      expect(new URL(page.url()).hash).toBe('');
      expect(
        await page.evaluate(() =>
          [...Object.values(localStorage), ...Object.values(sessionStorage)].every((value) => !value.includes('eyJ')),
        ),
      ).toBe(true);
      passed = true;
    } finally {
      await mkdir('test-results/ci/browser', { recursive: true });
      await context.tracing.stop(passed ? {} : { path: 'test-results/ci/browser/pwa-development.zip' });
      await browser.close();
      await host.stop();
      gateway.closeAllConnections();
      await new Promise<void>((done) => gateway.close(() => done()));
      await manager.dispose();
    }
  },
  180_000,
);
