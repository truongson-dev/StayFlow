import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { nativeReservationConsoleFixture } from './native-reservation-console-fixture.mjs';
import { emptyDashboardFixture } from './reporting-dashboard-fixture.mjs';
import { staffAccessFixture } from './staff-duty-fixture.mjs';

const zone = 'Asia/Ho_Chi_Minh';
const hotelDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(Date.now());
const rights = [
  'property.accommodation.read',
  'reporting.dashboard.read',
  'booking.booking.read',
  'reservation.reservation.read',
  'finance.debt.read',
  'inventory.item.read',
  'task.task.read',
  'reporting.report.read',
];

async function chooseSelect(page, scope, label, option) {
  let filters = scope;
  if ((await filters.getByRole('combobox', { name: label, exact: true }).count()) === 0) {
    await scope.getByRole('button', { name: 'Lọc', exact: true }).click();
    filters = page.getByRole('dialog', { name: 'Lọc', exact: true });
    await filters.waitFor();
  }
  const control = filters.getByRole('combobox', { name: label, exact: true });
  if (await control.evaluate((element) => element.tagName === 'SELECT')) await control.selectOption({ label: option });
  else {
    await control.click();
    await page.getByRole('option', { name: option, exact: true }).click();
  }
  const close = filters.getByRole('button', { name: 'Đóng', exact: true });
  if ((await close.count()) > 0 && (await close.isVisible())) await close.click({ timeout: 1000 }).catch(() => {});
}

async function toggleLowStock(page, scope) {
  let filters = scope;
  if ((await filters.getByRole('checkbox', { name: 'Chỉ hàng sắp hết', exact: true }).count()) === 0) {
    await scope.getByRole('button', { name: 'Lọc', exact: true }).click();
    filters = page.getByRole('dialog', { name: 'Lọc', exact: true });
    await filters.waitFor();
  }
  await filters.getByRole('checkbox', { name: 'Chỉ hàng sắp hết', exact: true }).click();
  const close = filters.getByRole('button', { name: 'Đóng', exact: true });
  if ((await close.count()) > 0 && (await close.isVisible())) await close.click({ timeout: 1000 }).catch(() => {});
}

/** Real built Console, synthetic HTTP. No deployment or database is used by these component tests. */
async function fixturePage(
  browser,
  origin,
  role = 'manager',
  { limited = false, external = false, empty = false, permissions = rights, partialTasks = false } = {},
) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, locale: 'vi-VN' });
  const fixture = nativeReservationConsoleFixture();
  fixture.identity.type = role === 'owner' ? 'OWNER' : 'STAFF';
  if (role === 'owner') fixture.identity.id = 'owner';
  fixture.identity.roleCodes = role === 'owner' ? [] : [role];
  fixture.identity.permissionCodes = limited
    ? ['property.accommodation.read', 'reporting.dashboard.read']
    : permissions;
  fixture.hotel.pmsProfileId = external ? 'EXTERNAL' : 'StayFlow';
  const today = hotelDay();
  const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
  const debt = (kind, status) => ({
    id: kind + '-' + status,
    code: kind + '-' + status,
    kind,
    status,
    supplierId: null,
    bookingId: null,
    sourceType: null,
    sourceId: null,
    partyName: kind + ' ' + status,
    contactName: null,
    contactPhone: null,
    contactEmail: null,
    total: 100000,
    settled: status === 'PARTIAL' ? 20000 : 0,
    remaining: status === 'PARTIAL' ? 80000 : status === 'OPEN' ? 100000 : 0,
    dueDate: null,
    agingBucket: 'current',
    note: null,
    version: 0,
    createdAt: fixture.now,
    updatedAt: fixture.now,
  });
  const debts = ['AR', 'AP'].flatMap((kind) =>
    ['OPEN', 'PARTIAL', 'SETTLED', 'VOID'].map((status) => debt(kind, status)),
  );
  const item = (id, stock, active = true, type = 'GOODS') => ({
    id,
    code: 'SKU-' + id,
    name: id,
    type,
    group: 'OTHER',
    unit: 'chai',
    price: 10000,
    hasVat: false,
    stock,
    lowThreshold: 10,
    low: type === 'GOODS' && stock <= 10,
    isActive: active,
    createdAt: fixture.now,
    updatedAt: fixture.now,
  });
  const goods = [
    item('Under threshold', 9),
    item('At threshold', 10),
    item('Above threshold', 11),
    item('Inactive goods', 0, false),
    item('Service item', 0, true, 'SERVICE'),
  ];
  const tasks = [
    ...Array.from({ length: 23 }, (_, i) => ({
      id: 'house-' + i,
      accommodationId: 'hotel',
      roomId: null,
      reservationId: null,
      category: 'house-keeping',
      content: 'House job ' + i,
      status: ['broadcasted', 'claimed', 'force_assigned', 'escalated_to_reception'][i % 4],
      createdByStaffId: null,
      origin: 'manual',
      ownerStaffId: null,
      canClaim: true,
      createdAt: fixture.now,
      updatedAt: fixture.now,
    })),
    {
      id: 'maint-1',
      accommodationId: 'hotel',
      roomId: null,
      reservationId: null,
      category: 'maintenance',
      content: 'Maintenance job',
      status: 'broadcasted',
      createdByStaffId: null,
      origin: 'manual',
      ownerStaffId: null,
      canClaim: true,
      createdAt: fixture.now,
      updatedAt: fixture.now,
    },
  ];
  const paged = (items, url) => {
    const size = Number(url.searchParams.get('size') ?? 100),
      current = Number(url.searchParams.get('page') ?? 0);
    return {
      items: items.slice(current * size, (current + 1) * size),
      page: current,
      size,
      hasNext: (current + 1) * size < items.length,
    };
  };
  fixture.taskActivities = [];
  fixture.taskAttachments = [];
  fixture.handle = async ({ path, url, json }) => {
    if (path === '/api/property/accommodations') {
      await json(paged([fixture.hotel, { ...fixture.hotel, id: 'second', name: 'Second hotel' }], url));
      return true;
    }
    if (path.endsWith('/owner')) {
      await json({ name: 'Owner', email: 'owner@example.test', phone: null, active: true });
      return true;
    }
    if (path === '/api/authorization/accommodations/second/me') {
      await json({ ...staffAccessFixture(fixture.identity), accommodationId: 'second' });
      return true;
    }
    if (path === '/api/property/accommodations/second') {
      await json({ ...fixture.hotel, id: 'second', name: 'Second hotel' });
      return true;
    }
    if (path.endsWith('/tasks') || path.includes('/tasks/')) {
      if (fixture.denyTasks) {
        await json({ code: 'TASK_FORBIDDEN', message: 'Forbidden' }, 403);
        return true;
      }
      const [id, part] = (path.split('/tasks/')[1] ?? '').split('/');
      if (part === 'activities') {
        await json(paged(fixture.taskActivities, url));
        return true;
      }
      if (part === 'attachments') {
        await json(fixture.taskAttachments);
        return true;
      }
      if (id) {
        const task = tasks.find((t) => t.id === id);
        await json(task ?? { code: 'TASK_NOT_FOUND', message: 'Missing' }, task ? 200 : 404);
        return true;
      }
      const visible = tasks.filter(
        (t) =>
          (!url.searchParams.get('category') || t.category === url.searchParams.get('category')) &&
          (!partialTasks || t.id === 'house-0'),
      );
      await json(paged(empty ? [] : visible, url));
      return true;
    }
    if (path.endsWith('/reports')) {
      await json([{ key: 'inventory', title: 'Kho', group: 'Vận hành' }]);
      return true;
    }
    if (path.includes('/reports/inventory')) {
      if (path.endsWith('/export')) {
        await json({ ok: true });
        return true;
      }
      const low = url.searchParams.get('lowStock') === 'true';
      const rows = low
        ? [{ item: 'Historical low goods', stock: 3 }]
        : [
            { item: 'Historical low goods', stock: 3 },
            { item: 'Historical above goods', stock: 15 },
            { item: 'Historical inactive goods', stock: 0 },
          ];
      await json({
        key: 'inventory',
        title: 'Kho',
        from: url.searchParams.get('from'),
        to: url.searchParams.get('to'),
        columns: [
          { key: 'item', label: 'Mặt hàng', kind: 'text' },
          { key: 'stock', label: 'Tồn cuối kỳ', kind: 'number' },
        ],
        rows: empty ? [] : rows,
        totals: { stock: low ? 3 : 18 },
      });
      return true;
    }
    if (path.endsWith('/dashboard')) {
      const dashboard = emptyDashboardFixture(url.searchParams.get('date') ?? today);
      dashboard.rooms = {
        total: 3,
        byStatus: { READY: 3 },
        byBusinessState: { RESERVED: 1, ARRIVING: 1, OVERDUE: 1, DEPARTING: 1 },
      };
      dashboard.exceptions = [
        { key: 'HOUSEKEEPING_OPEN', count: 1 },
        { key: 'MAINTENANCE_OPEN', count: 1 },
        { key: 'DEBTS_UNSETTLED', count: 4 },
        { key: 'STOCK_LOW', count: 2 },
      ];
      dashboard.attention = {
        items: [
          { key: 'ARRIVING', count: 1 },
          { key: 'DEPARTING', count: 1 },
          { key: 'OVERDUE', count: 1 },
          { key: 'RESERVED', count: 1 },
          { key: 'HOUSEKEEPING_OPEN', count: 1 },
          { key: 'MAINTENANCE_OPEN', count: 1 },
          { key: 'DEBTS_UNSETTLED', count: 4 },
          { key: 'STOCK_LOW', count: 2 },
        ],
      };
      const effective = new Set(role === 'owner' ? rights : fixture.identity.permissionCodes);
      const dashboardDate = url.searchParams.get('date') ?? today;
      const attentionPermission = {
        ARRIVING: 'booking.booking.read',
        RESERVED: 'booking.booking.read',
        DEPARTING: 'reservation.reservation.read',
        OVERDUE: 'reservation.reservation.read',
        HOUSEKEEPING_OPEN: 'task.task.read',
        MAINTENANCE_OPEN: 'task.task.read',
        DEBTS_UNSETTLED: 'finance.debt.read',
        STOCK_LOW: dashboardDate === today ? 'inventory.item.read' : 'reporting.report.read',
      };
      dashboard.attention.items = dashboard.attention.items.filter(
        (item) => effective.has(attentionPermission[item.key]) && !(external && item.key === 'DEBTS_UNSETTLED'),
      );
      await json(dashboard);
      return true;
    }
    if (path.endsWith('/tape-chart')) {
      const from = url.searchParams.get('from') ?? today;
      await json({
        from,
        to: from,
        rooms:
          empty || path.includes('/second/')
            ? []
            : [
                {
                  roomId: 'r101',
                  roomCode: '101',
                  roomTypeId: 'type',
                  statusCode: 'READY',
                  isActive: true,
                  businessStates: ['RESERVED'],
                  segments: [
                    {
                      bookingId: 'b101',
                      bookingRoomId: 'br101',
                      code: 'BK101',
                      guestName: 'Khach 101',
                      roomTypeId: 'type',
                      checkIn: `${from}T07:00:00Z`,
                      checkOut: `${from}T17:00:00Z`,
                      status: 'CONFIRMED',
                      roomStatus: 'PENDING',
                      businessStates: ['RESERVED'],
                    },
                  ],
                },
                {
                  roomId: 'r102',
                  roomCode: '102',
                  roomTypeId: 'type',
                  statusCode: 'READY',
                  isActive: true,
                  businessStates: ['ARRIVING'],
                  segments: [
                    {
                      bookingId: 'b102',
                      bookingRoomId: 'br102',
                      code: 'BK102',
                      guestName: 'Khach 102',
                      roomTypeId: 'type',
                      checkIn: `${from}T07:00:00Z`,
                      checkOut: `${from}T17:00:00Z`,
                      status: 'CONFIRMED',
                      roomStatus: 'PENDING',
                      businessStates: ['ARRIVING'],
                    },
                  ],
                },
                {
                  roomId: 'r103',
                  roomCode: '103',
                  roomTypeId: 'type',
                  statusCode: 'READY',
                  isActive: false,
                  businessStates: ['RESERVED', 'ARRIVING'],
                  segments: [],
                },
                {
                  roomId: 'r104',
                  roomCode: '104',
                  roomTypeId: 'type',
                  statusCode: 'READY',
                  isActive: true,
                  businessStates: [],
                  segments: [],
                },
              ],
        unassigned: [],
        reservationHistory: { complete: true, knownFrom: null },
      });
      return true;
    }
    if (path.endsWith('/unassigned-rooms')) {
      await json({ total: 0, items: [] });
      return true;
    }
    if (path.endsWith('/debts/summary')) {
      await json({
        asOf: today,
        items: ['AR', 'AP'].map((kind) => ({
          kind,
          totalRemaining: 180000,
          buckets: { current: 180000, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0 },
        })),
      });
      return true;
    }
    if (path.endsWith('/debts')) {
      const kind = url.searchParams.get('kind'),
        status = url.searchParams.get('status');
      await json(
        paged(
          debts.filter((row) => !empty && (!kind || row.kind === kind) && (!status || row.status === status)),
          url,
        ),
      );
      return true;
    }
    if (path.endsWith('/items')) {
      const low = url.searchParams.get('low') === 'true';
      await json(
        paged(
          goods.filter((row) => !empty && (!low || row.low)),
          url,
        ),
      );
      return true;
    }
    if (path.startsWith('/api/notification/')) {
      await json({ items: [], nextCursor: null });
      return true;
    }
    return false;
  };
  await fixture.install(page);
  await rememberConsoleSession(page, origin, fixture.session);
  return { page, fixture, today, yesterday };
}

describe.runIf(process.env.FE_DASHBOARD_ATTENTION_BROWSER_TEST === '1')('Console dashboard attention presets', () => {
  let host, browser, stop;
  beforeAll(async () => {
    host = await startConsoleHost();
    stop = host.stop;
    browser = await chromium.launch(browserOptions());
  }, 60000);
  afterAll(async () => {
    await browser?.close();
    if (stop) await stop();
  });

  it.each(['owner', 'manager', 'receptionist', 'accountant', 'custom'])(
    'opens four exact presets using the effective rights of %s',
    async (role) => {
      const { page, fixture } = await fixturePage(browser, host.origin, role);
      const main = page.getByRole('main');
      const dashboard = async () => {
        await page.goto(host.origin + '/hotel/dashboard');
        await main.getByRole('heading', { name: 'Cần chú ý', exact: true }).waitFor();
      };
      try {
        await dashboard();
        // Task tiles lead only where the Console task workspace admits this person; others keep the count.
        const taskConsole = ['owner', 'manager', 'receptionist'].includes(role);
        await main.getByText('Buồng phòng', { exact: true }).waitFor();
        for (const label of ['Buồng phòng', 'Bảo trì chưa xong'])
          expect(await main.getByRole('button', { name: new RegExp('^' + label + ' 1$') }).count()).toBe(
            taskConsole ? 1 : 0,
          );
        for (const [label, state, shown, hidden] of [
          ['Chờ nhận phòng', 'reserved', '101', '102'],
          ['Sắp đến hôm nay', 'arriving', '102', '101'],
        ]) {
          await main.getByRole('button', { name: new RegExp('^' + label + ' 1$') }).click();
          await expect.poll(() => new URL(page.url()).searchParams.get('attention')).toBe(state);
          await main.getByText(shown, { exact: true }).waitFor();
          const tapeRequest = fixture.requests.filter((r) => r.path.endsWith('/tape-chart')).at(-1);
          expect(tapeRequest?.query.from).toBeUndefined();
          expect(tapeRequest?.query.to).toBeUndefined();
          await expect.poll(() => main.getByText(hidden, { exact: true }).count()).toBe(0);
          await expect.poll(() => main.getByText('103', { exact: true }).count()).toBe(0);
          await page.reload();
          await main.getByText(shown, { exact: true }).waitFor();
          await chooseSelect(page, main, 'Lọc theo trạng thái nghiệp vụ', 'Tất cả trạng thái nghiệp vụ');
          await main.getByText('104', { exact: true }).waitFor();
          await page.goBack();
          await main.getByText(shown, { exact: true }).waitFor();
          await expect.poll(() => main.getByText('104', { exact: true }).count()).toBe(0);
          await page.goForward();
          await main.getByText('104', { exact: true }).waitFor();
          await dashboard();
        }
        await main.getByRole('button', { name: /^Công nợ 4$/ }).click();
        await expect.poll(() => new URL(page.url()).pathname).toBe('/hotel/finance/debts');
        expect(new URL(page.url()).searchParams.get('attention')).toBe('unsettled');
        for (const name of ['AR OPEN', 'AR PARTIAL', 'AP OPEN', 'AP PARTIAL'])
          await main.getByText(name, { exact: true }).waitFor();
        for (const name of ['AR SETTLED', 'AR VOID', 'AP SETTLED', 'AP VOID'])
          await expect.poll(() => main.getByText(name, { exact: true }).count()).toBe(0);
        await expect.poll(() => main.getByText('Tổng phải thu', { exact: true }).isVisible()).toBe(true);
        await expect.poll(() => main.getByText('Tổng phải trả', { exact: true }).isVisible()).toBe(true);
        // Both kinds owe 180,000; showing two zero balances here would silently net them.
        await expect.poll(() => main.getByText(/^180\.000\s*₫$/).count()).toBe(2);
        await main.getByRole('tab', { name: 'Phải trả', exact: true }).click();
        await expect
          .poll(() => main.getByRole('tab', { name: 'Phải trả', exact: true }).getAttribute('aria-selected'))
          .toBe('true');
        for (const name of ['AP OPEN', 'AP PARTIAL']) await main.getByText(name, { exact: true }).waitFor();
        for (const name of ['AR OPEN', 'AR PARTIAL'])
          await expect.poll(() => main.getByText(name, { exact: true }).count()).toBe(0);
        expect(new URL(page.url()).searchParams.get('attention')).toBe('unsettled');
        expect(
          await page.getByText('Không tìm thấy khoản công nợ này. Có thể đã bị hủy hoặc xóa.', { exact: true }).count(),
        ).toBe(0);
        await page.reload();
        await main.getByText('AP OPEN', { exact: true }).waitFor();
        await chooseSelect(page, main, 'Trạng thái', 'Mọi trạng thái');
        await expect.poll(() => new URL(page.url()).searchParams.has('attention')).toBe(false);
        for (const name of ['AR SETTLED', 'AP SETTLED', 'AR OPEN', 'AP OPEN'])
          await main.getByText(name, { exact: true }).waitFor();
        await page.goBack();
        await main.getByText('AP OPEN', { exact: true }).waitFor();
        await expect.poll(() => main.getByText('AR SETTLED', { exact: true }).count()).toBe(0);
        await page.goForward();
        await expect.poll(() => new URL(page.url()).searchParams.has('attention')).toBe(false);
        for (const name of ['AR SETTLED', 'AP SETTLED', 'AR OPEN', 'AP OPEN'])
          await main.getByText(name, { exact: true }).waitFor();
        await dashboard();
        await main.getByRole('button', { name: /^Hàng sắp hết 2$/ }).click();
        await main.getByText('Under threshold', { exact: true }).waitFor();
        await main.getByText('At threshold', { exact: true }).waitFor();
        for (const name of ['Inactive goods', 'Service item', 'Above threshold'])
          await expect.poll(() => main.getByText(name, { exact: true }).count()).toBe(0);
        expect(fixture.requests.some((r) => r.path.endsWith('/items') && r.query.low === 'true')).toBe(true);
        await page.reload();
        await main.getByText('At threshold', { exact: true }).waitFor();
        await toggleLowStock(page, main);
        await main.getByText('Inactive goods', { exact: true }).waitFor();
        await main.getByText('Service item', { exact: true }).waitFor();
        await page.goBack();
        await main.getByText('At threshold', { exact: true }).waitFor();
        await expect.poll(() => main.getByText('Inactive goods', { exact: true }).count()).toBe(0);
        await page.goForward();
        await main.getByText('Inactive goods', { exact: true }).waitFor();
        expect(fixture.unexpected).toEqual([]);
        expect(fixture.errors).toEqual([]);
        expect(fixture.reports).toEqual([]);
        expect(fixture.requests.filter((r) => r.method !== 'GET' && !r.path.endsWith('/refresh'))).toEqual([]);
      } finally {
        await page.close();
      }
    },
    90000,
  );

  it('explains stale stock URLs without requesting current items, and preserves permission/PMS boundaries', async () => {
    const { page, fixture, yesterday } = await fixturePage(browser, host.origin);
    try {
      await page.goto(`${host.origin}/hotel/inventory?attention=low-stock&accommodationId=hotel&date=${yesterday}`);
      await page
        .getByRole('main')
        .getByText(/^Kho hiển thị tồn hiện tại/)
        .waitFor();
      expect(fixture.requests.some((r) => r.path.endsWith('/items'))).toBe(false);
      await page.getByRole('button', { name: 'Mở Kho hiện tại', exact: true }).click();
      await page.getByRole('main').getByText('Above threshold', { exact: true }).waitFor();
      expect(fixture.unexpected).toEqual([]);
      expect(fixture.errors).toEqual([]);
    } finally {
      await page.close();
    }
    for (const options of [{ limited: true }, { external: true }]) {
      const state = await fixturePage(browser, host.origin, 'custom', options);
      try {
        await state.page.goto(host.origin + '/hotel/dashboard');
        const main = state.page.getByRole('main');
        if (options.limited)
          await expect.poll(() => main.getByRole('heading', { name: 'Cần chú ý', exact: true }).count()).toBe(0);
        else await main.getByRole('heading', { name: 'Cần chú ý', exact: true }).waitFor();
        for (const name of ['Công nợ', 'Hàng sắp hết', 'Quá giờ trả phòng', 'Trả phòng hôm nay'])
          await expect
            .poll(() => main.getByRole('button', { name: new RegExp('^' + name + ' [0-9]') }).count())
            .toBe(0);
        if (options.limited) {
          await state.page.goto(host.origin + '/hotel/finance/debts?attention=unsettled&accommodationId=hotel');
          await expect.poll(() => new URL(state.page.url()).pathname.startsWith('/hotel/finance')).toBe(false);
          expect(state.fixture.requests.some((r) => r.path.endsWith('/debts'))).toBe(false);
        } else {
          await main.getByRole('button', { name: /^Chờ nhận phòng 1$/ }).click();
          await main.getByText('101', { exact: true }).waitFor();
        }
        expect(state.fixture.unexpected).toEqual([]);
        expect(state.fixture.errors).toEqual([]);
      } finally {
        await state.page.close();
      }
    }
  }, 90000);

  it.each(['manager', 'receptionist', 'accountant', 'custom'])(
    'omits cards without effective source rights for %s',
    async (role) => {
      const { page, fixture } = await fixturePage(browser, host.origin, role, { limited: true });
      try {
        await page.goto(host.origin + '/hotel/dashboard');
        const main = page.getByRole('main');
        await main.getByText('Tình trạng phòng', { exact: true }).waitFor();
        expect(await main.getByRole('heading', { name: 'Cần chú ý', exact: true }).count()).toBe(0);
        for (const label of [
          'Chờ nhận phòng',
          'Sắp đến hôm nay',
          'Công nợ',
          'Hàng sắp hết',
          'Buồng phòng',
          'Bảo trì chưa xong',
        ]) {
          expect(await main.getByText(label, { exact: true }).count()).toBe(0);
          expect(await main.getByRole('button', { name: new RegExp('^' + label + ' [0-9]') }).count()).toBe(0);
        }
        for (const path of [
          '/hotel/bookings?attention=reserved&accommodationId=hotel',
          '/hotel/finance/debts?attention=unsettled&accommodationId=hotel',
          '/hotel/inventory?attention=low-stock&accommodationId=hotel&date=' + hotelDay(),
          '/hotel/tasks?accommodationId=hotel&category=house-keeping&status=open',
          '/hotel/tasks?accommodationId=hotel&category=maintenance&status=open',
        ]) {
          await page.goto(host.origin + path);
          await main.getByText('Tình trạng phòng', { exact: true }).waitFor();
        }
        expect(fixture.requests.filter((r) => /\/(items|debts|tape-chart|tasks)$/.test(r.path))).toEqual([]);
        expect(fixture.unexpected).toEqual([]);
        expect(fixture.errors).toEqual([]);
      } finally {
        await page.close();
      }
    },
    60000,
  );

  it('preserves overdue and due-out destinations and selected stay filters', async () => {
    const { page, fixture } = await fixturePage(browser, host.origin);
    try {
      for (const [label, status] of [
        ['Quá giờ trả phòng', 'overdue'],
        ['Trả phòng hôm nay', 'due-out'],
      ]) {
        await page.goto(host.origin + '/hotel/dashboard');
        await page
          .getByRole('main')
          .getByRole('button', { name: new RegExp('^' + label + ' 1$') })
          .click();
        await expect
          .poll(() => new URL(page.url()).pathname + new URL(page.url()).search)
          .toBe('/hotel/reservations?status=' + status);
        const main = page.getByRole('main');
        await page.getByRole('heading', { name: 'Lưu trú', exact: true }).waitFor();
        await main.getByRole('button', { name: 'Lọc', exact: true }).click();
        const criteria = page.getByRole('dialog', { name: 'Lọc', exact: true });
        await expect
          .poll(() => criteria.getByRole('combobox', { name: 'Lọc trạng thái phòng', exact: true }).inputValue())
          .toBe(status);
      }
      expect(fixture.unexpected).toEqual([]);
      expect(fixture.errors).toEqual([]);
    } finally {
      await page.close();
    }
  }, 60000);

  it('opens historical Dashboard stock reports and gives useful empty preset lists', async () => {
    const { page, fixture, yesterday } = await fixturePage(browser, host.origin, 'manager', { empty: true });
    await page.setViewportSize({ width: 390, height: 844 });
    try {
      await page.goto(host.origin + '/hotel/dashboard');
      const main = page.getByRole('main');
      await main.getByRole('heading', { name: 'Cần chú ý', exact: true }).waitFor();
      await main.getByRole('button', { name: /^Ngày kinh doanh/ }).click();
      const previousDay = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full', timeZone: 'UTC' }).format(
        new Date(yesterday + 'T00:00:00Z'),
      );
      if (yesterday.slice(0, 7) !== hotelDay().slice(0, 7))
        await page.getByRole('button', { name: 'Xem tháng trước', exact: true }).click();
      await page.getByRole('button', { name: previousDay, exact: true }).click();
      await expect
        .poll(() => fixture.requests.filter((r) => r.path.endsWith('/dashboard')).at(-1)?.query.date)
        .toBe(yesterday);
      await main.getByRole('button', { name: /^Hàng sắp hết/ }).click();
      await expect.poll(() => main.getByRole('checkbox', { name: 'Chỉ hàng sắp hết' }).isChecked()).toBe(true);
      expect(await main.getByRole('button', { name: 'Xuất Excel', exact: true }).count()).toBe(0);
      await expect
        .poll(
          () =>
            fixture.requests.some(
              (r) =>
                r.path.endsWith('/reports/inventory') &&
                r.query.lowStock === 'true' &&
                r.query.from === yesterday &&
                r.query.to === yesterday,
            ),
          { timeout: 10000 },
        )
        .toBe(true);
      for (const [path, text] of [
        ['/hotel/bookings?attention=reserved&accommodationId=hotel', 'Không có phòng phù hợp.'],
        ['/hotel/bookings?attention=arriving&accommodationId=hotel', 'Không có phòng phù hợp.'],
        ['/hotel/finance/debts?attention=unsettled&accommodationId=hotel', 'Không có công nợ chưa tất toán.'],
      ]) {
        await page.goto(host.origin + path);
        await main.getByText(text, { exact: true }).waitFor();
      }
      const today = hotelDay();
      await page.goto(`${host.origin}/hotel/inventory?attention=low-stock&accommodationId=hotel&date=${today}`);
      await main.getByText('Không có kết quả phù hợp', { exact: true }).waitFor();
      expect(fixture.unexpected).toEqual([]);
      expect(fixture.errors).toEqual([]);
    } finally {
      await page.close();
    }
  }, 60000);

  it('does not use access to another finance or inventory tab to authorize preset detail', async () => {
    for (const [path, permission, deniedSuffix, message] of [
      [
        '/hotel/finance/debts?attention=unsettled&accommodationId=hotel',
        'finance.cash_entry.read',
        '/debts',
        'Bạn không có quyền xem công nợ.',
      ],
      [
        '/hotel/inventory?attention=low-stock&accommodationId=hotel&date=' + hotelDay(),
        'inventory.supplier.read',
        '/items',
        'Bạn không có quyền xem hàng hóa.',
      ],
      [
        '/hotel/reports?attention=low-stock&accommodationId=hotel&date=' + hotelDay(),
        'reporting.night_audit.read',
        '/reports/inventory',
        'Bạn không có quyền xem báo cáo.',
      ],
    ]) {
      const { page, fixture } = await fixturePage(browser, host.origin, 'custom', {
        permissions: ['property.accommodation.read', 'reporting.dashboard.read', permission],
      });
      try {
        await page.goto(host.origin + path);
        await page.getByRole('main').getByText(message, { exact: true }).waitFor();
        expect(fixture.requests.some((r) => r.path.endsWith(deniedSuffix))).toBe(false);
        expect(fixture.unexpected).toEqual([]);
        expect(fixture.errors).toEqual([]);
      } finally {
        await page.close();
      }
    }
  }, 60000);

  it.each([
    '/hotel/bookings?attention=reserved&accommodationId=hotel',
    '/hotel/tasks?accommodationId=hotel&category=house-keeping&status=open',
    '/hotel/reports?attention=low-stock&accommodationId=hotel&date=' + hotelDay(),
  ])(
    'clears the hotel-scoped preset when an Owner changes hotel from %s',
    async (path) => {
      const { page, fixture } = await fixturePage(browser, host.origin, 'owner');
      try {
        await page.goto(host.origin + path);
        const main = page.getByRole('main');
        if (path.includes('/bookings')) await main.getByRole('button', { name: 'Lọc', exact: true }).waitFor();
        else if (path.includes('/tasks'))
          await main.getByRole('combobox', { name: 'Loại công việc', exact: true }).waitFor();
        else await main.getByRole('checkbox', { name: 'Chỉ hàng sắp hết', exact: true }).waitFor();
        await page.getByRole('button', { name: /Khách sạn: Fixture Hotel. Chọn khách sạn khác/ }).click();
        await page.getByRole('menuitem', { name: 'Second hotel', exact: true }).click();
        await expect.poll(() => page.url()).toBe(host.origin + path.split('?')[0]);
        expect(fixture.unexpected).toEqual([]);
        expect(fixture.errors).toEqual([]);
      } finally {
        await page.close();
      }
    },
    60000,
  );
  it.each([{}, { partialTasks: true }, { external: true }])(
    'opens read-only category tasks with backend paging and scope %j',
    async (options) => {
      const { page, fixture } = await fixturePage(browser, host.origin, 'manager', options);
      const main = page.getByRole('main');
      try {
        await page.goto(host.origin + '/hotel/dashboard');
        await main.getByRole('button', { name: /^Buồng phòng 1$/ }).click();
        await main.getByRole('button', { name: 'House job 0', exact: true }).waitFor();
        expect(
          fixture.requests.some(
            (r) => r.path.endsWith('/tasks') && r.query.category === 'house-keeping' && r.query.status === 'open',
          ),
        ).toBe(true);
        expect(await main.getByText('Maintenance job', { exact: true }).count()).toBe(0);
        expect(await main.getByRole('button', { name: 'Trang sau', exact: true }).isDisabled()).toBe(
          Boolean(options.partialTasks),
        );
        if (!options.partialTasks) {
          await main.getByRole('button', { name: 'Trang sau', exact: true }).click();
          await main.getByRole('button', { name: 'House job 20', exact: true }).waitFor();
          await page.reload();
          await main.getByRole('button', { name: 'House job 20', exact: true }).waitFor();
          await page.goBack();
          await main.getByRole('button', { name: 'House job 0', exact: true }).waitFor();
          await page.goForward();
          await main.getByRole('button', { name: 'House job 20', exact: true }).waitFor();
        }
        const task = options.partialTasks ? 'House job 0' : 'House job 20';
        await main.getByRole('button', { name: task, exact: true }).click();
        const detail = page.getByRole('dialog', { name: 'Chi tiết công việc', exact: true });
        await detail.getByText(task, { exact: true }).waitFor();
        await detail.getByRole('heading', { name: task, exact: true }).waitFor();
        if (!options.partialTasks && !options.external) {
          const report = process.env.FE_BROWSER_REPORT_DIR;
          if (report) {
            await mkdir(report, { recursive: true });
            await page.screenshot({ path: join(report, 'tasks-detail-desktop.png'), fullPage: true });
          }
          await page.setViewportSize({ width: 390, height: 844 });
          await expect
            .poll(async () => {
              const bounds = await detail.boundingBox();
              return bounds !== null && bounds.x >= 0 && bounds.x + bounds.width <= 391;
            })
            .toBe(true);
          await expect.poll(() => detail.getByRole('button', { name: 'Đóng', exact: true }).isVisible()).toBe(true);
          if (report) await page.screenshot({ path: join(report, 'tasks-detail-mobile.png'), fullPage: true });
          await page.setViewportSize({ width: 1366, height: 900 });
        }
        for (const action of ['Nhận công việc', 'Hoàn thành', 'Giao việc', 'Sửa'])
          expect(await detail.getByRole('button', { name: action, exact: true }).count()).toBe(0);
        fixture.denyTasks = true;
        await detail.getByRole('button', { name: 'Làm mới', exact: true }).click();
        await detail.getByRole('button', { name: 'Thử lại', exact: true }).waitFor();
        expect(await detail.getByText(task, { exact: true }).count()).toBe(0);
        await detail.getByRole('button', { name: 'Đóng', exact: true }).click();
        await main.getByRole('button', { name: 'Làm mới', exact: true }).click();
        await main.getByRole('button', { name: 'Thử lại', exact: true }).waitFor();
        expect(await main.getByRole('button', { name: task, exact: true }).count()).toBe(0);
        await page.goto(host.origin + '/hotel/tasks?accommodationId=hotel&category=maintenance&status=open');
        await main.getByRole('button', { name: 'Thử lại', exact: true }).waitFor();
        fixture.denyTasks = false;
        await main.getByRole('button', { name: 'Thử lại', exact: true }).click();
        if (options.partialTasks)
          await main
            .getByRole('table', { name: 'Công việc', exact: true })
            .getByText('Không tìm thấy công việc phù hợp với bộ lọc.', { exact: true })
            .waitFor();
        else await main.getByRole('button', { name: 'Maintenance job', exact: true }).waitFor();
        expect(fixture.requests.filter((r) => r.path.includes('/tasks') && r.method !== 'GET')).toEqual([]);
        expect(fixture.unexpected).toEqual([]);
        expect(fixture.errors).toEqual([]);
      } finally {
        await page.close();
      }
    },
    60000,
  );

  it('keeps task paging, overdue scope and detail evidence coherent', async () => {
    const { page, fixture } = await fixturePage(browser, host.origin);
    const main = page.getByRole('main');
    const table = main.getByRole('table', { name: 'Công việc', exact: true });
    const listsAfter = (mark) => fixture.requests.slice(mark).filter((r) => r.path.endsWith('/tasks'));
    try {
      // A later page emptied elsewhere says so and still offers the way back.
      await page.goto(host.origin + '/hotel/tasks?accommodationId=hotel&category=house-keeping&status=open&page=2');
      await table.getByText('Trang này không còn công việc.', { exact: true }).waitFor();
      await main.getByRole('button', { name: 'Trang trước', exact: true }).click();
      await expect.poll(() => new URL(page.url()).searchParams.get('page')).toBe('1');
      await main.getByRole('button', { name: 'House job 20', exact: true }).waitFor();

      // Overdue is a state of open work: it leaves with the open scope and is never sent for closed work.
      let mark = fixture.requests.length;
      await page.goto(host.origin + '/hotel/tasks?accommodationId=hotel&status=open&overdue=true');
      await expect.poll(() => listsAfter(mark).at(-1)?.query.overdue).toBe('true');
      const progress = main.getByRole('combobox', { name: 'Tiến độ', exact: true });
      expect(await progress.count()).toBe(1);
      mark = fixture.requests.length;
      await main.getByRole('tab', { name: 'Đã kết thúc', exact: true }).click();
      await expect.poll(() => new URL(page.url()).searchParams.get('status')).toBe('history');
      expect(new URL(page.url()).searchParams.has('overdue')).toBe(false);
      await expect.poll(() => listsAfter(mark).length).toBeGreaterThan(0);
      expect(listsAfter(mark).every((r) => r.query.overdue === undefined)).toBe(true);
      await expect.poll(() => progress.count()).toBe(0);

      mark = fixture.requests.length;
      await page.goto(host.origin + '/hotel/tasks?accommodationId=hotel&status=history&overdue=true');
      await expect.poll(() => listsAfter(mark).length).toBeGreaterThan(0);
      expect(listsAfter(mark).every((r) => r.query.overdue === undefined)).toBe(true);
      await table.getByRole('button', { name: 'House job 0', exact: true }).waitFor();
      expect(await progress.count()).toBe(0);

      await page.goto(host.origin + '/hotel/tasks?accommodationId=hotel&status=all&overdue=true');
      await expect.poll(() => progress.count()).toBe(1);
      await chooseSelect(page, main, 'Trạng thái cụ thể', 'Đã hoàn thành');
      await expect.poll(() => new URL(page.url()).searchParams.get('status')).toBe('completed');
      expect(new URL(page.url()).searchParams.has('overdue')).toBe(false);

      // The detail refresh also brings the history and the evidence recorded since it opened.
      await page.goto(
        host.origin + '/hotel/tasks?accommodationId=hotel&category=house-keeping&status=open&taskId=house-0',
      );
      const detail = page.getByRole('dialog', { name: 'Chi tiết công việc', exact: true });
      await detail.getByText('Chưa có hoạt động nào.', { exact: true }).waitFor();
      await detail.getByText('Không có tệp đính kèm.', { exact: true }).waitFor();
      fixture.taskActivities.push({
        id: 'activity-claim',
        actorStaffId: 'staff-a',
        actorReservationId: null,
        action: 'claim',
        routingReason: null,
        details: {},
        occurredAt: fixture.now,
      });
      fixture.taskAttachments.push({
        id: 'proof',
        purpose: 'evidence',
        filename: 'proof.jpg',
        mediaType: 'image/jpeg',
        sizeBytes: 2048,
        uploadedAt: fixture.now,
      });
      await detail.getByRole('button', { name: 'Làm mới', exact: true }).click();
      await detail.getByText('proof.jpg', { exact: true }).waitFor();
      await expect.poll(() => detail.getByText('Chưa có hoạt động nào.', { exact: true }).count()).toBe(0);
      expect(fixture.requests.filter((r) => r.path.includes('/tasks') && r.method !== 'GET')).toEqual([]);
      expect(fixture.unexpected).toEqual([]);
      expect(fixture.errors).toEqual([]);
    } finally {
      await page.close();
    }
  }, 60000);

  it('uses historical report filtering for list and export while preserving normal reports', async () => {
    const { page, fixture, yesterday } = await fixturePage(browser, host.origin, 'owner', {
      permissions: [...rights, 'reporting.report.export'],
    });
    const main = page.getByRole('main');
    try {
      await page.goto(host.origin + `/hotel/reports?attention=low-stock&accommodationId=hotel&date=${yesterday}`);
      await main.getByText('Historical low goods', { exact: true }).waitFor();
      expect(await main.getByText('Historical above goods', { exact: true }).count()).toBe(0);
      await main.getByRole('button', { name: 'Xuất Excel', exact: true }).click();
      await expect
        .poll(() =>
          fixture.requests.some(
            (r) =>
              r.path.endsWith('/reports/inventory/export') &&
              r.query.lowStock === 'true' &&
              r.query.from === yesterday &&
              r.query.to === yesterday,
          ),
        )
        .toBe(true);
      await page.reload();
      await main.getByText('Historical low goods', { exact: true }).waitFor();
      await toggleLowStock(page, main);
      // Local filters can paint before router.push commits its history entry.
      await expect.poll(() => new URL(page.url()).searchParams.has('attention')).toBe(false);
      await main.getByText('Historical inactive goods', { exact: true }).waitFor();
      // The checkbox updates the list before the router has committed its history entry.
      await expect.poll(() => new URL(page.url()).searchParams.has('attention')).toBe(false);
      await page.goBack();
      await expect.poll(() => new URL(page.url()).searchParams.get('attention')).toBe('low-stock');
      await main.getByText('Historical low goods', { exact: true }).waitFor();
      await expect.poll(() => main.getByText('Historical inactive goods', { exact: true }).count()).toBe(0);
      expect(fixture.unexpected).toEqual([]);
      expect(fixture.errors).toEqual([]);
    } finally {
      await page.close();
    }
  }, 60000);
});
