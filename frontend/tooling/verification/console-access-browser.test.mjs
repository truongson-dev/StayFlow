import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { recordClientReports } from './client-reports.mjs';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { staffAccessFixture } from './staff-duty-fixture.mjs';

const now = new Date().toISOString();
const session = {
  status: 'AUTHENTICATED',
  accessToken: 'fixture-access',
  refreshToken: 'fixture-refresh',
  tokenType: 'Bearer',
  serverTime: now,
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
};
const hotel = {
  id: 'hotel',
  ownerId: 'owner',
  name: 'Khách sạn Hoa Sen',
  code: 'HOASEN',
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
const bookingCodes = ['read', 'create', 'update', 'cancel', 'check_in', 'check_out', 'reverse_check_in'].map(
  (action) => `booking.booking.${action}`,
);

/** Component boundary: the real Console with synthetic HTTP; routes the page may not call are recorded and fail. */
function serve(page, { identity, access, staff = [], owner, unexpected }) {
  return page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = (value, status = 200) => route.fulfill({ json: value, status });
    const list = (items) => json({ items, page: 0, size: 100, hasNext: false });
    if (path.endsWith('/refresh')) return json(session);
    if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
    if (path === '/api/authentication/me') return json(identity);
    if (path === '/api/property/accommodations') return list([hotel]);
    if (path === '/api/property/accommodations/hotel') return json(hotel);
    if (path === '/api/property/accommodations/hotel/owner') return json(owner);
    if (path === '/api/staff/accommodations/hotel/staff') return list(staff);
    if (path === '/api/staff/accommodations/hotel/work-shifts/current')
      return json({ shift: null, serverTime: now, durationOptions: [4, 8, 12] });
    if (path === '/api/authorization/accommodations/hotel/me') return json(access);
    if (path === '/api/support/tickets/open-count') return json({ count: 0 });
    if (path.endsWith('/unread-count')) return json({ count: 0 });
    if (path === '/api/notification/accommodations/hotel/notifications') return list([]);
    if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
    unexpected.push(`${route.request().method()} ${path}`);
    return json({ code: 'FIXTURE_NOT_FOUND' }, 404);
  });
}

it.runIf(process.env.FE_CONSOLE_ACCESS_BROWSER_TEST === '1')(
  'lists the hotel Owner first among the members and the Owner own access on the profile',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN' });
      const errors = [];
      const unexpected = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const identity = {
        type: 'OWNER',
        id: 'owner',
        accommodationId: null,
        email: 'lam@example.test',
        name: 'Lâm phạm',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const codes = [...bookingCodes, 'staff.account.read', 'staff.account.create', 'reporting.report.read'];
      await serve(page, {
        identity,
        owner: { name: 'Lâm phạm', email: 'lam@example.test', phone: null, active: true },
        staff: [
          {
            id: 'staff-1',
            accommodationId: 'hotel',
            name: 'Trần Minh Thư',
            email: 'thu@example.test',
            phone: null,
            active: true,
            createdAt: now,
            updatedAt: now,
          },
        ],
        access: {
          type: 'OWNER',
          id: 'owner',
          accommodationId: 'hotel',
          revision: null,
          roleCodes: [],
          permissionCodes: codes,
          delegatablePermissionCodes: [],
        },
        unexpected,
      });
      await rememberConsoleSession(page, origin, session);

      await page.goto(`${origin}/owner/members`);
      const table = page.getByRole('table');
      await table.getByText('Trần Minh Thư', { exact: true }).waitFor();
      const rows = table.getByRole('row');
      // The Owner heads the directory, marked as the viewer, with no member action.
      const ownerRow = rows.nth(1);
      expect(await ownerRow.textContent()).toContain('Lâm phạm');
      await ownerRow.getByText('Bạn', { exact: true }).waitFor();
      await ownerRow.getByText('Chủ khách sạn', { exact: true }).waitFor();
      await ownerRow.getByText('Toàn quyền', { exact: true }).waitFor();
      await ownerRow.getByText('Tài khoản chủ', { exact: true }).waitFor();
      expect(await ownerRow.getByRole('button').count()).toBe(0);
      expect(await rows.nth(2).textContent()).toContain('Trần Minh Thư');
      // The Owner counts as a member, and as active.
      expect(await page.getByText('Tổng thành viên', { exact: true }).locator('xpath=../..').textContent()).toContain(
        '2',
      );
      expect(
        await page.getByText('Đang hoạt động', { exact: true }).first().locator('xpath=../..').textContent(),
      ).toContain('2');
      // Search reaches the Owner like any member.
      const search = page.getByRole('textbox', { name: 'Tìm theo tên, email, số điện thoại', exact: true });
      await search.fill('lam@example');
      await ownerRow.waitFor();
      expect(await table.getByText('Trần Minh Thư', { exact: true }).count()).toBe(0);
      await search.fill('thu@example');
      await table.getByText('Trần Minh Thư', { exact: true }).waitFor();
      expect(await table.getByText('Tài khoản chủ', { exact: true }).count()).toBe(0);

      await page.goto(`${origin}/account`);
      // The page opens on Bảo mật; the access list belongs to the other tab and is not loaded before it opens.
      const securityTab = page.getByRole('tab', { name: 'Bảo mật', exact: true });
      const accessTab = page.getByRole('tab', { name: 'Quyền truy cập', exact: true });
      await securityTab.waitFor();
      expect(await securityTab.getAttribute('aria-selected')).toBe('true');
      expect(await page.getByRole('tabpanel', { name: 'Quyền truy cập', exact: true }).count()).toBe(0);
      await accessTab.click();
      const card = page.getByRole('tabpanel', { name: 'Quyền truy cập', exact: true });
      await card.getByText('Chủ khách sạn có toàn quyền trong phạm vi gói đang dùng.', { exact: true }).waitFor();
      expect(page.url()).toContain('/account?tab=access');
      const booking = card.getByRole('button', { name: /^Đặt phòng \(7\)$/ });
      expect(await booking.getAttribute('aria-expanded')).toBe('true');
      expect(await card.getByRole('listitem').count()).toBe(5);
      // Only the first group opens; the others show their count and fold.
      const staff = card.getByRole('button', { name: /^Nhân viên \(2\)$/ });
      expect(await staff.getAttribute('aria-expanded')).toBe('false');
      expect(await card.getByRole('button', { name: /^Báo cáo \(1\)$/ }).getAttribute('aria-expanded')).toBe('false');
      await card.getByRole('button', { name: 'Xem thêm 2 quyền', exact: true }).click();
      expect(await card.getByRole('listitem').count()).toBe(7);
      await card.getByRole('button', { name: 'Thu gọn', exact: true }).click();
      expect(await card.getByRole('listitem').count()).toBe(5);
      await staff.click();
      expect(await staff.getAttribute('aria-expanded')).toBe('true');
      expect(await card.getByRole('listitem').count()).toBe(7);
      // The groups sit in two columns on a wide card, and the profile and access cards stand at the same height.
      const first = await booking.boundingBox();
      expect((await staff.boundingBox()).x).toBeGreaterThan(first.x + first.width / 2);
      const [profile, access] = await Promise.all([
        page.getByRole('region', { name: 'Thông tin cá nhân', exact: true }).boundingBox(),
        card.locator('xpath=..').boundingBox(),
      ]);
      expect(Math.abs(profile.height - access.height)).toBeLessThan(2);
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(
        true,
      );
      // "Đổi mật khẩu" in the account menu brings the security tab back, from the access tab, with the card marked.
      await page.getByRole('button', { name: /^Menu tài khoản/ }).click();
      await page.getByRole('menuitem', { name: 'Đổi mật khẩu', exact: true }).click();
      await page.getByRole('textbox', { name: 'Mật khẩu hiện tại', exact: true }).waitFor();
      expect(await securityTab.getAttribute('aria-selected')).toBe('true');
      expect(page.url()).toMatch(/\/account#password$/);
      expect(await page.locator('#password').getAttribute('class')).toMatch(/target/);
      // The narrow layout stacks the cards, with the groups in one column and no sideways scroll.
      await page.setViewportSize({ width: 390, height: 844 });
      await accessTab.click();
      await booking.waitFor();
      const narrow = await booking.boundingBox();
      expect((await staff.boundingBox()).x).toBeLessThan(narrow.x + 1);
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(
        true,
      );
      expect(unexpected).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await browser?.close();
      await stop();
    }
  },
  120_000,
);

it.runIf(process.env.FE_CONSOLE_ACCESS_BROWSER_TEST === '1')(
  'lists a Staff account own grants on the profile',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
      const errors = [];
      const unexpected = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const identity = {
        type: 'STAFF',
        id: 'staff-1',
        accommodationId: 'hotel',
        email: 'thu@example.test',
        name: 'Trần Minh Thư',
        accommodationName: null,
        roomCode: null,
        roleCodes: ['receptionist'],
        permissionCodes: ['property.accommodation.read', 'booking.booking.read', 'guest.guest.read'],
        signedInAt: now,
      };
      await serve(page, {
        identity,
        owner: { name: 'Lâm phạm', email: 'lam@example.test', phone: null, active: true },
        access: staffAccessFixture(identity),
        unexpected,
      });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/account?tab=access`);
      const card = page.getByRole('tabpanel', { name: 'Quyền truy cập', exact: true });
      await card.getByText('Các quyền đang được cấp cho tài khoản của bạn.', { exact: true }).waitFor();
      expect(await card.getByText('Chủ khách sạn có toàn quyền', { exact: false }).count()).toBe(0);
      await card.getByRole('button', { name: /^Khách sạn \(1\)$/ }).waitFor();
      const booking = card.getByRole('button', { name: /^Đặt phòng \(1\)$/ });
      expect(await booking.getAttribute('aria-expanded')).toBe('false');
      await booking.click();
      expect(await card.getByRole('list', { name: 'Đặt phòng', exact: true }).getByRole('listitem').count()).toBe(1);
      expect(unexpected).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await browser?.close();
      await stop();
    }
  },
  120_000,
);

it.runIf(process.env.FE_CONSOLE_ACCESS_BROWSER_TEST === '1')(
  'shows no access card to an Admin, whose account works in no hotel',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
      const errors = [];
      const unexpected = [];
      page.on('pageerror', (error) => errors.push(error.message));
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
        signedInAt: now,
      };
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (value, status = 200) => route.fulfill({ json: value, status });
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
        if (path === '/api/property/accommodations')
          return json({ items: [hotel], page: 0, size: 100, hasNext: false });
        if (path === '/api/agency/organizations') return json({ items: [], page: 0, size: 100, hasNext: false });
        if (path.endsWith('/unread-count')) return json({ count: 0 });
        if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
        unexpected.push(`${route.request().method()} ${path}`);
        return json({ code: 'FIXTURE_NOT_FOUND' }, 404);
      });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/account`);
      await page.getByRole('region', { name: 'Thông tin cá nhân', exact: true }).waitFor();
      // No hotel, so no tabs: the page holds the security panel alone, even when the URL asks for the access tab.
      await page.getByRole('region', { name: 'Bảo mật', exact: true }).waitFor();
      expect(await page.getByRole('tab').count()).toBe(0);
      await page.goto(`${origin}/account?tab=access`);
      await page.getByRole('region', { name: 'Bảo mật', exact: true }).waitFor();
      expect(await page.getByRole('tabpanel').count()).toBe(0);
      expect(unexpected.filter((path) => path.includes('/authorization/accommodations/'))).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await browser?.close();
      await stop();
    }
  },
  120_000,
);

it.runIf(process.env.FE_CONSOLE_ACCESS_BROWSER_TEST === '1')(
  'keeps a next-page retry in the inbox and preserves tab focus',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN' });
      const unexpected = [];
      await serve(page, {
        identity: {
          type: 'OWNER',
          id: 'owner',
          accommodationId: null,
          email: 'owner@example.test',
          name: 'Owner',
          accommodationName: null,
          roomCode: null,
          roleCodes: [],
          permissionCodes: [],
        },
        access: {
          type: 'OWNER',
          id: 'owner',
          accommodationId: 'hotel',
          revision: null,
          roleCodes: [],
          permissionCodes: ['staff.account.read'],
          delegatablePermissionCodes: [],
        },
        owner: { name: 'Owner', email: 'owner@example.test', phone: null, active: true },
        unexpected,
      });
      let attempts = 0;
      let allowNextPage = false;
      let pages = 0;
      let releaseResync;
      const resync = new Promise((done) => {
        releaseResync = done;
      });
      let firstStream = true;
      const items = Array.from({ length: 30 }, (_, i) => ({
        id: `notice-${i}`,
        kind: 'PROCESS_BOTTLENECK',
        requestId: null,
        processId: 'process',
        title: `Thông báo ${i}`,
        body: 'Quy trình cần kiểm tra',
        createdAt: now,
        readAt: null,
        pushStatus: 'NOT_REQUESTED',
      }));
      await page.route('**/api/notification/**', async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith('/stream')) {
          if (!firstStream) return route.fulfill({ status: 204 });
          firstStream = false;
          await resync;
          return route.fulfill({
            contentType: 'text/event-stream',
            body: 'event: resync\ndata: {"ownerId":"owner"}\n\n',
          });
        }
        if (url.pathname.endsWith('/unread-count')) return route.fulfill({ json: { count: 31 } });
        if (url.searchParams.get('limit') === '100') return route.fulfill({ json: { items, nextCursor: null } });
        if (url.searchParams.has('cursor')) {
          attempts++;
          return !allowNextPage
            ? route.fulfill({ status: 500, json: { code: 'INTERNAL_ERROR' } })
            : route.fulfill({
                json: { items: [{ ...items[0], id: 'last', body: 'Trang cuối đã tải' }], nextCursor: null },
              });
        }
        pages++;
        expect(url.searchParams.get('limit')).toBe('30');
        return route.fulfill({ json: { items, nextCursor: 'next' } });
      });
      const reports = await recordClientReports(page);
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/owner/members`);
      await page.getByRole('button', { name: 'Thông báo: 31 chưa đọc', exact: true }).click();
      const panel = page.getByRole('dialog', { name: 'Thông báo', exact: true });
      const all = panel.getByRole('tab', { name: 'Tất cả', exact: true });
      await all.click();
      await expect.poll(() => all.evaluate((tab) => tab.ownerDocument.activeElement === tab)).toBe(true);
      await panel.locator('li').last().scrollIntoViewIfNeeded();
      const retry = panel.getByRole('button', { name: 'Thử lại', exact: true });
      await retry.waitFor();
      expect(await panel.getByText('Chưa tải được thêm.', { exact: true }).count()).toBe(1);
      const failedAttempts = attempts;
      expect(failedAttempts).toBe(2); // The shared client makes one bounded retry for a transient read.
      const beforeResync = pages;
      releaseResync();
      await expect.poll(() => pages).toBeGreaterThan(beforeResync);
      // Let React commit the successful refetch and the visible IntersectionObserver marker run.
      await page.waitForTimeout(350);
      expect(attempts).toBe(failedAttempts);
      expect(await retry.isVisible()).toBe(true);
      await retry.focus();
      expect(await panel.isVisible()).toBe(true);
      const directory = process.env.FE_BROWSER_REPORT_DIR;
      if (directory) {
        await mkdir(directory, { recursive: true });
        await page.screenshot({ path: resolve(directory, 'notification-inline-retry.png') });
      }
      allowNextPage = true;
      await retry.click();
      await panel.getByText('Trang cuối đã tải', { exact: true }).waitFor();
      expect(attempts).toBe(failedAttempts + 1);
      expect(await panel.isVisible()).toBe(true);
      expect(unexpected).toEqual([]);
      // The refused pages are server failures the app counts once, though each was asked twice.
      await expect.poll(() => reports).toEqual(['api_5xx']);
    } finally {
      await browser?.close();
      await stop();
    }
  },
  60000,
);

it.runIf(process.env.FE_CONSOLE_ACCESS_BROWSER_TEST === '1')(
  'shows the inactive Owner honestly and saves a Staff name with an unchanged legacy email',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN' });
      const unexpected = [];
      const codes = ['property.accommodation.read', 'staff.account.read', 'staff.account.update'];
      const identity = {
        type: 'STAFF',
        id: 'manager',
        accommodationId: 'hotel',
        email: 'manager@example.test',
        name: 'Quản lý',
        accommodationName: null,
        roomCode: null,
        roleCodes: ['manager'],
        permissionCodes: codes,
      };
      const member = {
        id: 'legacy',
        accommodationId: 'hotel',
        name: 'Tên cũ',
        email: 'legacy@hotel.123',
        phone: null,
        active: true,
        createdAt: now,
        updatedAt: now,
      };
      let saved;
      await serve(page, {
        identity,
        access: staffAccessFixture(identity),
        staff: [member],
        owner: { name: 'Lâm phạm', email: 'lam@example.test', phone: null, active: false },
        unexpected,
      });
      await page.route('**/api/staff/accommodations/hotel/staff/legacy', async (route) => {
        expect(route.request().method()).toBe('PUT');
        saved = route.request().postDataJSON();
        return route.fulfill({ json: { ...member, ...saved } });
      });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/owner/members`);
      const ownerRow = page.getByRole('table').getByRole('row').nth(1);
      await ownerRow.getByText('Đã vô hiệu hóa', { exact: true }).waitFor();
      expect(await ownerRow.textContent()).toContain('Lâm phạm');
      expect(
        await page.getByText('Đang hoạt động', { exact: true }).first().locator('xpath=../..').textContent(),
      ).toContain('1');
      const directory = process.env.FE_BROWSER_REPORT_DIR;
      if (directory) {
        await mkdir(directory, { recursive: true });
        await page.screenshot({ path: resolve(directory, 'members-inactive-owner.png') });
      }
      await page.getByRole('button', { name: 'Thao tác cho Tên cũ', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Sửa thông tin', exact: true }).click();
      const editor = page.getByRole('dialog', { name: 'Chỉnh sửa thành viên', exact: true });
      await editor.getByRole('textbox', { name: 'Họ và tên', exact: true }).fill('Tên đã sửa');
      await editor.getByRole('textbox', { name: 'Email', exact: true }).fill('other@hotel.123');
      await editor.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
      await editor.getByText('Email đăng nhập chưa đúng định dạng, ví dụ ten@congty.vn.', { exact: true }).waitFor();
      expect(saved).toBeUndefined();
      await editor.getByRole('textbox', { name: 'Email', exact: true }).fill(' LEGACY@HOTEL.123 ');
      if (directory) await page.screenshot({ path: resolve(directory, 'staff-legacy-email-edit.png') });
      await editor.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
      await editor.waitFor({ state: 'hidden' });
      expect(saved).toEqual({ name: 'Tên đã sửa', email: 'LEGACY@HOTEL.123', phone: null });
      expect(unexpected).toEqual([]);
    } finally {
      await browser?.close();
      await stop();
    }
  },
  60000,
);
