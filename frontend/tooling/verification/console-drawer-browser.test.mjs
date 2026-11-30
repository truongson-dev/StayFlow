import { cleanupAll } from './cleanup.mjs';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { emptyDashboardFixture } from './reporting-dashboard-fixture.mjs';
import { OPEN_TICKET_COUNT_PATH, openTicketCountFixture } from './support-ticket-count-fixture.mjs';

it.runIf(process.env.FE_CONSOLE_DRAWER_BROWSER_TEST === '1')(
  'protects actual Staff and Support drafts from accidental dismissal and discards them explicitly',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN' });
      const now = new Date().toISOString();
      const session = {
        status: 'AUTHENTICATED',
        accessToken: 'fixture-access',
        refreshToken: 'fixture-refresh',
        tokenType: 'Bearer',
        serverTime: now,
        expiresAt: new Date(Date.now() + 172800000).toISOString(),
      };
      const identity = {
        type: 'OWNER',
        id: 'owner',
        accommodationId: null,
        email: 'owner@example.test',
        name: 'Owner',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
      };
      const hotel = {
        id: 'hotel',
        ownerId: 'owner',
        name: 'Fixture Hotel',
        code: 'HOTEL',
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
      const errors = [];
      const unexpected = [];
      const writes = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/api/**', async (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname;
        const json = (value) => route.fulfill({ json: value });
        const list = (items) => json({ items, page: 0, size: 100, hasNext: false });
        if (path.endsWith('/refresh')) return json(session);
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/property/accommodations') return list([hotel]);
        if (path === '/api/property/accommodations/hotel') return json(hotel);
        if (path === '/api/property/accommodations/hotel/owner')
          return json({ name: 'Owner', email: 'owner@example.test', phone: null, active: true });
        if (path === '/api/staff/accommodations/hotel/staff') {
          if (req.method() !== 'GET') writes.push(req.postDataJSON());
          return list([]);
        }
        if (path === '/api/authorization/accommodations/hotel/me')
          return json({
            type: 'OWNER',
            id: 'owner',
            accommodationId: 'hotel',
            revision: null,
            roleCodes: [],
            permissionCodes: ['staff.account.read', 'staff.account.create', 'authorization.permission.read'],
            delegatablePermissionCodes: [],
          });
        if (path === '/api/authorization/role-templates')
          return json([{ code: 'receptionist', name: 'Lễ tân', description: null, active: true, permissionCodes: [] }]);
        if (path === '/api/support/accommodations/hotel/tickets') {
          if (req.method() === 'GET') return list([]);
          writes.push(req.postDataJSON());
          return route.fulfill({ status: 400, json: { code: 'FIXTURE_WRITE_NOT_EXPECTED' } });
        }
        if (path === OPEN_TICKET_COUNT_PATH) return json(openTicketCountFixture(new URL(req.url())));
        if (path.endsWith('/unread-count')) return json({ count: 0 });
        if (path === '/api/notification/accommodations/hotel/notifications') return list([]);
        if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
        if (path.endsWith('/dashboard')) return route.fulfill({ json: emptyDashboardFixture() });
        unexpected.push(`${req.method()} ${path}`);
        return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
      });
      await rememberConsoleSession(page, origin, session);
      // The Owner is always the first member, so an empty Staff list reads as a hint under the Owner row.
      const noStaff = 'Chưa có nhân viên. Bấm Tạo thành viên để thêm lễ tân, buồng phòng…';
      await page.goto(`${origin}/owner/members`);
      await page.getByText(noStaff, { exact: true }).waitFor();
      const memberSearch = page.getByRole('textbox', { name: 'Tìm theo tên, email, số điện thoại', exact: true });
      await memberSearch.fill('KHONG_CO_THANH_VIEN_NAY');
      await page.getByText('Không có kết quả phù hợp', { exact: true }).waitFor();
      await memberSearch.fill('');
      await page.getByText(noStaff, { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Tạo thành viên', exact: true }).click();
      const staff = page.getByRole('dialog', { name: 'Tạo thành viên', exact: true });
      const name = staff.getByRole('textbox', { name: 'Họ và tên', exact: true });
      const email = staff.getByRole('textbox', { name: 'Email', exact: true });
      await name.fill('Nhân viên đang nhập');
      await email.fill('draft@example.test');
      const box = await email.boundingBox();
      await page.mouse.move(box.x + 30, box.y + 20);
      await page.mouse.down();
      await page.mouse.move(20, 300, { steps: 10 });
      await page.mouse.up();
      expect(await page.getByRole('dialog', { name: 'Bỏ thông tin chưa lưu và đóng?', exact: true }).count()).toBe(0);
      await page.mouse.click(20, 300);
      expect(await name.inputValue()).toBe('Nhân viên đang nhập');
      expect(await email.inputValue()).toBe('draft@example.test');
      const discard = page.getByRole('dialog', { name: 'Bỏ thông tin chưa lưu và đóng?', exact: true });
      await discard.waitFor();
      await discard.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      expect(await email.inputValue()).toBe('draft@example.test');
      await staff.getByRole('button', { name: 'Hủy', exact: true }).click();
      await discard.getByRole('button', { name: 'Bỏ bản nháp', exact: true }).click();
      await page.getByRole('button', { name: 'Tạo thành viên', exact: true }).click();
      expect(await name.inputValue()).toBe('');
      expect(await email.inputValue()).toBe('');
      // D1/D2: Create is enabled while empty; a press shows the problems under their fields and focuses the first.
      const create = staff.getByRole('button', { name: 'Tạo tài khoản', exact: true });
      expect(await create.isEnabled()).toBe(true);
      expect(await staff.getByText('Nhập họ và tên thành viên.', { exact: true }).count()).toBe(0);
      await create.click();
      await staff.getByText('Nhập họ và tên thành viên.', { exact: true }).waitFor();
      await staff.getByText('Nhập email đăng nhập của thành viên.', { exact: true }).waitFor();
      await expect.poll(() => name.evaluate((node) => node === globalThis.document.activeElement)).toBe(true);
      expect(await name.getAttribute('aria-invalid')).toBe('true');
      expect(writes).toEqual([]);
      await page.mouse.click(20, 300);
      await staff.waitFor({ state: 'detached' });

      await page.goto(`${origin}/owner/tickets`);
      await page.getByRole('button', { name: 'Tạo ticket', exact: true }).click();
      const support = page.getByRole('dialog', { name: 'Nội dung cần hỗ trợ', exact: true });
      const content = support.getByRole('textbox', { name: 'Nội dung', exact: true });
      const send = support.getByRole('button', { name: 'Gửi ticket', exact: true });
      // D1: Send is enabled while empty; a press explains the missing content under its field and sends nothing.
      const missing = support.getByText('Nhập nội dung cần hỗ trợ.', { exact: true });
      await send.click();
      await missing.waitFor();
      expect(await content.getAttribute('aria-invalid')).toBe('true');
      expect(writes).toEqual([]);
      await content.fill('Nội dung phải nhìn thấy trước khi gửi');
      expect(await send.isEnabled()).toBe(true);
      await support.getByRole('button', { name: 'Hủy', exact: true }).click();
      await discard.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      expect(await content.inputValue()).toBe('Nội dung phải nhìn thấy trước khi gửi');
      await page.keyboard.press('Escape');
      await discard.getByRole('button', { name: 'Bỏ bản nháp', exact: true }).click();
      await page.getByRole('button', { name: 'Tạo ticket', exact: true }).click();
      expect(await content.inputValue()).toBe('');
      // A discarded draft reopens clean: the earlier press no longer shows its problem.
      expect(await missing.count()).toBe(0);
      expect(await send.isEnabled()).toBe(true);
      expect(writes).toEqual([]);
      expect(unexpected).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120_000,
);
