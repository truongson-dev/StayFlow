import { cleanupAll } from './cleanup.mjs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { startConsoleHost } from './console-host.mjs';

/** The server's view of one role this email can enter, as the sign-in resolve answers it. */
const roles = {
  OWNER: { type: 'OWNER', hotelName: 'Lampham Luxury hotel', otherHotelCount: 1, agencyName: null, staffRoleCodes: [] },
  AGENCY: { type: 'AGENCY', hotelName: null, otherHotelCount: 0, agencyName: 'DiiD Partners', staffRoleCodes: [] },
  STAFF: {
    type: 'STAFF',
    hotelName: 'Sông Hàn Riverside',
    otherHotelCount: 0,
    agencyName: null,
    staffRoleCodes: ['manager'],
  },
};

it.runIf(process.env.FE_UNIFIED_HOTEL_LOGIN_BROWSER_TEST === '1')(
  'uses one Console entrance for Owner Agency Staff while keeping Admin separate',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({
        viewport: { width: 1280, height: 800 },
        locale: 'vi-VN',
        reducedMotion: 'reduce',
      });
      const requests = [];
      let choices = ['OWNER'];
      await page.route('**/api/**', async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (path.endsWith('/console/accounts/resolve')) {
          requests.push({ path, body: request.postDataJSON() });
          return route.fulfill({ json: { roles: choices.map((type) => roles[type]) } });
        }
        if (path.endsWith('/otp/request') || path.endsWith('/forgot-password')) {
          requests.push({ path, body: request.postDataJSON() });
          await route.fulfill({
            status: path.endsWith('/forgot-password') ? 202 : 200,
            contentType: 'application/json',
            body: JSON.stringify({ challengeId: 'opaque-fixture' }),
          });
        } else {
          await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
        }
      });
      for (const [path, type] of [
        ['/login', 'OWNER'],
        ['/login/staff', 'STAFF'],
        ['/login/agency', 'AGENCY'],
        ['/login/admin', 'ADMIN'],
      ]) {
        choices = [type];
        await page.goto(`${origin}${path}`);
        if (path === '/login') {
          const directory = resolve('../artifacts/unified-login');
          await mkdir(directory, { recursive: true });
          await page.getByRole('heading', { name: 'Đăng nhập StayFlow', exact: true }).waitFor();
          await page.screenshot({
            animations: 'disabled',
            path: resolve(directory, 'hotel-login-desktop.png'),
            fullPage: true,
          });
          await page.setViewportSize({ width: 320, height: 568 });
          await expect
            .poll(() => page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth))
            .toBe(true);
          await page.setViewportSize({ width: 390, height: 844 });
          // ResizeObserver adapts the shared panel layout on the next rendering frame.
          await expect
            .poll(() => page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth))
            .toBe(true);
          await page.screenshot({
            animations: 'disabled',
            path: resolve(directory, 'hotel-login-mobile.png'),
            fullPage: true,
          });
          await page.setViewportSize({ width: 1280, height: 800 });
        }
        await page.getByLabel('Email', { exact: true }).fill('fixture@example.test');
        await page.getByLabel('Mật khẩu', { exact: true }).fill('correct-password-123');
        if (type !== 'ADMIN') {
          expect(await page.getByRole('link', { name: 'Đăng nhập nhân viên', exact: true }).count()).toBe(0);
          expect(await page.getByRole('heading', { name: 'Đăng nhập StayFlow', exact: true }).count()).toBe(1);
        }
        await page
          .getByRole('button', { name: type === 'ADMIN' ? 'Gửi mã xác minh' : 'Tiếp tục', exact: true })
          .click();
        await page.locator('#console-code').waitFor();
        if (path === '/login') {
          await page.setViewportSize({ width: 320, height: 568 });
          await expect
            .poll(() => page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth))
            .toBe(true);
          await page.setViewportSize({ width: 1280, height: 800 });
        }
        // One role needs no dialog: the code goes straight to it, and only the Admin entrance names itself.
        expect(await page.getByRole('dialog').count()).toBe(0);
        expect(requests.at(-1).body).toEqual({ type, email: 'fixture@example.test', password: 'correct-password-123' });
        await page.getByRole('button', { name: 'Quay lại đăng nhập', exact: true }).click();
        await page.getByRole('button', { name: 'Quên mật khẩu?', exact: true }).click();
        // The recovery asks for the email alone: there is no account type to choose.
        expect(await page.getByRole('combobox').count()).toBe(0);
        await page.getByLabel('Email', { exact: true }).fill('fixture@example.test');
        await page.getByRole('button', { name: 'Gửi mã xác minh', exact: true }).click();
        await page.locator('#recovery-code').waitFor();
        expect(requests.at(-1).body).toEqual(
          type === 'ADMIN' ? { type, email: 'fixture@example.test' } : { email: 'fixture@example.test' },
        );
      }
      expect(requests).toHaveLength(11);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);

it.runIf(process.env.FE_UNIFIED_HOTEL_LOGIN_BROWSER_TEST === '1')(
  'asks for a role only when the email has several, cancels safely and sends the code only to the chosen role',
  async () => {
    const { origin, stop } = await startConsoleHost();
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 800 },
        locale: 'vi-VN',
        reducedMotion: 'reduce',
      });
      const requests = [];
      let rejected = true;
      let offered = ['OWNER', 'AGENCY', 'STAFF'];
      let failOtp = false;
      await page.route('**/api/**', async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        requests.push({ path, body: request.postDataJSON() });
        if (path.endsWith('/console/accounts/resolve')) {
          return route.fulfill(
            rejected
              ? { status: 401, json: { code: 'AUTHENTICATION_FAILED' } }
              : { json: { roles: offered.map((type) => roles[type]) } },
          );
        }
        if (path.endsWith('/otp/request')) {
          await new Promise((resolve) => setTimeout(resolve, 150));
          return route.fulfill(
            failOtp ? { status: 500, json: {} } : { json: { challengeId: 'selected-account-proof' } },
          );
        }
        return route.fulfill({ status: 404, json: {} });
      });
      const otp = () => requests.filter((r) => r.path.endsWith('/otp/request'));
      const dialog = page.getByRole('dialog', { name: 'Chọn vai trò để vào', exact: true });
      const next = page.getByRole('button', { name: 'Tiếp tục', exact: true });
      const focusedId = () => page.evaluate(() => globalThis.document.activeElement?.id);
      await page.goto(`${origin}/login/agency`);
      expect(await page.getByRole('link', { name: /Chuyển sang cổng/ }).count()).toBe(0);
      await page.getByLabel('Email', { exact: true }).fill('same@example.test');
      await page.getByLabel('Mật khẩu', { exact: true }).fill('correct-password-123');
      await next.click();
      await expect.poll(() => requests.length).toBe(1);
      await expect.poll(() => next.isEnabled()).toBe(true);
      // No usable role is the same generic failure as a wrong password, and no dialog opens.
      expect(await page.getByRole('dialog').count()).toBe(0);
      await page.getByText('Email hoặc mật khẩu chưa đúng. Vui lòng kiểm tra và thử lại.', { exact: true }).waitFor();
      rejected = false;

      // Three roles: one tile each, in the order the server gave, with what each role enters.
      await next.click();
      await dialog.waitFor();
      expect((await dialog.boundingBox()).width).toBeLessThanOrEqual(520);
      await dialog
        .getByText('Email này có nhiều vai trò. Chọn vai trò bạn muốn dùng lần này.', { exact: true })
        .waitFor();
      await dialog.getByText('Mã OTP sẽ gửi tới email sau khi chọn.', { exact: true }).waitFor();
      const tiles = dialog.getByRole('group', { name: 'Chọn vai trò để vào', exact: true }).getByRole('button');
      expect(await tiles.evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')))).toEqual([
        'Chủ khách sạn',
        'Đại lý',
        'Nhân viên',
      ]);
      await dialog.getByText('Lampham Luxury hotel · và 1 khách sạn khác', { exact: true }).waitFor();
      await dialog.getByText('DiiD Partners', { exact: true }).waitFor();
      await dialog.getByText('Quản lý · Sông Hàn Riverside', { exact: true }).waitFor();
      // The columns are even: the odd last tile keeps the width of the tiles above it, and every tile encloses its
      // text (a collapsed tile would leave the title and description spilling over its neighbours).
      const boxes = await tiles.evaluateAll((buttons) =>
        buttons.map((button) => {
          const box = button.getBoundingClientRect();
          const text = [...button.querySelectorAll('*')].map((node) => node.getBoundingClientRect().bottom);
          return { width: Math.round(box.width), enclosesText: Math.max(...text) <= box.bottom + 0.5 };
        }),
      );
      expect(new Set(boxes.map((box) => box.width)).size).toBe(1);
      expect(boxes.every((box) => box.enclosesText)).toBe(true);
      // Nothing was sent yet; the keyboard starts on the first tile and Tab walks the tiles in order.
      expect(otp()).toHaveLength(0);
      expect(await focusedId()).toBe('console-role-0');
      await page.keyboard.press('Tab');
      expect(await focusedId()).toBe('console-role-1');
      await page.keyboard.press('Tab');
      expect(await focusedId()).toBe('console-role-2');
      await mkdir(resolve('../artifacts/unified-login'), { recursive: true });
      await page.screenshot({
        animations: 'disabled',
        path: resolve('../artifacts/unified-login/role-picker.png'),
        fullPage: true,
      });

      // Escape and the close button leave without sending a code; the credentials stay for another try.
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      expect(otp()).toHaveLength(0);
      await next.click();
      await dialog.waitFor();
      await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      expect(otp()).toHaveLength(0);
      expect(await page.getByLabel('Email', { exact: true }).inputValue()).toBe('same@example.test');

      // "Dùng email khác" starts over from an empty form with focus on the email.
      await next.click();
      await dialog.waitFor();
      await dialog.getByRole('button', { name: 'Dùng email khác', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      expect(otp()).toHaveLength(0);
      expect(await page.getByLabel('Email', { exact: true }).inputValue()).toBe('');
      expect(await page.getByLabel('Mật khẩu', { exact: true }).inputValue()).toBe('');
      await expect.poll(focusedId).toBe('console-email');

      // Each tile sends the code to its own role, once even when pressed twice at once.
      for (const [label, type] of [
        ['Chủ khách sạn', 'OWNER'],
        ['Đại lý', 'AGENCY'],
        ['Nhân viên', 'STAFF'],
      ]) {
        const before = otp().length;
        await page.getByLabel('Email', { exact: true }).fill('same@example.test');
        await page.getByLabel('Mật khẩu', { exact: true }).fill('correct-password-123');
        await next.click();
        await dialog.waitFor();
        await dialog.getByRole('button', { name: label, exact: true }).evaluate((button) => {
          button.click();
          button.click();
        });
        await page.locator('#console-code').waitFor();
        expect(otp()).toHaveLength(before + 1);
        expect(otp().at(-1).body).toEqual({ email: 'same@example.test', password: 'correct-password-123', type });
        await page.getByText(`Đăng nhập với tài khoản: ${label}`, { exact: true }).waitFor();
        await page.getByRole('button', { name: 'Quay lại đăng nhập', exact: true }).click();
        await page.getByLabel('Mật khẩu', { exact: true }).fill('correct-password-123');
      }

      // A failed code request is bounded: the dialog is gone, the error shows and the form can be used again.
      failOtp = true;
      await page.getByLabel('Email', { exact: true }).fill('same@example.test');
      await next.click();
      await dialog.waitFor();
      await dialog.getByRole('button', { name: 'Đại lý', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      await expect.poll(() => next.isEnabled()).toBe(true);
      expect(await page.locator('#console-code').count()).toBe(0);
      failOtp = false;

      // Two roles are a choice too, and a narrow screen docks the dialog to the bottom edge as a sheet.
      offered = ['OWNER', 'STAFF'];
      await page.setViewportSize({ width: 390, height: 844 });
      await next.click();
      await dialog.waitFor();
      expect(await dialog.getByRole('group').getByRole('button').count()).toBe(2);
      const sheet = await dialog.boundingBox();
      expect(sheet.width).toBe(390);
      expect(Math.round(sheet.y + sheet.height)).toBe(844);
      await expect
        .poll(() => page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth))
        .toBe(true);
      await page.screenshot({
        animations: 'disabled',
        path: resolve('../artifacts/unified-login/role-picker-mobile.png'),
      });
    } finally {
      await cleanupAll(() => browser.close(), stop);
    }
  },
  90000,
);

it.runIf(process.env.FE_UNIFIED_HOTEL_LOGIN_BROWSER_TEST === '1')(
  'recovers a password in two steps: the code alone, then the new password, and a refused code returns to the code',
  async () => {
    const { origin, stop } = await startConsoleHost();
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN' });
      const resets = [];
      let refuseCode = true;
      await page.route('**/api/**', async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (path.endsWith('/forgot-password')) {
          return route.fulfill({ status: 202, json: { challengeId: 'opaque-fixture' } });
        }
        if (path.endsWith('/reset-password')) {
          resets.push(request.postDataJSON());
          return route.fulfill(refuseCode ? { status: 401, json: { code: 'AUTHENTICATION_FAILED' } } : { status: 204 });
        }
        return route.fulfill({ status: 404, json: {} });
      });
      const form = page.locator('form');
      const codeProblem = page.getByText('Nhập đủ 6 chữ số trong email xác minh.', { exact: true });
      const refusedProblem = page.getByText('Mã xác minh không đúng hoặc đã hết hạn. Vui lòng yêu cầu mã mới.', {
        exact: true,
      });
      const passwordProblem = page.getByText('Mật khẩu cần 6–128 ký tự, có cả chữ và số.', { exact: true });
      const savePassword = async (status) => {
        // Wait for inline validation to settle before submitting the corrected draft.
        await expect.poll(() => page.locator('#recovery-password-error, #recovery-confirmation-error').count()).toBe(0);
        const [response] = await Promise.all([
          page.waitForResponse(
            (response) =>
              response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/reset-password'),
          ),
          page.getByRole('button', { name: 'Lưu mật khẩu mới', exact: true }).click(),
        ]);
        expect(response.status()).toBe(status);
      };
      await page.goto(`${origin}/login/admin`);
      await page.getByRole('button', { name: 'Quên mật khẩu?', exact: true }).click();
      await page.getByLabel('Email', { exact: true }).fill('fixture@example.test');
      await page.getByRole('button', { name: 'Gửi mã xác minh', exact: true }).click();
      await page.locator('#recovery-code').waitFor();
      // Step 1 holds the code alone: no password field shares a form with the one-time code.
      await page.getByText('Bước 1/2', { exact: true }).waitFor();
      expect(await form.locator('input[type="password"]').count()).toBe(0);
      // Pressing Tiếp tục without the whole code explains it on the field; the button is never locked.
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await codeProblem.waitFor();
      expect(await page.getByRole('button', { name: 'Tiếp tục', exact: true }).isEnabled()).toBe(true);
      expect(await page.locator('#recovery-password').count()).toBe(0);
      await page.locator('#recovery-code').fill('862004');
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      // Step 2 holds the passwords alone; the code is only checked for its six digits here, nothing is sent yet.
      await page.locator('#recovery-password').waitFor();
      await page.getByText('Bước 2/2', { exact: true }).waitFor();
      await page.getByText('Đặt mật khẩu mới cho fixture@example.test.', { exact: true }).waitFor();
      expect(await page.locator('#recovery-code').count()).toBe(0);
      expect(await page.getByText('đã được xác minh').count()).toBe(0);
      expect(resets).toHaveLength(0);
      // Going back leaves the code to type again.
      await page.getByRole('button', { name: 'Quay lại bước trước', exact: true }).click();
      await page.locator('#recovery-code').waitFor();
      expect(await page.locator('#recovery-code').inputValue()).toBe('');
      expect(await form.locator('input[type="password"]').count()).toBe(0);
      await page.locator('#recovery-code').fill('862004');
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.locator('#recovery-password').waitFor();
      // Pressing Lưu mật khẩu mới with nothing typed explains it on the field and sends nothing.
      await page.getByRole('button', { name: 'Lưu mật khẩu mới', exact: true }).click();
      await passwordProblem.waitFor();
      expect(resets).toHaveLength(0);
      await page.locator('#recovery-password').fill('Owner123');
      await page.locator('#recovery-confirmation').fill('Owner123');
      await savePassword(401);
      // The server refuses the code: back to step 1 with the problem on the code field, passwords not kept.
      await page.locator('#recovery-code').waitFor();
      await refusedProblem.waitFor();
      expect(resets).toEqual([{ challengeId: 'opaque-fixture', code: '862004', password: 'Owner123' }]);
      expect(await page.locator('#recovery-password').count()).toBe(0);
      refuseCode = false;
      await page.locator('#recovery-code').fill('123456');
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.locator('#recovery-password').waitFor();
      expect(await page.locator('#recovery-password').inputValue()).toBe('');
      await page.locator('#recovery-password').fill('Owner123');
      await page.locator('#recovery-confirmation').fill('Owner123');
      await savePassword(204);
      await page.getByRole('heading', { name: 'Đã đổi mật khẩu', exact: true }).waitFor();
      expect(resets.at(-1)).toEqual({ challengeId: 'opaque-fixture', code: '123456', password: 'Owner123' });
    } finally {
      await cleanupAll(() => browser.close(), stop);
    }
  },
  60000,
);

it.runIf(process.env.FE_UNIFIED_HOTEL_LOGIN_BROWSER_TEST === '1')(
  'keeps the busy sign-in screen until the account and its rights load, then paints the destination once',
  async () => {
    const { origin, stop } = await startConsoleHost();
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN' });
      const now = new Date().toISOString();
      const session = {
        status: 'AUTHENTICATED',
        accessToken: 'access-fixture',
        refreshToken: 'refresh-fixture',
        tokenType: 'Bearer',
        serverTime: now,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
      const identity = {
        type: 'ADMIN',
        id: 'admin',
        accommodationId: null,
        email: 'admin@example.test',
        name: 'Admin',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
      };
      const started = {};
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (value) => route.fulfill({ json: value });
        started[path] ??= Date.now();
        if (path.endsWith('/otp/request')) return json({ challengeId: 'opaque-fixture' });
        if (path.endsWith('/otp/verify')) return json(session);
        // Account and rights answer slowly, so any interim screen would be painted and caught below.
        if (path === '/api/authentication/me' || path === '/api/authorization/admin/me')
          await new Promise((done) => setTimeout(done, 400));
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/authorization/admin/me')
          return json({ ...identity, accountId: 'admin', identityId: 'admin', active: true, revision: 0 });
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
        if (path.endsWith('/unread-count')) return json({ count: 0 });
        return json({ items: [], page: 0, size: 100, hasNext: false });
      });
      await page.goto(`${origin}/login/admin`);
      await page.getByLabel('Email', { exact: true }).fill('admin@example.test');
      await page.getByLabel('Mật khẩu', { exact: true }).fill('correct-password-123');
      await page.getByRole('button', { name: 'Gửi mã xác minh', exact: true }).click();
      await page.locator('#console-code').fill('004219');
      // Every painted frame until the Console shell: only the busy sign-in screen may appear.
      await page.evaluate(() => {
        const seen = (globalThis.__screens = []);
        const frame = () => {
          const shell = !!globalThis.document.querySelector('nav');
          const busy = (globalThis.document.body.innerText ?? '').includes('Đang xử lý…');
          const code = !!globalThis.document.querySelector('#console-code');
          const screen = shell ? 'shell' : code && busy ? 'busy-sign-in' : code ? 'sign-in' : 'other';
          if (seen.at(-1) !== screen) seen.push(screen);
          if (!shell) globalThis.requestAnimationFrame(frame);
        };
        globalThis.requestAnimationFrame(frame);
      });
      await page.locator('#console-code').press('Enter');
      await expect.poll(() => page.evaluate(() => globalThis.__screens.at(-1)), { timeout: 15000 }).toBe('shell');
      // A full code may submit itself before Enter, so the idle sign-in frame is optional.
      expect((await page.evaluate(() => globalThis.__screens)).filter((s) => s !== 'sign-in')).toEqual([
        'busy-sign-in',
        'shell',
      ]);
      // The destination paints at once; router.replace then brings the URL along.
      await expect.poll(() => new URL(page.url()).pathname).toBe('/admin/clients');
      // Platform rights do not wait for the account: both requests start together.
      expect(Math.abs(started['/api/authorization/admin/me'] - started['/api/authentication/me'])).toBeLessThan(200);
    } finally {
      await cleanupAll(() => browser.close(), stop);
    }
  },
  60000,
);
