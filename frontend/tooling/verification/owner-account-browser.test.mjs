import { cleanupAll } from './cleanup.mjs';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';
import { recordClientReports } from './client-reports.mjs';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { OPEN_TICKET_COUNT_PATH, openTicketCountFixture } from './support-ticket-count-fixture.mjs';

it.runIf(process.env.FE_OWNER_ACCOUNT_BROWSER_TEST === '1')(
  'Admin requests reset from both entry points and locks only the Owner account',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN' });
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
      const hotel = {
        id: 'hotel',
        ownerId: 'owner',
        agencyId: null,
        name: 'Khách sạn Hoa Sen',
        code: 'HS-001',
        type: 'hotel',
        address: null,
        hotline: null,
        email: null,
        status: 'active',
        deletedAt: null,
        timeZone: 'Asia/Ho_Chi_Minh',
        pmsProfileId: 'StayFlow',
        owner: { name: 'Chủ khách sạn', email: 'owner@example.test', phone: null, active: true },
        createdAt: now,
        updatedAt: now,
      };
      let active = true;
      let resetCount = 0;
      let suspendChallenges = 0;
      const hotelWrites = [];
      const statusWrites = [];
      const unexpected = [];
      await page.route('**/api/**', async (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname;
        const json = (value) => route.fulfill({ json: value });
        const list = (items) => json({ items, page: 0, size: 100, hasNext: false });
        if (path.endsWith('/refresh')) return json(session);
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/authorization/admin/me')
          return json({
            accountId: 'admin',
            identityId: 'admin',
            type: 'ADMIN',
            email: identity.email,
            name: 'Admin',
            active: true,
            revision: 0,
            permissionCodes: [],
          });
        if (path === '/api/property/accommodations') return list([hotel]);
        if (path === '/api/agency/organizations') return list([]);
        if (path === '/api/property/accommodations/hotel/suspend/challenge') {
          suspendChallenges++;
          if (suspendChallenges === 2)
            return route.fulfill({
              status: 429,
              json: { code: 'PROPERTY_VERIFICATION_COOLDOWN', params: { retryAfterSeconds: 5 } },
            });
          if (suspendChallenges === 3) return route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE' } });
          await new Promise((resolve) => setTimeout(resolve, 100));
          return json({ challengeId: `hotel-proof-${suspendChallenges}` });
        }
        if (path === '/api/property/accommodations/hotel/suspend') {
          expect(req.postDataJSON()).toEqual({ challengeId: 'hotel-proof-4', code: '123456' });
          hotelWrites.push('suspended');
          hotel.status = 'suspended';
          return json(hotel);
        }
        if (path === '/api/property/accommodations/hotel/resume') {
          expect(req.postData()).toBe(null);
          hotelWrites.push('active');
          hotel.status = 'active';
          return json(hotel);
        }

        if (path === '/api/notification/admin/notifications') return list([]);
        if (path === OPEN_TICKET_COUNT_PATH) return json(openTicketCountFixture(new URL(req.url())));
        if (path.endsWith('/unread-count')) return json({ count: 0 });
        if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
        if (path === '/api/authentication/owners/owner/password-reset-link') {
          expect(req.postData()).toBe(null);
          resetCount++;
          return route.fulfill({ status: 202 });
        }
        if (path === '/api/authentication/owners/owner/status') {
          if (req.method() === 'GET') return json({ ownerId: 'owner', active });
          active = req.postDataJSON().active;
          statusWrites.push(active);
          return route.fulfill({ status: 204 });
        }
        unexpected.push(`${req.method()} ${path}`);
        return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
      });
      const reports = await recordClientReports(page);
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/admin/clients`);
      await page.getByText(hotel.name, { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Thao tác cho Khách sạn Hoa Sen', exact: true }).click();
      await page.getByText('Reset mật khẩu', { exact: true }).click();
      await expect.poll(() => resetCount).toBe(1);
      await page.getByText(hotel.name, { exact: true }).click();
      await page.getByRole('button', { name: 'Reset mật khẩu', exact: true }).click();
      await expect.poll(() => resetCount).toBe(2);
      await page.getByRole('button', { name: 'Khóa tài khoản chủ', exact: true }).click();
      expect(statusWrites).toEqual([]);
      await page.getByRole('button', { name: 'Hủy', exact: true }).click();
      expect(statusWrites).toEqual([]);
      await page.getByRole('button', { name: 'Khóa tài khoản chủ', exact: true }).click();
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await page.getByText('Tài khoản đã bị khóa', { exact: true }).waitFor();
      expect(statusWrites).toEqual([false]);
      await mkdir(resolve('../artifacts/owner-account'), { recursive: true });
      await page.screenshot({ path: resolve('../artifacts/owner-account/admin-owner-locked.png'), fullPage: true });
      await page.getByRole('button', { name: 'Mở khóa tài khoản chủ', exact: true }).click();
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await page.getByText('Tài khoản đang hoạt động', { exact: true }).waitFor();
      expect(statusWrites).toEqual([false, true]);
      await page.screenshot({ path: resolve('../artifacts/owner-account/hotel-details-actions.png'), fullPage: true });
      const detail = page.getByRole('dialog', { name: 'Chi tiết khách sạn', exact: true });
      const openAvailability = async () => {
        await detail.getByRole('button', { name: 'Thao tác cho Khách sạn Hoa Sen', exact: true }).click();
      };
      await openAvailability();
      await page.getByRole('menuitem', { name: 'Tạm ngưng khách sạn', exact: true }).click();
      await page.getByRole('button', { name: 'Hủy', exact: true }).click();
      expect(suspendChallenges).toBe(0);
      await openAvailability();
      await page.getByRole('menuitem', { name: 'Tạm ngưng khách sạn', exact: true }).click();
      await page.clock.install();
      await page.getByRole('button', { name: 'Gửi mã xác nhận', exact: true }).click();
      const resend = page.getByRole('button', { name: /^Gửi lại mã/ });
      await expect.poll(() => resend.textContent()).toMatch(/Gửi lại mã sau \d+s/);
      // The wait never locks the button: a press during it only says when the next code can be sent.
      expect(await resend.isEnabled()).toBe(true);
      await resend.click();
      await page.getByText(/^Gửi lại sau \d+ giây$/).waitFor();
      expect(suspendChallenges).toBe(1);
      await page.getByLabel('Mã xác nhận', { exact: true }).fill('111111');
      await page.clock.fastForward(61000);
      await expect.poll(() => resend.textContent()).toBe('Gửi lại mã');
      await resend.click();
      await expect.poll(() => resend.textContent()).toBe('Gửi lại mã sau 5s');
      await page.getByText('Gửi lại sau 5 giây', { exact: true }).waitFor();
      expect(await resend.isEnabled()).toBe(true);
      expect(suspendChallenges).toBe(2);
      await page.clock.fastForward(6000);
      await resend.click();
      await expect.poll(() => suspendChallenges).toBe(3);
      await expect.poll(() => resend.isEnabled()).toBe(true);
      expect(await page.getByRole('button', { name: 'Xác nhận tạm ngưng', exact: true }).isDisabled()).toBe(true);
      // Two immediate clicks still send exactly one request; failed resends remain retryable.
      await resend.evaluate((button) => {
        button.click();
        button.click();
      });
      await expect.poll(() => suspendChallenges).toBe(4);
      await expect.poll(() => resend.textContent()).toMatch(/Gửi lại mã sau \d+s/);
      await expect.poll(() => page.getByLabel('Mã xác nhận', { exact: true }).inputValue()).toBe('');
      await page.getByLabel('Mã xác nhận', { exact: true }).fill('12345');
      // D1: with a live proof, Confirm is enabled for a short code; a press explains the missing digit.
      await page.getByRole('button', { name: 'Xác nhận tạm ngưng', exact: true }).click();
      await page.getByText('Nhập đủ 6 chữ số trong email xác nhận.', { exact: true }).waitFor();
      expect(hotelWrites).toEqual([]);
      const otp = page.getByLabel('Mã xác nhận', { exact: true });
      await otp.fill('12a34');
      await expect.poll(() => otp.inputValue()).toBe('1234');
      await otp.fill('');
      await otp.pressSequentially('123456');
      await expect.poll(() => otp.inputValue()).toBe('123456');
      await otp.press('Backspace');
      await page.getByText('Nhập đủ 6 chữ số trong email xác nhận.', { exact: true }).waitFor();
      await otp.fill('');
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await page.evaluate(() => globalThis.navigator.clipboard.writeText('123456'));
      await otp.press('ControlOrMeta+V');
      await expect.poll(() => otp.inputValue()).toBe('123456');
      await page.screenshot({
        path: resolve('../artifacts/owner-account/suspend-otp.png'),
        fullPage: true,
        animations: 'disabled',
      });
      await page.getByRole('button', { name: 'Xác nhận tạm ngưng', exact: true }).click();
      await openAvailability();
      await page.getByRole('menuitem', { name: 'Mở lại khách sạn', exact: true }).waitFor();
      expect(hotelWrites).toEqual(['suspended']);
      expect(active).toBe(true);
      await page.getByRole('menuitem', { name: 'Mở lại khách sạn', exact: true }).click();
      await page.getByRole('button', { name: 'Xác nhận mở lại', exact: true }).click();
      await openAvailability();
      await page.getByRole('menuitem', { name: 'Tạm ngưng khách sạn', exact: true }).waitFor();
      expect(hotelWrites).toEqual(['suspended', 'active']);
      await page.goto(`${origin}/admin/clients`);
      await page.getByRole('button', { name: 'Thao tác cho Khách sạn Hoa Sen', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Tạm ngưng khách sạn', exact: true }).waitFor();
      await page.screenshot({
        path: resolve('../artifacts/owner-account/hotel-row-actions.png'),
        fullPage: true,
        animations: 'disabled',
      });
      await page.getByRole('menuitem', { name: 'Tạm ngưng khách sạn', exact: true }).click();
      await page.getByRole('button', { name: 'Gửi mã xác nhận', exact: true }).waitFor();
      await page.screenshot({
        path: resolve('../artifacts/owner-account/suspend-hotel-confirmation.png'),
        fullPage: true,
      });
      await page.getByRole('button', { name: 'Hủy', exact: true }).click();
      expect(suspendChallenges).toBe(4);

      // The unavailable verification mail is the only server failure, and the app counts it.
      await expect.poll(() => reports).toEqual(['api_5xx']);
      expect(unexpected).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  60000,
);

it.runIf(process.env.FE_OWNER_ACCOUNT_BROWSER_TEST === '1')(
  'reset page consumes fragment locally, validates confirmation, handles expired links and submits once',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'vi-VN' });
      let requests = 0;
      let reject = true;
      await page.route('**/api/**', async (route) => {
        const req = route.request();
        expect(new URL(req.url()).pathname).toBe('/api/authentication/reset-password-by-link');
        requests++;
        expect(req.postDataJSON()).toEqual({ token: 'a'.repeat(43), password: 'Owner123' });
        expect(req.headers().authorization).toBeUndefined();
        await route.fulfill(reject ? { status: 401, json: { code: 'PASSWORD_RESET_LINK_INVALID' } } : { status: 204 });
      });
      await page.goto(`${origin}/reset-password`);
      await page
        .getByText('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu liên kết mới.', {
          exact: true,
        })
        .waitFor();
      expect(requests).toBe(0);
      await page.goto(`${origin}/reset-password#token=${'a'.repeat(43)}`);
      await page.getByLabel('Mật khẩu mới', { exact: true }).fill('Owner123');
      expect(new URL(page.url()).hash).toBe('');
      await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('Other123');
      // Submit-time validation: the action stays enabled; a click shows the problem at the field and sends nothing.
      await page.getByRole('button', { name: 'Lưu mật khẩu mới', exact: true }).click();
      await page.getByText('Mật khẩu xác nhận chưa khớp. Nhập lại đúng mật khẩu mới.', { exact: true }).waitFor();
      const confirmation = page.getByLabel('Xác nhận mật khẩu', { exact: true });
      expect(await confirmation.getAttribute('aria-invalid')).toBe('true');
      expect(await confirmation.evaluate((input) => input === globalThis.document.activeElement)).toBe(true);
      expect(requests).toBe(0);
      await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('Owner123');
      await page.getByRole('button', { name: 'Lưu mật khẩu mới', exact: true }).click();
      await page
        .getByText('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu liên kết mới.', {
          exact: true,
        })
        .waitFor();
      expect(requests).toBe(1);
      reject = false;
      await page.getByRole('button', { name: 'Lưu mật khẩu mới', exact: true }).dblclick();
      await page.getByRole('heading', { name: 'Đã đổi mật khẩu', exact: true }).waitFor();
      expect(requests).toBe(2);
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(
        true,
      );
      await mkdir(resolve('../artifacts/owner-account'), { recursive: true });
      await page.screenshot({ path: resolve('../artifacts/owner-account/reset-success-mobile.png'), fullPage: true });
      await page.reload();
      await page
        .getByText('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu liên kết mới.', {
          exact: true,
        })
        .waitFor();
      expect(requests).toBe(2);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  60000,
);
