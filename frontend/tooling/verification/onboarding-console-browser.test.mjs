import { cleanupAll } from './cleanup.mjs';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { nativeReservationConsoleFixture } from './native-reservation-console-fixture.mjs';

it.runIf(process.env.FE_NATIVE_RESERVATION_CONSOLE_BROWSER_TEST === '1')(
  'guides the complete receptionist journey, chapters and resume without operational writes',
  async () => {
    const { origin, stop } = await startConsoleHost();
    const browser = await chromium.launch(browserOptions());
    try {
      for (const width of [1440, 320]) {
        const page = await browser.newPage({
          viewport: { width, height: 900 },
          locale: 'vi-VN',
          reducedMotion: 'reduce',
        });
        const fixture = nativeReservationConsoleFixture();
        fixture.identity.roleCodes = ['receptionist'];
        fixture.identity.permissionCodes.push(
          'booking.booking.read',
          'guest.checkin_group.read',
          'reservation.qr.generate',
          'inventory.service_order.read',
        );
        fixture.handle = async ({ path, url, method, json }) => {
          if (method === 'GET' && path.endsWith('/unassigned-rooms')) {
            await json({ total: 0, items: [] });
            return true;
          }
          if (method === 'GET' && path.endsWith('/tape-chart')) {
            await json({
              from: url.searchParams.get('from'),
              to: url.searchParams.get('to'),
              rooms: [],
              unassigned: [],
            });
            return true;
          }
          if (method === 'GET' && path.endsWith('/bookings')) {
            await json({ items: [], page: 0, size: 100, hasNext: false });
            return true;
          }
          return false;
        };
        await fixture.install(page);
        await rememberConsoleSession(page, origin, fixture.session);
        let seen = false,
          writes = 0;
        const nonReadRequests = [];
        page.on('request', (request) => {
          const path = new URL(request.url()).pathname;
          // Authentication refresh restores the synthetic login; it is not a tour business action.
          if (
            path.startsWith('/api/') &&
            !['GET', 'HEAD', 'OPTIONS'].includes(request.method()) &&
            !path.endsWith('/refresh') &&
            !path.startsWith('/api/authentication/me/onboarding/')
          ) {
            nonReadRequests.push(`${request.method()} ${path}`);
          }
        });
        await page.route('**/api/authentication/me/onboarding/CONSOLE*', (route) => {
          if (route.request().method() === 'PUT') {
            writes++;
            seen = true;
            return route.fulfill({ status: 204 });
          }
          return route.fulfill({ json: { seen } });
        });
        await page.goto(`${origin}/hotel/reservations`);
        const guide = page.getByRole('dialog', { name: 'Hướng dẫn sử dụng StayFlow', exact: true });
        await guide.getByText('Làm quen với StayFlow', { exact: true }).waitFor();
        for (const chapter of ['Làm quen ca trực', 'Đón khách', 'Trong thời gian lưu trú', 'Trả phòng']) {
          await guide.getByRole('button', { name: new RegExp(`^${chapter}`) }).waitFor();
        }
        await guide.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
        await guide.getByText('Không gian làm việc của ca trực', { exact: true }).waitFor();
        const persistentCard = await guide.locator('[data-onboarding-card]').elementHandle();
        const visited = [];
        let paused = false,
          examples = 0;
        // Bounded by the approved journey size, not the former five-step smoke shortcut.
        for (let safety = 0; safety < 30 && (await guide.count()); safety++) {
          const heading = guide.getByTestId('onboarding-title');
          await heading.waitFor();
          const title = await heading.textContent();
          visited.push(title);
          if (await guide.getByTestId('onboarding-example').count()) examples++;
          expect(
            await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
          ).toBe(true);
          if (title === 'Đặt phòng khác với lưu trú') {
            await expect.poll(() => new URL(page.url()).pathname).toBe('/hotel/bookings');
            expect(
              await guide
                .locator('[data-onboarding-card]')
                .evaluate((node, original) => node === original, persistentCard),
            ).toBe(true);
          }
          if (title === 'Tìm đúng phòng hoặc lượt lưu trú') {
            await expect
              .poll(async () => {
                const search = await page
                  .getByRole('textbox', { name: 'Tìm phòng, khách, mã lưu trú', exact: true })
                  .boundingBox();
                const spotlight = await guide.locator(':scope > [aria-hidden="true"]').boundingBox();
                return Boolean(search && spotlight && Math.abs(search.y - spotlight.y) < 10);
              })
              .toBe(true);
          }
          if (title === 'Chọn phòng và thời gian' && !paused) {
            paused = true;
            await mkdir('artifacts/onboarding', { recursive: true });
            await page.screenshot({ path: `artifacts/onboarding/console-tour-expanded-${width}.png` });
            await guide.getByRole('button', { name: 'Để sau', exact: true }).click();
            await expect.poll(() => guide.count()).toBe(0);
            expect(writes).toBe(0);
            // A real remount proves persisted progress rather than only in-memory state.
            await page.goto(`${origin}/account`);
            await page.getByRole('button', { name: 'Xem hướng dẫn nhanh', exact: true }).click();
            await guide.getByRole('button', { name: 'Tiếp tục hướng dẫn', exact: true }).click();
            await guide.getByText('Chọn phòng và thời gian', { exact: true }).waitFor();
          }
          const done = guide.getByRole('button', { name: 'Hoàn tất', exact: true });
          if (await done.count()) await done.click();
          else await guide.getByRole('button', { name: 'Tiếp theo', exact: true }).click();
        }
        expect(visited).toHaveLength(17);
        expect(visited).toContain('Bàn giao QR sau nhận phòng');
        expect(visited).toContain('Kết quả kiểm phòng tự cập nhật');
        expect(visited).toContain('Lễ tân quyết định phí phát sinh');
        expect(visited).toContain('Tổng hợp bill và nhận thanh toán');
        expect(examples).toBeGreaterThanOrEqual(9);
        await expect.poll(() => writes).toBe(1);
        expect(nonReadRequests).toEqual([]);
        await page.goto(`${origin}/account`);
        await page.getByRole('button', { name: 'Xem hướng dẫn nhanh', exact: true }).click();
        await guide.getByRole('button', { name: /^Trả phòng/ }).click();
        await guide.getByText('Yêu cầu buồng phòng kiểm tra', { exact: true }).waitFor();
        await guide.press('Escape');
        expect(writes).toBe(1);
        expect(nonReadRequests).toEqual([]);
        expect(fixture.errors).toEqual([]);
        expect(fixture.unexpected).toEqual([]);
        await page.close();
      }
    } finally {
      await cleanupAll(() => browser.close(), stop);
    }
  },
  180000,
);
