import { cleanupAll } from './cleanup.mjs';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

const blockedTabs = ['Lưu trú', 'Giá & khuyến mãi', 'Thu chi', 'Kho', 'Hóa đơn điện tử', 'Báo cáo'];
const moneyFigures = [
  'Giá phòng bình quân (ADR)',
  'Tiền phòng / phòng sẵn có (RevPAR)',
  'Tiền phòng',
  'Doanh thu theo ngày',
  'Doanh thu theo nguồn',
  'Công nợ',
];
const noticeName = 'Tính năng này không dùng cho khách sạn dùng PMS ngoài';

it.runIf(process.env.FE_EXTERNAL_PMS_BLOCKED_BROWSER_TEST === '1')(
  'shows the StayFlow-PMS-only tabs of an external-PMS hotel and explains each one instead of opening it',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    let page;
    try {
      browser = await chromium.launch(browserOptions());
      page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
      // Screenshots for review are written only when a directory is given.
      const capture = async (name) => {
        const directory = process.env.FE_EXTERNAL_PMS_BLOCKED_CAPTURE_DIR;
        if (!directory) return;
        mkdirSync(resolve(directory), { recursive: true });
        await page.waitForTimeout(500);
        await page.screenshot({ path: resolve(directory, name) });
      };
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
        pmsProfileId: 'EXTERNAL',
        createdAt: now,
        updatedAt: now,
      };
      const permissionCodes = [
        'reporting.dashboard.read',
        'booking.booking.read',
        'booking.booking.create',
        'reservation.reservation.read',
        'guest.guest.read',
        'pricing.rate.read',
        'finance.cash_entry.read',
        'inventory.item.read',
        'einvoice.invoice.read',
        'reporting.report.read',
        'audit.event.read',
        'property.room.read',
      ];
      const today = now.slice(0, 10);
      // The backend's own result for the day; an external hotel's dashboard must still not show its money.
      const dashboard = {
        date: today,
        kpi: {
          from: today,
          to: today,
          sold: 4,
          available: 10,
          revenue: 1250000,
          occupancy: 40,
          adr: 500000,
          revpar: 125000,
          days: [],
          dayUse: 0,
          dayUseRevenue: 0,
        },
        rooms: {
          total: 10,
          byStatus: { READY: 6, OCCUPIED: 4 },
          byBusinessState: { RESERVED: 1, ARRIVING: 2, DEPARTING: 1, OVERDUE: 0 },
        },
        exceptions: [
          { key: 'HOUSEKEEPING_OPEN', count: 2 },
          { key: 'DEBTS_UNSETTLED', count: 3 },
          { key: 'STOCK_LOW', count: 1 },
        ],
        attention: {
          items: [
            { key: 'ARRIVING', count: 2 },
            { key: 'DEPARTING', count: 1 },
            { key: 'OVERDUE', count: 0 },
            { key: 'RESERVED', count: 1 },
            { key: 'HOUSEKEEPING_OPEN', count: 2 },
            { key: 'MAINTENANCE_OPEN', count: 0 },
            { key: 'DEBTS_UNSETTLED', count: 3 },
            { key: 'STOCK_LOW', count: 1 },
          ],
        },
        revenue: [{ date: today, revenue: 1250000 }],
        sources: [{ source: 'DIRECT', bookings: 2, revenue: 1250000 }],
      };
      const errors = [];
      const requests = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/api/**', async (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname;
        requests.push(path);
        const json = (value) => route.fulfill({ json: value });
        if (path.endsWith('/refresh')) return json(session);
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/property/accommodations')
          return json({ items: [hotel], page: 0, size: 100, hasNext: false });
        if (path === '/api/property/accommodations/hotel') return json(hotel);
        if (path === '/api/authorization/accommodations/hotel/me')
          return json({
            type: 'OWNER',
            id: 'owner',
            accommodationId: 'hotel',
            revision: null,
            roleCodes: [],
            permissionCodes,
            delegatablePermissionCodes: [],
          });
        if (path === '/api/reporting/accommodations/hotel/dashboard')
          return json({
            ...dashboard,
            attention: {
              items: dashboard.attention.items.filter(
                ({ key }) => hotel.pmsProfileId === 'StayFlow' || key !== 'DEBTS_UNSETTLED',
              ),
            },
          });
        if (path === '/api/audit/accommodations/hotel/events/catalog')
          return json({
            actions: [],
            firstRecordedAt: now,
            actorsTruncated: false,
            roomsTruncated: false,
            actors: [],
            rooms: [],
          });
        if (path === '/api/audit/accommodations/hotel/events')
          return json({ items: [], nextBeforeTime: null, nextBeforeId: null });
        if (path.endsWith('/unread-count')) return json({ count: 0 });
        if (path.endsWith('/notifications')) return json({ items: [], page: 0, size: 100, hasNext: false });
        if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
        return route.fulfill({ status: 503, json: { code: 'FIXTURE_NOT_AVAILABLE' } });
      });
      const notice = () => page.getByRole('dialog', { name: noticeName, exact: true });
      const sidebar = (name) => page.getByRole('button', { name, exact: true });
      const pathname = () => new URL(page.url()).pathname;
      // Pages the notice replaces must never be mounted behind it, so none of their data is requested.
      const blockedRequests = () =>
        requests.filter((path) =>
          /^\/api\/(finance|inventory|einvoice|pricing|reservation)\/|^\/api\/reporting\/accommodations\/hotel\/(reports|night-audit)/.test(
            path,
          ),
        );

      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/hotel/audit`);
      await sidebar('Lịch sử hoạt động').waitFor();
      // Nothing is hidden: the six tabs stay in the menu next to the ones that work.
      for (const tab of blockedTabs) await sidebar(tab).waitFor();
      for (const tab of ['Tổng quan', 'Đặt phòng', 'Hồ sơ khách', 'Lịch sử hoạt động']) await sidebar(tab).waitFor();
      await capture('console-external-sidebar.png');

      // Opening a tab explains it without naming any PMS software; the person goes back to the page they came from.
      await sidebar('Thu chi').click();
      await notice().waitFor();
      expect(pathname()).toBe('/hotel/finance');
      await notice().getByText('trên PMS ngoài', { exact: false }).waitFor();
      await notice().getByText('Thu chi được ghi nhận ở PMS đó', { exact: false }).waitFor();
      expect(await notice().getByRole('button').count()).toBe(1);
      await capture('console-external-finance-notice.png');
      await notice().getByRole('button', { name: 'Tôi hiểu rồi', exact: true }).click();
      await notice().waitFor({ state: 'detached' });
      await expect.poll(pathname).toBe('/hotel/audit');

      // Escape ends the notice the same way, and every other blocked tab explains its own screen.
      await sidebar('Lưu trú').click();
      await notice().getByText('nhận phòng và trả phòng trên PMS ngoài', { exact: false }).waitFor();
      expect(pathname()).toBe('/hotel/reservations');
      await capture('console-external-reservations-notice.png');
      await page.keyboard.press('Escape');
      await notice().waitFor({ state: 'detached' });
      await expect.poll(pathname).toBe('/hotel/audit');
      for (const [tab, path, sentence] of [
        ['Giá & khuyến mãi', '/hotel/pricing', 'Bảng giá được cập nhật ở PMS đó'],
        ['Kho', '/hotel/inventory', 'Nhập xuất kho và tiền dịch vụ được ghi nhận ở PMS đó'],
        ['Hóa đơn điện tử', '/hotel/einvoices', 'Hóa đơn điện tử được phát hành ở PMS đó'],
        ['Báo cáo', '/hotel/reports', 'Báo cáo được lập ở PMS đó'],
      ]) {
        await sidebar(tab).click();
        await notice().getByText(sentence, { exact: false }).waitFor();
        expect(pathname()).toBe(path);
        await notice().getByRole('button', { name: 'Tôi hiểu rồi', exact: true }).click();
        await notice().waitFor({ state: 'detached' });
        await expect.poll(pathname).toBe('/hotel/audit');
      }

      // A direct link has no page to go back to, so it lands on the hotel dashboard.
      await page.goto(`${origin}/hotel/reports`);
      await notice().waitFor();
      expect(pathname()).toBe('/hotel/reports');
      await notice().getByRole('button', { name: 'Tôi hiểu rồi', exact: true }).click();
      await notice().waitFor({ state: 'detached' });
      await expect.poll(pathname).toBe('/hotel/dashboard');
      expect(blockedRequests()).toEqual([]);

      // The dashboard it lands on keeps the operational figures and leaves out every money figure and chart.
      const text = (name) => page.getByText(name, { exact: true });
      await text('Công suất phòng (OCC)').waitFor();
      for (const name of ['Tình trạng phòng', 'Cần chú ý', 'Hàng sắp hết']) await text(name).first().waitFor();
      for (const name of moneyFigures) expect(await text(name).count()).toBe(0);
      await capture('console-external-dashboard.png');
      // A tile whose tab is explained rather than opened leads nowhere.
      await text('Trả phòng hôm nay').click();
      expect(pathname()).toBe('/hotel/dashboard');
      expect(await notice().count()).toBe(0);

      // Bookings are created in the external PMS, so the page offers nothing that the backend refuses.
      const createBooking = () => page.getByRole('button', { name: 'Tạo đặt phòng', exact: true });
      await page.goto(`${origin}/hotel/bookings`);
      await page.getByLabel('Chế độ xem đặt phòng', { exact: true }).first().waitFor();
      await expect.poll(() => createBooking().count()).toBe(0);
      await capture('console-external-bookings.png');

      // The same hotel on StayFlow PMS sees the same menu with nothing to explain, and its money on the dashboard.
      hotel.pmsProfileId = 'StayFlow';
      await page.goto(`${origin}/hotel/dashboard`);
      for (const name of moneyFigures) await text(name).first().waitFor();
      await page.goto(`${origin}/hotel/audit`);
      for (const tab of blockedTabs) await sidebar(tab).waitFor();
      expect(await notice().count()).toBe(0);
      await capture('console-native-sidebar.png');
      await page.goto(`${origin}/hotel/bookings`);
      await createBooking().waitFor();
      expect(errors).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);
