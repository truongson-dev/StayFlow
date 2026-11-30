import { cleanupAll } from './cleanup.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

const ZONE = 'Asia/Ho_Chi_Minh';

// What each tab says while the hotel has no record at all: [tab, title, what the tab is for, the first real step].
const inventoryTabs = [
  ['Hàng hóa', 'Chưa có mặt hàng', 'Theo dõi hàng hóa, dịch vụ và tồn kho.', 'Thêm mặt hàng trước khi tạo phiếu kho.'],
  [
    'Nhà cung cấp',
    'Chưa có nhà cung cấp',
    'Lưu thông tin những nơi cơ sở nhập hàng.',
    'Thêm nhà cung cấp để gắn vào phiếu kho khi cần.',
  ],
  [
    'Phiếu kho',
    'Chưa có phiếu kho',
    'Ghi nhận hàng nhập, xuất, điều chỉnh và kiểm kê.',
    'Tạo phiếu đầu tiên sau khi đã có mặt hàng.',
  ],
  [
    'Nhật ký kho',
    'Chưa có biến động kho',
    'Ghi lại mọi lần hàng nhập vào, xuất ra hoặc điều chỉnh.',
    'Biến động xuất hiện khi nhập, xuất hoặc cập nhật tồn bằng phiếu kho, hoặc khi đơn dịch vụ dùng hàng.',
  ],
  [
    'Đơn dịch vụ',
    'Chưa có đơn dịch vụ',
    'Theo dõi đơn hàng và dịch vụ của khách.',
    'Tạo đơn khi khách mua hàng hoặc dùng dịch vụ.',
  ],
];
const financeTabs = [
  [
    'Sổ quỹ',
    'Chưa có phiếu trong khoảng ngày này',
    'Theo dõi các khoản thu và khoản chi của cơ sở.',
    'Bắt đầu bằng phiếu thu hoặc chi đầu tiên.',
  ],
  [
    'Ca thu ngân',
    'Chưa có ca thu ngân trong khoảng ngày này',
    'Theo dõi tiền đầu ca, thu chi tiền mặt và chênh lệch của từng ca.',
    'Ca được mở và đóng tại quầy lễ tân.',
  ],
  [
    'Công nợ',
    'Chưa có khoản phải thu',
    'Theo dõi số tiền các bên còn nợ cơ sở.',
    'Thêm khoản phải thu đầu tiên để theo dõi hạn thu.',
  ],
];
// The button each tab offers its first step with; Nhật ký kho and Ca thu ngân are read-only.
const stepButtons = {
  'Hàng hóa': 'Thêm mặt hàng',
  'Nhà cung cấp': 'Thêm nhà cung cấp',
  'Phiếu kho': 'Tạo phiếu kho',
  'Đơn dịch vụ': 'Tạo đơn dịch vụ',
  'Sổ quỹ': 'Ghi thu chi',
  'Công nợ': 'Thêm khoản phải thu',
};

/*
 * Empty Kho and Thu chi tabs: a desk illustration, one line on what the tab is for and the first real step. The step
 * and its button are offered only to a viewer who may take it; a read-only viewer sees the purpose alone, and a hotel
 * that runs without cashier shifts is told so instead of being sent to open one.
 */
it.runIf(process.env.FE_CONSOLE_EMPTY_STATES_BROWSER_TEST === '1')(
  'Console empty Kho and Thu chi tabs say what the tab is for, the first step and offer its button only when allowed',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const directory = resolve('test-results/console-empty-states');
      await mkdir(directory, { recursive: true });
      const now = new Date().toISOString(),
        later = new Date(Date.now() + 172800000).toISOString();
      const session = {
        status: 'AUTHENTICATED',
        accessToken: 'fixture-access',
        refreshToken: 'fixture-refresh',
        tokenType: 'Bearer',
        serverTime: now,
        expiresAt: later,
      };
      const reads = [
        'property.accommodation.read',
        'inventory.item.read',
        'inventory.supplier.read',
        'inventory.document.read',
        'inventory.service_order.read',
        'finance.cash_entry.read',
        'finance.cash_shift.read',
        'finance.debt.read',
      ];
      const writes = [
        'inventory.item.manage',
        'inventory.supplier.manage',
        'inventory.document.create',
        'inventory.service_order.create',
        'finance.cash_entry.create',
        'finance.debt.create',
      ];
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(Date.now());

      async function open(permissionCodes, cashMode, width) {
        const identity = {
          type: 'STAFF',
          id: 'staff',
          accommodationId: 'hotel',
          email: 'fixture@example.test',
          name: 'Manager',
          accommodationName: null,
          roomCode: null,
          roleCodes: ['manager'],
          permissionCodes,
        };
        const page = await browser.newPage({ viewport: { width, height: 900 }, locale: 'vi-VN' });
        const errors = [],
          unanswered = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.route('**/api/**', async (route) => {
          const path = new URL(route.request().url()).pathname;
          const json = (data, status = 200) => route.fulfill({ status, json: data });
          const paged = (items = []) => json({ items, page: 0, size: 100, hasNext: false });
          if (path.endsWith('/refresh')) return json({ status: 'AUTHENTICATED', ...session });
          if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
          if (path === '/api/authentication/me') return json(identity);
          if (path === '/api/staff/accommodations/hotel/work-shifts/current')
            return json(staffDutyFixture(identity, now, later));
          if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
          if (path.endsWith('/unread-count')) return json({ count: 0 });
          if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
          if (path === '/api/notification/accommodations/hotel/notifications') return paged();
          if (path === '/api/property/accommodations/hotel/owner')
            return json({ name: 'Trần Thị Hạnh', email: 'owner@example.test', phone: null, active: true });
          if (path === '/api/property/accommodations/hotel')
            return json({
              id: 'hotel',
              ownerId: 'owner',
              name: 'Fixture Hotel',
              code: 'HOTEL',
              type: 'hotel',
              address: '12 Trần Phú, Đà Nẵng',
              hotline: '0236 3888 999',
              email: 'hotel@example.test',
              status: 'active',
              deletedAt: null,
              timeZone: ZONE,
              pmsProfileId: 'StayFlow',
              createdAt: now,
              updatedAt: now,
            });
          if (path === '/api/finance/accommodations/hotel/cash-shifts/current')
            return json({ mode: cashMode, businessDate: today, shift: null });
          if (path === '/api/finance/accommodations/hotel/cash-entries/business-date')
            return json({ businessDate: today });
          if (path === '/api/finance/accommodations/hotel/cash-entries/summary')
            return json({ totalIn: 0, totalOut: 0, net: 0, byGroup: [], byMethod: [] });
          if (path === '/api/finance/accommodations/hotel/debts/summary') return json({ asOf: today, items: [] });
          if (
            /^\/api\/inventory\/accommodations\/hotel\/(items|suppliers|documents|movements|service-orders)$/.test(
              path,
            ) ||
            /^\/api\/finance\/accommodations\/hotel\/(cash-entries|cash-shifts|debts)$/.test(path)
          )
            return paged();
          unanswered.push(path);
          return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
        });
        await rememberConsoleSession(page, origin, session);
        return { page, errors, unanswered, main: page.getByRole('main') };
      }

      async function walk({ page, main }, route, tabs, allowed, shot) {
        await page.goto(`${origin}/hotel/${route}`);
        for (const [tab, title, purpose, step] of tabs) {
          await main.getByRole('tab', { name: tab, exact: true }).click();
          await main.getByText(title, { exact: true }).waitFor();
          await main.getByText(purpose, { exact: true }).waitFor();
          // The first step is told to everybody who may take it; the rest only get what stays true for all.
          const told = allowed || tab === 'Nhật ký kho' || tab === 'Ca thu ngân';
          expect(await main.getByText(step, { exact: true }).count(), `${tab} step`).toBe(told ? 1 : 0);
          const button = stepButtons[tab];
          if (button)
            expect(await main.getByRole('button', { name: button, exact: true }).count(), tab).toBe(allowed ? 1 : 0);
          expect(await main.getByText('Không có kết quả phù hợp', { exact: true }).count(), tab).toBe(0);
          expect(await main.getByRole('columnheader').count(), `${tab} header`).toBe(0);
          expect(
            await page.evaluate(
              () => globalThis.document.documentElement.scrollWidth <= globalThis.document.documentElement.clientWidth,
            ),
          ).toBe(true);
          if (shot) await page.screenshot({ path: resolve(directory, `${shot}-${tab.replaceAll(' ', '-')}.png`) });
        }
      }

      // A manager sees every tab's first step and its button, at desktop and phone width.
      for (const width of [1440, 390]) {
        const manager = await open([...reads, ...writes], 'DAILY', width);
        await walk(manager, 'inventory', inventoryTabs, true, `manager-${width}-kho`);
        await walk(manager, 'finance', financeTabs, true, `manager-${width}-thu-chi`);
        expect(manager.errors).toEqual([]);
        expect(manager.unanswered).toEqual([]);
        await manager.page.close();
      }

      // A read-only viewer is told what the tab is for, never to do what the screen will not let them.
      const viewer = await open(reads, 'DAILY', 1440);
      await walk(viewer, 'inventory', inventoryTabs, false);
      await walk(viewer, 'finance', financeTabs, false);
      expect(viewer.errors).toEqual([]);
      expect(viewer.unanswered).toEqual([]);
      await viewer.page.close();

      // Without cashier shifts nothing is waiting to be opened, so the tab says so.
      const off = await open(reads, 'OFF', 1440);
      await off.page.goto(`${origin}/hotel/finance`);
      await off.main.getByRole('tab', { name: 'Ca thu ngân', exact: true }).click();
      await off.main.getByText('Cơ sở không dùng ca thu ngân', { exact: true }).waitFor();
      await off.main
        .getByText('Thu tiền mặt không cần mở ca nên không có ca nào để theo dõi.', { exact: true })
        .waitFor();
      expect(await off.main.getByText('Ca được mở và đóng tại quầy lễ tân.', { exact: true }).count()).toBe(0);
      expect(off.errors).toEqual([]);
      expect(off.unanswered).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  240000,
);
