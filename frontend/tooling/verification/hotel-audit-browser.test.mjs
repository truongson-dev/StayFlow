import { cleanupAll } from './cleanup.mjs';
import { openSearchFilters } from './search-filter-browser.mjs';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { emptyDashboardFixture } from './reporting-dashboard-fixture.mjs';
import { OPEN_TICKET_COUNT_PATH, openTicketCountFixture } from './support-ticket-count-fixture.mjs';

it.runIf(process.env.FE_HOTEL_AUDIT_BROWSER_TEST === '1')(
  'pages and filters hotel audit with bounded scroll areas and business-only drawers',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    let page;
    try {
      browser = await chromium.launch(browserOptions());
      page = await browser.newPage({ viewport: { width: 1440, height: 800 }, locale: 'vi-VN' });
      const capture = async (path) => {
        if (process.env.FE_AUDIT_CAPTURE === '1') {
          await page.waitForTimeout(550);
          await page.screenshot({ path, fullPage: true });
        }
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
        pmsProfileId: 'StayFlow',
        createdAt: now,
        updatedAt: now,
      };
      const errors = [];
      const unexpected = [];
      const writes = [];
      const auditQueries = [];
      const auditEvent = {
        id: 'event',
        actionCode: 'service.cash_received',
        actorType: 'STAFF',
        actorId: 'staff',
        actorName: 'Lễ tân thử nghiệm',
        targetType: 'service_order',
        targetId: 'order',
        occurredAt: now,
        recordedAt: now,
        changes: { status: { before: 'PENDING', after: 'RECEIVED' } },
        details: { amount: 30000, collectedBy: 'internal-staff-reference', collectedByName: 'Lê Thị Lan' },
        links: [
          { entityType: 'booking', entityId: 'booking', entityLabel: 'BK26-0010' },
          { entityType: 'payment', entityId: '0274c345-4400-4bdc-abcd-6636bc577112', entityLabel: null },
        ],
        reason: 'Nhận tiền từ buồng phòng',
        correlationId: null,
      };
      const events = Array.from({ length: 77 }, (_, index) => ({
        ...auditEvent,
        id: index === 0 ? 'event' : `event-${index}`,
        occurredAt: new Date(Date.now() - index * 60000).toISOString(),
        reason: `Bàn giao lần ${index + 1}`,
      }));
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/api/**', async (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname;
        const json = (value) => route.fulfill({ json: value });
        const list = (items) => json({ items, page: 0, size: 100, hasNext: false });
        if (path === '/api/audit/accommodations/hotel/events/catalog')
          return json({
            actions: ['service.cash_received', 'service.cash_collected'],
            firstRecordedAt: now,
            actorsTruncated: false,
            roomsTruncated: false,
            actors: [{ actorType: 'STAFF', actorId: 'staff', actorName: 'Lễ tân thử nghiệm' }],
            rooms: [
              { entityId: 'room', entityLabel: '101' },
              { entityId: '93c253bd-2829-454a-8661-230e9ac9fc8d', entityLabel: null },
            ],
          });
        if (path.startsWith('/api/audit/accommodations/hotel/events/event'))
          return json(events.find((event) => path.endsWith('/' + event.id)));
        if (path === '/api/audit/accommodations/hotel/events') {
          const url = new URL(req.url());
          auditQueries.push(url);
          const beforeId = url.searchParams.get('beforeId');
          const start = beforeId ? events.findIndex((event) => event.id === beforeId) + 1 : 0;
          const size = Number(url.searchParams.get('size') ?? 50);
          const source = url.searchParams.get('entityId') === 'booking' ? events : events.slice(0, 27);
          const items = source.slice(start, start + size);
          const last = items.at(-1);
          const more = start + items.length < source.length;
          return json({ items, nextBeforeTime: more ? last.occurredAt : null, nextBeforeId: more ? last.id : null });
        }
        if (path.endsWith('/refresh')) return json(session);
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/property/accommodations') return list([hotel]);
        if (path === '/api/property/accommodations/hotel') return json(hotel);
        if (path === '/api/staff/accommodations/hotel/staff') return list([]);
        if (path === '/api/authorization/accommodations/hotel/me')
          return json({
            type: 'OWNER',
            id: 'owner',
            accommodationId: 'hotel',
            revision: null,
            roleCodes: [],
            permissionCodes: ['audit.event.read'],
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
      await page.goto(`${origin}/hotel/audit`);
      const rows = page.locator('[class*="timelineScroll"] button').filter({ has: page.locator('strong') });
      await expect.poll(() => rows.count()).toBe(10);
      const pager = page.getByRole('navigation', { name: 'Phân trang', exact: true });
      expect(await pager.getByText('Trang 1', { exact: true }).count()).toBe(0);
      const filterDialog = await openSearchFilters(page, 'Bộ lọc hoạt động');
      const filterBoxes = await Promise.all(
        ['Nguồn thực hiện', 'Người thực hiện', 'Phòng'].map((name) =>
          page.getByRole('combobox', { name, exact: true }).boundingBox(),
        ),
      );
      for (const box of filterBoxes) {
        expect(Math.abs(box.width - filterBoxes[0].width)).toBeLessThan(2);
        expect(Math.abs(box.height - filterBoxes[0].height)).toBeLessThan(2);
      }
      await filterDialog.getByRole('button', { name: 'Đóng', exact: true }).click();
      expect(await pager.getByRole('button', { name: 'Trang trước', exact: true }).isDisabled()).toBe(true);
      await pager.getByRole('button', { name: 'Trang sau', exact: true }).click();
      await expect.poll(() => auditQueries.some((url) => url.searchParams.get('beforeId') === 'event-9')).toBe(true);
      await pager.getByRole('button', { name: 'Trang 2', exact: true }).waitFor();
      await pager.getByRole('button', { name: 'Trang trước', exact: true }).click();
      await pager.getByRole('button', { name: 'Trang 1', exact: true }).waitFor();
      const choose = async (label, option) => {
        const control = page.getByRole('combobox', { name: label, exact: true });
        if (await control.evaluate((element) => element.tagName === 'SELECT'))
          return control.selectOption({ label: option });
        await control.click();
        await page.getByRole('option', { name: option, exact: true }).click();
      };
      await choose('Số dòng mỗi trang', '20 / trang');
      await expect.poll(() => rows.count()).toBe(20);
      expect(auditQueries.some((url) => url.searchParams.get('size') === '20')).toBe(true);
      await pager.getByRole('button', { name: 'Trang sau', exact: true }).click();
      await expect.poll(() => rows.count()).toBe(7);
      expect(await pager.getByRole('button', { name: 'Trang sau', exact: true }).isDisabled()).toBe(true);
      await openSearchFilters(page, 'Bộ lọc hoạt động');
      await page.getByRole('checkbox', { name: 'Nhận tiền bàn giao', exact: true }).check();
      await page
        .getByRole('dialog', { name: 'Bộ lọc hoạt động', exact: true })
        .getByRole('button', { name: 'Đóng', exact: true })
        .click();
      await expect.poll(() => rows.count()).toBe(20);
      await pager.getByRole('button', { name: 'Trang 1', exact: true }).waitFor();
      await expect
        .poll(() =>
          auditQueries.some(
            (url) => url.searchParams.get('actions') === 'service.cash_received' && !url.searchParams.has('beforeId'),
          ),
        )
        .toBe(true);
      const searchInput = page.getByRole('textbox', { name: 'Tìm trong lịch sử', exact: true });
      await searchInput.fill('nhan tien');
      await searchInput.press('Enter');
      await expect
        .poll(() =>
          auditQueries.some(
            (url) =>
              url.searchParams.get('search') === 'nhan tien' &&
              url.searchParams.get('searchActions')?.includes('service.cash_received') &&
              url.searchParams.get('actions') === 'service.cash_received' &&
              !url.searchParams.has('beforeId'),
          ),
        )
        .toBe(true);
      await searchInput.fill('');
      await searchInput.press('Enter');
      const listScroll = page.locator('[class*="timelineScroll"]');
      expect(await listScroll.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
      await listScroll.evaluate((element) => {
        element.scrollTop = 150;
      });
      const listTop = await listScroll.evaluate((element) => element.scrollTop);
      const criteriaModal = await openSearchFilters(page, 'Bộ lọc hoạt động');
      const criteriaBody = criteriaModal.locator('[data-dialog-body]');
      expect(await criteriaBody.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
      await criteriaBody.evaluate((element) => {
        element.scrollTop = 150;
      });
      expect(await criteriaBody.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      expect(await criteriaModal.evaluate((element) => element.scrollTop)).toBe(0);
      expect(await criteriaModal.getByRole('button', { name: 'Đóng', exact: true }).isVisible()).toBe(true);
      expect(await listScroll.evaluate((element) => element.scrollTop)).toBe(listTop);
      expect(await page.evaluate(() => globalThis.scrollY)).toBe(0);
      await criteriaModal.getByRole('button', { name: 'Đóng', exact: true }).click();
      expect(await listScroll.evaluate((element) => element.scrollTop)).toBe(listTop);
      await listScroll.evaluate((element) => {
        element.scrollTop = 0;
      });
      await capture('/tmp/stayflow-audit-ux-desktop.png');
      await rows.first().click();
      const drawer = page.getByRole('dialog');
      await drawer.getByText('Trước thay đổi', { exact: true }).waitFor();
      await drawer.getByText('Chờ xử lý', { exact: true }).waitFor();
      await drawer.getByText('Đã nhận', { exact: true }).waitFor();
      await drawer
        .getByText(/Số tiền: 30\.000\s*₫/)
        .first()
        .waitFor();
      expect(await drawer.getByText('Mã tham chiếu kỹ thuật', { exact: true }).count()).toBe(0);
      await drawer
        .getByText('Người thu tiền: Lê Thị Lan · Người xác nhận nhận tiền: Lễ tân thử nghiệm', { exact: true })
        .waitFor();
      expect(await drawer.getByText('0274c345-4400-4bdc-abcd-6636bc577112', { exact: true }).count()).toBe(0);
      expect(await drawer.getByText('internal-staff-reference', { exact: true }).count()).toBe(0);
      await drawer.getByRole('button', { name: /Xem thêm/ }).click();
      await expect
        .poll(() =>
          auditQueries.some(
            (url) => url.searchParams.get('entityId') === 'booking' && url.searchParams.has('beforeId'),
          ),
        )
        .toBe(true);
      await drawer
        .getByRole('button', { name: /Nhận tiền bàn giao/ })
        .nth(1)
        .click();
      await drawer.getByText('Bàn giao lần 2', { exact: true }).waitFor();
      await capture('/tmp/stayflow-audit-ux-drawer.png');
      await page.mouse.click(20, 300);
      await drawer.waitFor({ state: 'detached' });
      await openSearchFilters(page, 'Bộ lọc hoạt động');
      await page.getByRole('combobox', { name: 'Người thực hiện', exact: true }).click();
      await page.getByRole('searchbox', { name: 'Gõ để tìm', exact: true }).fill('Lễ tân');
      await page.getByRole('option', { name: 'Lễ tân thử nghiệm', exact: true }).click();
      await page.getByRole('combobox', { name: 'Phòng', exact: true }).click();
      await page.getByRole('searchbox', { name: 'Gõ để tìm', exact: true }).fill('101');
      await page.getByRole('option', { name: '101', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Bộ lọc hoạt động', exact: true })
        .getByRole('button', { name: 'Đóng', exact: true })
        .click();
      await expect
        .poll(() =>
          auditQueries.some(
            (url) => url.searchParams.get('actorId') === 'staff' && url.searchParams.get('entityId') === 'room',
          ),
        )
        .toBe(true);
      for (const width of [1024, 768, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await capture(`/tmp/stayflow-audit-ux-${width}.png`);
        await openSearchFilters(page, 'Bộ lọc hoạt động');
        await page.getByRole('dialog').getByRole('checkbox', { name: 'Nhận tiền bàn giao', exact: true }).waitFor();
        expect(
          await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        ).toBe(true);
        await capture(`/tmp/stayflow-audit-ux-filter-${width}.png`);
        await expect
          .poll(() =>
            page.getByRole('dialog').evaluate((element) => Number(globalThis.getComputedStyle(element).opacity)),
          )
          .toBe(1);
        await page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
      }
      Object.assign(events[0], {
        actionCode: 'service.order.created',
        details: {},
        changes: {
          total: { before: null, after: 30000 },
          items: {
            before: null,
            after: Array.from({ length: 15 }, (_, i) => ({
              itemId: `hidden-item-${i}`,
              ...(i ? { itemName: `Mặt hàng ${i + 1}` } : {}),
              qty: 1,
              unitPrice: 2000,
            })),
          },
        },
      });
      await page.goto(`${origin}/hotel/audit`);
      await rows.first().click();
      const created = page.getByRole('dialog');
      await created.getByRole('heading', { name: 'Thông tin được tạo', exact: true }).waitFor();
      expect(await created.getByText('Trước thay đổi', { exact: true }).count()).toBe(0);
      await created.getByText('1. Tên mặt hàng chưa được lưu', { exact: true }).waitFor();
      expect(await created.getByText('15. Mặt hàng 15', { exact: true }).isVisible()).toBe(false);
      await created.locator('summary').click();
      await created.getByText('15. Mặt hàng 15', { exact: true }).waitFor();
      await created.locator('summary').click();
      expect(await created.getByText('15. Mặt hàng 15', { exact: true }).isVisible()).toBe(false);
      expect(await created.innerText()).not.toContain('hidden-item-');
      expect(await created.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
      await capture('/tmp/stayflow-audit-ux-created-mobile.png');
      expect(errors).toEqual([]);
      expect(unexpected).toEqual([]);
      expect(writes).toEqual([]);
    } catch (error) {
      await page?.screenshot({ path: '/tmp/stayflow-audit-ux-browser-failure.png', fullPage: true });
      throw error;
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);
