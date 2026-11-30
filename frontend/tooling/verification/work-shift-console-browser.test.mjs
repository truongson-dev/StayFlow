import { cleanupAll } from './cleanup.mjs';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';
import { recordClientReports } from './client-reports.mjs';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { staffAccessFixture } from './staff-duty-fixture.mjs';

// Component boundary: real Console and shared duty features, synthetic HTTP (no staff business state changes).
it.runIf(process.env.FE_WORK_SHIFT_CONSOLE_BROWSER_TEST === '1')(
  'keeps duty beside the profile, counts down server time and confirms start/stop without signing out',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    let finishStop;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
      const now = new Date().toISOString();
      const session = {
        status: 'AUTHENTICATED',
        accessToken: 'fixture-access',
        refreshToken: 'fixture-refresh',
        tokenType: 'Bearer',
        serverTime: now,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      };
      const identity = {
        type: 'STAFF',
        id: 'staff',
        accommodationId: 'hotel',
        email: 'fixture@example.test',
        name: 'Trần Minh Thư',
        accommodationName: null,
        roomCode: null,
        roleCodes: ['receptionist'],
        permissionCodes: ['property.accommodation.read', 'booking.booking.read', 'guest.guest.read'],
      };
      const hotel = {
        id: 'hotel',
        ownerId: 'owner',
        name: 'Sông Hàn Boutique',
        code: 'SONGHAN',
        type: 'hotel',
        address: null,
        hotline: null,
        email: null,
        status: 'active',
        deletedAt: null,
        timeZone: 'Asia/Ho_Chi_Minh',
        pmsProfileId: 'StayFlow',
        createdAt: now,
        updatedAt: now,
      };
      // Deliberately ahead of the browser wall clock; display must use the server snapshot.
      const serverNow = () => Date.now() + 3 * 3600000;
      let shift = null;
      let failStop = true;
      const starts = [],
        stops = [],
        errors = [],
        unexpected = [];
      const current = () => ({
        shift,
        serverTime: new Date(serverNow()).toISOString(),
        durationOptions: [4, 8, 12],
        customDuration: shift ? null : { minMinutes: 60, maxMinutes: 720, stepMinutes: 30 },
      });
      const dutyPath = '/api/staff/accommodations/hotel/work-shifts/current';
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/api/**', async (route) => {
        const request = route.request(),
          url = new URL(request.url()),
          path = url.pathname;
        const json = (value, status = 200) => route.fulfill({ json: value, status });
        if (path.endsWith('/refresh')) return json(session);
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
        if (path === '/api/property/accommodations/hotel') return json(hotel);
        if (path === dutyPath) return json(current());
        if (path === `${dutyPath}/start`) {
          starts.push(request.postDataJSON());
          shift = {
            id: 'shift',
            staffId: 'staff',
            accommodationId: 'hotel',
            startedAt: new Date(serverNow()).toISOString(),
            expectedEndAt: new Date(
              serverNow() +
                (request.postDataJSON().durationMinutes ?? request.postDataJSON().durationHours * 60) * 60000,
            ).toISOString(),
            endedAt: null,
          };
          return json(current());
        }
        if (path === `${dutyPath}/stop`) {
          stops.push(request.method());
          if (failStop) {
            failStop = false;
            return json({ code: 'TEMPORARY_FAILURE' }, 503);
          }
          await new Promise((resolve) => {
            finishStop = resolve;
          });
          const ended = { ...shift, endedAt: new Date(serverNow()).toISOString() };
          shift = null;
          return json(ended);
        }
        if (path.endsWith('/unassigned-rooms')) return json({ total: 0, items: [] });
        if (path.endsWith('/tape-chart'))
          return json({
            from: url.searchParams.get('from'),
            to: url.searchParams.get('to'),
            rooms: [],
            unassigned: [],
          });
        if (path.endsWith('/guests')) return json({ items: [], page: 0, size: 20, hasNext: false });
        if (path.endsWith('/notifications/unread-count')) return json({ count: 0 });
        if (path.endsWith('/notifications')) return json({ items: [], nextCursor: null });
        if (path.endsWith('/stream'))
          return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': connected\n\n' });
        unexpected.push(path);
        return json({ code: 'FIXTURE_NOT_FOUND' }, 404);
      });
      const reports = await recordClientReports(page);
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/hotel/bookings`);
      const startButton = page.getByRole('button', { name: 'Bắt đầu ca', exact: true });
      await startButton.waitFor();
      const ring = startButton.locator('[data-remind]');
      await expect
        .poll(() => ring.evaluate((element) => globalThis.getComputedStyle(element).animationDuration))
        .toBe('3s');
      expect(await ring.evaluate((element) => globalThis.getComputedStyle(element).backgroundColor)).toBe(
        'rgb(220, 38, 38)',
      );
      expect(
        await ring.locator(':scope > span').evaluate((element) => globalThis.getComputedStyle(element).backgroundColor),
      ).toBe('rgb(220, 38, 38)');
      expect(await ring.locator('svg').evaluate((element) => globalThis.getComputedStyle(element).stroke)).toBe(
        'rgb(255, 255, 255)',
      );
      // Check actual motion within the three-second cycle, and respect the device's reduced-motion setting.
      const moves = await ring.evaluate((element) => {
        const animation = element.getAnimations()[0];
        animation.pause();
        animation.currentTime = 2490;
        const { transform, boxShadow } = globalThis.getComputedStyle(element);
        animation.play();
        return transform !== 'none' && transform !== 'matrix(1, 0, 0, 1, 0, 0)' && boxShadow !== 'none';
      });
      expect(moves).toBe(true);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      expect(await ring.evaluate((element) => globalThis.getComputedStyle(element).animationName)).toBe('none');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      expect(await page.locator('main').getByText('Bạn đang ngoài ca', { exact: true }).count()).toBe(0);
      const initialClock = await startButton.boundingBox();
      const initialProfile = await page.getByRole('button', { name: /^Menu tài khoản:/ }).boundingBox();
      expect(initialProfile.x - initialClock.x - initialClock.width).toBeGreaterThanOrEqual(0);
      expect(initialProfile.x - initialClock.x - initialClock.width).toBeLessThanOrEqual(12);
      await startButton.click();
      const startDialog = page.getByRole('dialog', { name: 'Bắt đầu ca', exact: true });
      expect(await ring.evaluate((element) => globalThis.getComputedStyle(element).animationName)).toBe('none');
      // D1: starting without a duration explains it under the duration choice and starts nothing.
      await startDialog.getByRole('button', { name: 'Bắt đầu ca', exact: true }).click();
      await startDialog.getByText('Chọn thời lượng làm việc để bắt đầu ca.', { exact: true }).waitFor();
      await startDialog.getByRole('button', { name: 'Đóng', exact: true }).click();
      expect(starts).toEqual([]);
      await startButton.click();
      await startDialog.getByRole('radio', { name: '4 giờ', exact: true }).click();
      await startDialog.getByRole('button', { name: 'Bắt đầu ca', exact: true }).click();
      const endButton = page.getByRole('button', { name: 'Kết thúc ca làm việc', exact: true });
      await endButton.waitFor();
      await startDialog.waitFor({ state: 'detached' });
      expect(await endButton.textContent()).toBe('04:00');
      expect(
        await endButton
          .locator('[data-remind]')
          .evaluate((element) => globalThis.getComputedStyle(element).animationName),
      ).toBe('none');
      expect(starts).toEqual([{ durationHours: 4 }]);
      await endButton.click();
      const endDialog = page.getByRole('dialog', { name: 'Kết thúc ca làm việc', exact: true });
      const timer = endDialog.getByRole('timer');
      // The ring shows hours and minutes, rounded up, so a fresh 4h shift still reads 04:00.
      expect(await timer.textContent()).toBe('04:00còn lại');
      expect(await timer.getAttribute('aria-label')).toBe('Thời gian ca còn lại: 04:00');
      await endDialog.getByText(/^Ca \d\d:\d\d – \d\d:\d\d$/).waitFor();
      // DAR-146: the numerals must sit fully inside the scrolling body, on a line box at least as tall as the glyphs.
      const digits = await timer.getByText('04:00', { exact: true }).evaluate((element) => {
        const style = globalThis.getComputedStyle(element);
        const box = element.getBoundingClientRect();
        const body = element.closest('[data-dialog-body]').getBoundingClientRect();
        return {
          fontSize: parseFloat(style.fontSize),
          lineHeight: parseFloat(style.lineHeight),
          boxHeight: box.height,
          inside: box.top >= body.top && box.bottom <= body.bottom,
        };
      });
      expect(digits.lineHeight).toBeGreaterThanOrEqual(digits.fontSize);
      expect(digits.boxHeight).toBeGreaterThanOrEqual(digits.fontSize);
      expect(digits.inside).toBe(true);
      await endDialog.getByRole('button', { name: 'Tiếp tục làm việc', exact: true }).click();
      expect(stops).toEqual([]);
      // A different route also keeps the same header control, without the old status banner.
      await page.getByRole('button', { name: 'Hồ sơ khách', exact: true }).click();
      await page.waitForURL('**/hotel/guests');
      await endButton.waitFor();
      expect(await page.locator('main').getByText('Đang trong ca làm việc', { exact: true }).count()).toBe(0);
      shift = {
        ...shift,
        startedAt: new Date(serverNow() - 2 * 3600000).toISOString(),
        expectedEndAt: new Date(serverNow() + 2 * 3600000).toISOString(),
      };
      await page.reload();
      await endButton.waitFor();
      const directory = resolve('test-results/work-shift-console');
      await mkdir(directory, { recursive: true });
      expect(await endButton.textContent()).toBe('02:00');
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 360, height: 800 },
      ]) {
        await page.setViewportSize(viewport);
        // Read both bounds in one frame and wait for the shell's responsive render after resize.
        await expect
          .poll(() =>
            endButton.evaluate((element) => {
              const clock = element.getBoundingClientRect();
              const profile = globalThis.document
                .querySelector('[aria-label^="Menu tài khoản:"]')
                .getBoundingClientRect();
              return clock.right <= profile.left + 1 && profile.right <= globalThis.innerWidth;
            }),
          )
          .toBe(true);
        await page.screenshot({ path: resolve(directory, `header-active-${viewport.width}.png`) });
        await page.locator('header').screenshot({ path: resolve(directory, `clock-header-${viewport.width}.png`) });
        await endButton.click();
        expect(await endDialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        // Two hours of a four-hour shift are used: the arc is drawn and the remaining time reads 02:00.
        expect(await endDialog.getByRole('timer').textContent()).toBe('02:00còn lại');
        expect(await endDialog.locator('circle[stroke-linecap="round"]').count()).toBe(1);
        await page.screenshot({ path: resolve(directory, `end-shift-${viewport.width}.png`) });
        await page.keyboard.press('Escape');
        expect(await endButton.evaluate((element) => element === globalThis.document.activeElement)).toBe(true);
      }
      await endButton.click();
      await endDialog.getByRole('button', { name: 'Xác nhận kết thúc ca', exact: true }).click();
      await page.waitForFunction(
        () =>
          !globalThis.document.querySelector('dialog')?.getAttribute('aria-busy') ||
          globalThis.document.querySelector('dialog').getAttribute('aria-busy') === 'false',
      );
      await endDialog.getByRole('button', { name: 'Xác nhận kết thúc ca', exact: true }).waitFor();
      expect(await endButton.count()).toBe(1);
      await endDialog.getByRole('button', { name: 'Xác nhận kết thúc ca', exact: true }).click();
      await page.getByRole('button', { name: 'Đang kết thúc ca…', exact: true }).waitFor();
      await page.keyboard.press('Escape');
      expect(await endDialog.isVisible()).toBe(true);
      await expect.poll(() => stops.length).toBe(2);
      expect(stops).toEqual(['POST', 'POST']);
      finishStop();
      await endDialog.waitFor({ state: 'detached' });
      await startButton.waitFor();
      expect(page.url()).toContain('/hotel/guests');
      await startButton.click();
      await startDialog.getByRole('radio', { name: 'Tùy chỉnh', exact: true }).click();
      const slider = startDialog.getByRole('slider', { name: 'Thời lượng' });
      await slider.focus();
      await page.keyboard.press('End');
      expect(await slider.getAttribute('aria-valuenow')).toBe('720');
      await page.keyboard.press('Home');
      expect(await slider.getAttribute('aria-valuenow')).toBe('60');
      await page.keyboard.press('ArrowRight');
      expect(await slider.getAttribute('aria-valuenow')).toBe('90');
      expect(await startDialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await page.screenshot({ path: resolve(directory, 'start-shift-360.png') });
      await startDialog.getByRole('button', { name: 'Bắt đầu ca', exact: true }).click();
      await startDialog.waitFor({ state: 'detached' });
      expect(starts.at(-1)).toEqual({ durationMinutes: 90 });
      await endButton.waitFor();
      expect(await endButton.textContent()).toBe('01:30');
      // Expiry returns to the start action using the same server-time semantics.
      shift = {
        id: 'expired',
        staffId: 'staff',
        accommodationId: 'hotel',
        startedAt: new Date(serverNow() - 4 * 3600000).toISOString(),
        expectedEndAt: new Date(serverNow() - 1000).toISOString(),
        endedAt: null,
      };
      await page.reload();
      await startButton.waitFor();
      expect(await endButton.count()).toBe(0);
      identity.roleCodes = ['manager'];
      await page.reload();
      await page.getByRole('heading', { name: 'Hồ sơ khách', exact: true }).waitFor();
      expect(await startButton.count()).toBe(0);
      expect(errors).toEqual([]);
      expect(unexpected).toEqual([]);
      // The refused end of shift is the only server failure the app counts.
      await expect.poll(() => reports).toEqual(['api_5xx']);
    } finally {
      finishStop?.();
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  60000,
);
