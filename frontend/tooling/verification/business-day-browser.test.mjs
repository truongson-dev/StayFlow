import { cleanupAll } from './cleanup.mjs';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { staffAccessFixture, staffDutyFixture } from './staff-duty-fixture.mjs';

// Rendered production Console with synthetic API; real database races are covered by Finance integration tests.
it.runIf(process.env.FE_BUSINESS_DAY_BROWSER_TEST === '1')(
  'keeps the original closing date after a lost response and makes read-only closing reachable',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN' });
      const now = new Date().toISOString();
      const later = new Date(Date.now() + 172800000).toISOString();
      const session = {
        status: 'AUTHENTICATED',
        accessToken: 'fixture-access',
        refreshToken: 'fixture-refresh',
        tokenType: 'Bearer',
        serverTime: now,
        expiresAt: later,
      };
      const identity = {
        type: 'STAFF',
        id: 'staff',
        accommodationId: 'hotel',
        email: 'fixture@example.test',
        name: 'Manager',
        accommodationName: null,
        roomCode: null,
        roleCodes: ['accountant'],
        permissionCodes: ['property.accommodation.read', 'finance.business_day.read', 'finance.business_day.close'],
      };
      const errors = [],
        posts = [];
      let native = true,
        current = '2026-10-10';
      // The backend decides when the open day can be closed; the first checks run before that time.
      let latest = '2026-10-09';
      let issues = [{ kind: 'cashShift', referenceId: 'shift', label: 'Ca thu ngân chưa đóng' }];
      const olderReceipts = ['2026-10-09', '2026-10-08', '2026-10-07', '2026-10-06'].map((date) => ({
        id: date,
        accommodationId: 'hotel',
        businessDate: date,
        openedAt: '2026-10-06T03:00:00Z',
        closedAt: now,
        closedByActorType: 'OWNER',
        closedByActorId: 'owner',
        note: `Đối soát ${date}`,
      }));
      const historyRequests = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/api/**', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname;
        const json = (value) => route.fulfill({ json: value });
        if (path.endsWith('/refresh')) return json(session);
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
        if (path === '/api/staff/accommodations/hotel/work-shifts/current')
          return json(staffDutyFixture(identity, now, later));
        if (path === '/api/property/accommodations/hotel')
          return json({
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
            pmsProfileId: native ? 'StayFlow' : 'EXTERNAL',
            createdAt: now,
            updatedAt: now,
          });
        if (path.endsWith('/business-days/current'))
          return json({
            businessDate: current,
            latestClosableDate: latest,
            closableFrom: `${current}T23:00:00Z`,
            native,
            issues,
          });
        if (path === '/api/finance/accommodations/hotel/business-days') {
          const before = url.searchParams.get('before');
          historyRequests.push(before);
          const receipts = posts.length
            ? [
                {
                  id: 'day',
                  accommodationId: 'hotel',
                  businessDate: '2026-10-10',
                  openedAt: '2026-10-10T03:00:00Z',
                  closedAt: now,
                  closedByActorType: 'STAFF',
                  closedByActorId: 'staff',
                  note: 'Đối soát đầy đủ',
                },
                ...olderReceipts,
              ]
            : olderReceipts;
          const eligible = receipts.filter((day) => !before || day.businessDate < before);
          const items = eligible.slice(0, 2);
          return json({ items, nextBefore: eligible.length > 2 ? items.at(-1).businessDate : null });
        }
        if (path === '/api/finance/accommodations/hotel/business-days/2026-10-10' && request.method() === 'GET') {
          return posts.length
            ? json({
                id: 'day',
                accommodationId: 'hotel',
                businessDate: '2026-10-10',
                openedAt: '2026-10-10T03:00:00Z',
                closedAt: now,
                closedByActorType: 'STAFF',
                closedByActorId: 'staff',
                note: posts[0].note,
              })
            : route.fulfill({ status: 404, json: { code: 'FINANCE_NOT_FOUND' } });
        }
        if (path.endsWith('/close') && request.method() === 'POST') {
          posts.push({ path, note: url.searchParams.get('note'), body: request.postData() });
          current = '2026-10-11';
          if (posts.length === 1) return route.abort('failed');
          await new Promise((done) => setTimeout(done, 250));
          return json({
            id: 'day',
            accommodationId: 'hotel',
            businessDate: '2026-10-10',
            openedAt: '2026-10-10T03:00:00Z',
            closedAt: now,
            closedByActorType: 'STAFF',
            closedByActorId: 'staff',
            note: url.searchParams.get('note'),
          });
        }
        if (path.endsWith('/unread-count')) return json({ count: 0 });
        if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
        return json({ items: [], page: 0, size: 20, hasNext: false });
      });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/hotel/reports/closing`);
      const panel = page.locator('section[aria-label="Chốt ngày kinh doanh"]');
      const history = page.locator('section[aria-label="Lịch sử chốt ngày"]');
      await history.getByText('Đối soát 2026-10-09', { exact: true }).waitFor();
      await history.getByRole('button', { name: 'Xem các ngày trước', exact: true }).click();
      await history.getByText('Đối soát 2026-10-07', { exact: true }).waitFor();
      expect(historyRequests).toContain('2026-10-08');
      await panel.getByText('Cần người có quyền xử lý mục này.', { exact: true }).waitFor();
      // The open day is older than the hotel's calendar day, and the real closing time and date are shown, with the
      // settings path only for a viewer who can read business policies.
      await panel.getByText(/^Hôm nay là \d{2}\/\d{2}\/\d{4}; ngày kinh doanh 10\/10\/2026 vẫn đang mở\.$/).waitFor();
      await panel.getByText('Chốt từ 06:00 · 11/10/2026', { exact: true }).waitFor();
      await panel.getByText('Giờ chốt của cơ sở: 06:00 sáng hôm sau.', { exact: true }).waitFor();
      expect(await panel.getByText(/^Nguồn: /).count()).toBe(0);
      identity.permissionCodes.push('configuration.business_policy.read');
      await page.reload();
      await panel.getByText('Nguồn: Cấu hình khách sạn → Quy định vận hành → Ca thu ngân', { exact: true }).waitFor();
      latest = '2026-10-10';
      expect(await panel.getByRole('button', { name: /^Chốt ngày / }).getAttribute('aria-disabled')).toBe('true');
      issues = [];
      await panel.getByRole('button', { name: 'Kiểm tra lại', exact: true }).click();
      await panel.getByRole('button', { name: /^Chốt ngày / }).click();
      let dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'Ghi chú chốt ngày', exact: true }).fill('Đối soát đầy đủ');
      await dialog.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      expect(posts).toHaveLength(0);
      dialog = page.getByRole('dialog');
      expect(await dialog.getByRole('textbox', { name: 'Ghi chú chốt ngày', exact: true }).inputValue()).toBe(
        'Đối soát đầy đủ',
      );
      await dialog.getByRole('button', { name: 'Xác nhận chốt ngày', exact: true }).click();
      await expect.poll(() => posts.length).toBe(1);
      await expect
        .poll(() => panel.getByRole('button', { name: 'Kiểm tra lại', exact: true }).getAttribute('aria-disabled'))
        .not.toBe('true');
      await dialog.waitFor({ state: 'detached' });
      await history.getByText('Đối soát đầy đủ', { exact: true }).waitFor();
      expect(posts).toHaveLength(1);
      expect(posts[0]).toMatchObject({
        path: '/api/finance/accommodations/hotel/business-days/2026-10-10/close',
        note: 'Đối soát đầy đủ',
        body: null,
      });
      identity.permissionCodes = ['property.accommodation.read', 'finance.business_day.read'];
      await page.reload();
      await panel.getByText('Bạn có thể xem checklist; cần quyền chốt ngày để hoàn tất.', { exact: true }).waitFor();
      expect(await panel.getByRole('button', { name: /^Chốt ngày / }).count()).toBe(0);
      // A hotel on an external PMS closes no day in StayFlow: Báo cáo stays in the menu but opens an explanation, and
      // the end-of-day panel is not mounted behind it.
      native = false;
      await page.reload();
      const notice = page.getByRole('dialog', {
        name: 'Tính năng này không dùng cho khách sạn dùng PMS ngoài',
        exact: true,
      });
      await notice.waitFor();
      await notice.getByText('Báo cáo được lập ở PMS đó', { exact: false }).waitFor();
      expect(await page.getByRole('button', { name: 'Báo cáo', exact: true, includeHidden: true }).count()).toBe(1);
      expect(await page.getByText('Bạn có thể xem checklist; cần quyền chốt ngày để hoàn tất.').count()).toBe(0);
      expect(await page.getByRole('button', { name: /^Chốt ngày / }).count()).toBe(0);
      expect(posts).toHaveLength(1);
      expect(errors).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);
