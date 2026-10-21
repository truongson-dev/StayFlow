import { cleanupAll } from './cleanup.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

const ZONE = 'Asia/Ho_Chi_Minh';
const instant = Date.parse('2026-11-02T03:00:00Z');
const now = new Date(instant).toISOString();
const later = new Date(instant + 172_800_000).toISOString();
const session = {
  status: 'AUTHENTICATED',
  accessToken: 'fixture-access',
  refreshToken: 'fixture-refresh',
  tokenType: 'Bearer',
  serverTime: now,
  expiresAt: later,
};
const permissions = ['property.accommodation.read', 'reporting.dashboard.read', 'reporting.report.read'];
const share = (key, percent, count = percent, label = null) => ({ key, count, percent, label });
/**
 * The period as the backend answers it for the range asked: the same instants back, the last included minute at `to`,
 * and the span of the same length that ends the minute before `from`. The page words what it is told here.
 */
const minute = 60_000;
const period = ({ from, to }) => {
  const start = Date.parse(from);
  const length = Date.parse(to) + minute - start;
  return {
    from,
    to,
    previousFrom: new Date(start - length).toISOString(),
    previousTo: new Date(start - minute).toISOString(),
  };
};

/** A manager's three analytics answers for a hotel with a quarter of realistic activity. */
const guests = (query) => ({
  period: period(query),
  bookings: 214,
  enough: true,
  notices: [
    { code: 'GUEST_LONGER_STAY', tone: 'INFO', params: { nationality: 'US', nights: 3.2, ratio: 2 } },
    { code: 'GUEST_SMALL_PARTIES', tone: 'INFO', params: { percent: 71 } },
    {
      code: 'GUEST_FOREIGN_SHIFT',
      tone: 'CAUTION',
      params: { percent: 31, previousPercent: 22, direction: 'UP' },
    },
  ],
  nationalities: [
    share('VN', 69, 148),
    share('US', 9, 19),
    share('FR', 7, 15),
    share('GB', 5, 11),
    share('IN', 4, 8),
    share('OTHER', 6, 13),
  ],
  ageBands: [
    share('UNDER_18', 3, 6),
    share('A18_29', 31, 66),
    share('A30_44', 42, 90),
    share('A45_59', 18, 39),
    share('A60_PLUS', 6, 13),
  ],
  genders: [share('male', 54, 116), share('female', 46, 98)],
  sources: [
    share('DIRECT', 28, 60),
    share('ZALO', 19, 41),
    share('BOOKING_COM', 18, 39),
    share('WEBSITE', 18, 38),
    share('AGODA', 17, 36),
  ],
});
const cash = (query) => ({
  period: period(query),
  enough: true,
  notices: [
    { code: 'CASH_OUT_UP', tone: 'ALERT', params: { percent: 12, cause: 'SUPPLIER' } },
    { code: 'CASH_RECEIVABLE_OPEN', tone: 'CAUTION', params: { amount: 18_400_000 } },
    { code: 'CASH_PAYABLE_DUE_SOON', tone: 'INFO', params: { amount: 6_200_000 } },
  ],
  income: 412_300_000,
  expense: 268_900_000,
  unit: 'WEEK',
  buckets: Array.from({ length: 13 }, (_, index) => {
    const from = new Date(Date.parse('2026-08-03T17:00:00Z') + index * 7 * 86_400_000);
    const until = new Date(from.getTime() + 7 * 86_400_000);
    return {
      from: from.toISOString(),
      until: until.toISOString(),
      income: 24_000_000 + ((index * 7_300_000) % 19_000_000),
      expense: 13_000_000 + ((index * 5_100_000) % 14_000_000),
    };
  }),
  expenses: [
    share('SUPPLIER', 46, 123_700_000),
    share('SALARY', 33, 88_700_000),
    share('UTILITY', 14, 37_600_000),
    share('OTHER', 7, 18_900_000),
  ],
  methods: [
    share('BANK_TRANSFER', 52, 214_400_000),
    share('CASH', 31, 127_800_000),
    share('CARD', 12, 49_500_000),
    share('EWALLET', 5, 20_600_000),
  ],
});
const demand = (query) => ({
  period: period(query),
  bookings: 214,
  enough: true,
  notices: [
    { code: 'DEMAND_WEEKEND_BUSIER', tone: 'INFO', params: { percent: 34 } },
    { code: 'DEMAND_LEAD_TIME', tone: 'INFO', params: { days: 6 } },
    { code: 'DEMAND_CANCELLED', tone: 'CAUTION', params: { percent: 9 } },
  ],
  heatmap: [
    { month: '2026-08', cells: [48, 52, 55, 61, 78, 86, 64] },
    { month: '2026-09', cells: [51, 49, 57, 63, 81, 90, 66] },
    { month: '2026-10', cells: [44, 47, 53, 60, 76, 88, 62] },
    { month: '2026-11', cells: [40, null, null, null, null, null, null] },
  ],
  leadTimes: [
    share('SAME_DAY', 14),
    share('DAYS_1_3', 31),
    share('DAYS_4_7', 24),
    share('DAYS_8_30', 22),
    share('OVER_30', 9),
  ],
  roomTypes: [
    share('t1', 38, 81, 'Deluxe đôi'),
    share('t2', 27, 58, 'Standard'),
    share('t3', 21, 45, 'Family'),
    share('OTHER', 14, 30),
  ],
});

/**
 * Opens the Console on `path` as a manager of one hotel. `grant` is the effective permission set the backend
 * reports (a plan without the Operations insights cluster leaves the analytics grant out); `answers` replaces the
 * analytics responses; `requests` collects the analytics calls.
 */
async function openPage(
  browser,
  origin,
  { path, width = 1440, grant = true, pms = 'StayFlow', answers = {}, requests = [] },
) {
  const page = await browser.newPage({
    viewport: { width, height: width > 600 ? 1500 : 2800 },
    locale: 'vi-VN',
    timezoneId: 'UTC',
  });
  // The hotel clock starts at the fixture's day and keeps running, so the charts' count-up and draw-in play out.
  await page.clock.install({ time: new Date(instant) });
  await page.clock.resume();
  const errors = [];
  const unanswered = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const identity = {
    type: 'STAFF',
    id: 'staff',
    accommodationId: 'hotel',
    email: 'fixture@example.test',
    name: 'Manager',
    accommodationName: null,
    roomCode: null,
    roleCodes: ['manager'],
    permissionCodes: grant ? [...permissions, 'reporting.analytics.read'] : permissions,
  };
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const apiPath = url.pathname;
    const json = (data, status = 200) => route.fulfill({ status, json: data });
    if (apiPath.endsWith('/refresh')) return json({ status: 'AUTHENTICATED', ...session });
    if (apiPath.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
    if (apiPath === '/api/authentication/me') return json(identity);
    if (apiPath === '/api/staff/accommodations/hotel/work-shifts/current')
      return json(staffDutyFixture(identity, now, later));
    if (apiPath === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
    if (apiPath === '/api/property/accommodations/hotel')
      return json({
        id: 'hotel',
        ownerId: 'owner',
        name: 'Sông Hàn Boutique',
        code: 'SONGHAN',
        type: 'hotel',
        address: '12 Trần Phú, Đà Nẵng',
        hotline: '0236 3888 999',
        email: 'hotel@example.test',
        status: 'active',
        deletedAt: null,
        timeZone: ZONE,
        pmsProfileId: pms,
        createdAt: now,
        updatedAt: now,
      });
    if (apiPath.endsWith('/unread-count')) return json({ count: 0 });
    if (apiPath.endsWith('/stream')) return route.fulfill({ status: 204 });
    if (apiPath === '/api/notification/accommodations/hotel/notifications')
      return json({ items: [], page: 0, size: 20, hasNext: false });
    if (apiPath === '/api/reporting/accommodations/hotel/dashboard')
      return json({
        date: '2026-11-02',
        kpi: {
          from: '2026-10-27',
          to: '2026-11-02',
          sold: 0,
          available: 0,
          revenue: 0,
          occupancy: 0,
          adr: 0,
          revpar: 0,
          dayUse: 0,
          dayUseRevenue: 0,
          days: [],
        },
        rooms: { total: 0, byStatus: {}, byBusinessState: {} },
        exceptions: [],
        attention: { items: [] },
        revenue: [],
        sources: [],
      });
    const kind = apiPath.match(/^\/api\/reporting\/accommodations\/hotel\/analytics\/(guests|cash|demand)$/)?.[1];
    if (kind) {
      const query = { from: url.searchParams.get('from'), to: url.searchParams.get('to') };
      requests.push({ kind, ...query });
      const answer = answers[kind];
      if (typeof answer === 'function') return answer(json, query);
      return json(answer ?? { guests, cash, demand }[kind](query));
    }
    unanswered.push(apiPath);
    return json({ code: 'FIXTURE_NOT_FOUND', message: apiPath }, 404);
  });
  await rememberConsoleSession(page, origin, session);
  await page.goto(`${origin}${path}`);
  return { page, errors, unanswered };
}

/*
 * Console "Phân tích": the three tabs read the backend's own figures and sentences, the range choice asks for that
 * range and says what it is compared with, a hotel on another PMS has no cash tab, a plan without the cluster has
 * no entry (and a plan lost mid-session shows the plan message), and a range with too few records keeps its figures and says no verdicts are drawn, and a range the
 * backend refuses is explained without a retry. 1440 and 390 px screenshots go to test-results/analytics-browser.
 */
it.runIf(process.env.FE_ANALYTICS_BROWSER_TEST === '1')(
  'Console analytics shows guests, cash flow and demand, the range, the plan lock and the thin-data state',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const directory = resolve('test-results/analytics-browser');
      await mkdir(directory, { recursive: true });

      // Native hotel, manager with the grant: the entry sits right under "Báo cáo" and the three tabs read.
      const requests = [];
      const full = await openPage(browser, origin, { path: '/hotel/analytics', requests });
      const { page } = full;
      const main = page.getByRole('main');
      await main.getByText('Khách đến từ đâu', { exact: true }).first().waitFor();
      const labels = (await page.getByRole('button').allInnerTexts()).map((text) => text.trim());
      expect(labels.indexOf('Phân tích')).toBe(labels.indexOf('Báo cáo') + 1);
      expect(labels.indexOf('Báo cáo')).toBeGreaterThan(-1);
      await main.getByText('Khách Hoa Kỳ ở trung bình 3,2 đêm, gấp 2 lần khách Việt Nam', { exact: true }).waitFor();
      await main.getByText('71% lượt lưu trú chỉ có một hoặc hai khách', { exact: true }).waitFor();
      await main.getByText('Khách nước ngoài tăng từ 22% lên 31% so với 07/05 – 04/08', { exact: true }).waitFor();
      await main.getByText('So với 07/05 – 04/08', { exact: true }).waitFor();
      // The opening range: the hotel's last ninety days, ending today's last minute, as UTC instants.
      await main.getByRole('button', { name: /Khoảng thời gian: 05\/08\/2026 00:00 → 02\/11\/2026 23:59/ }).waitFor();
      expect(requests).toContainEqual({
        kind: 'guests',
        from: '2026-08-04T17:00:00.000Z',
        to: '2026-11-02T16:59:00.000Z',
      });
      // The bars read the backend's percent, labelled by country in the page language.
      await main.getByRole('list', { name: 'Khách đến từ đâu' }).getByText('69%', { exact: true }).waitFor();
      await main.getByRole('list', { name: 'Khách đến từ đâu' }).getByText('Việt Nam', { exact: true }).waitFor();
      await main.getByText('Nữ', { exact: true }).waitFor();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: resolve(directory, 'guests-1440.png'), fullPage: true });

      // Range: the popover opens with the quick choices, the calendar, both times and Hủy / Áp dụng; a chip fills the
      // draft, Áp dụng asks the backend for that range and says what it is compared with. Hủy changes nothing.
      const trigger = main.getByRole('button', { name: /Khoảng thời gian:/ });
      await trigger.click();
      const popover = page.getByRole('dialog', { name: 'Khoảng thời gian' });
      await popover.getByRole('button', { name: 'Tháng trước', exact: true }).waitFor();
      await popover.getByRole('button', { name: 'Xem tháng trước', exact: true }).waitFor();
      await popover.getByRole('button', { name: 'Xem tháng sau', exact: true }).waitFor();
      await popover.getByLabel('Từ giờ').waitFor();
      await popover.getByLabel('Đến giờ').waitFor();
      await page.waitForTimeout(600);
      await page.screenshot({ path: resolve(directory, 'picker-open-1440.png') });
      await popover.getByRole('button', { name: '30 ngày', exact: true }).click();
      await popover.getByRole('button', { name: 'Hủy', exact: true }).click();
      await main.getByRole('button', { name: /05\/08\/2026 00:00 → 02\/11\/2026 23:59/ }).waitFor();
      await trigger.click();
      await popover.getByRole('button', { name: '30 ngày', exact: true }).click();
      await popover.getByRole('button', { name: 'Áp dụng', exact: true }).click();
      await main.getByRole('button', { name: /04\/10\/2026 00:00 → 02\/11\/2026 23:59/ }).waitFor();
      await main.getByText('So với 04/09 – 03/10', { exact: true }).waitFor();
      await expect
        .poll(() =>
          requests.some(
            (request) =>
              request.kind === 'guests' &&
              request.from === '2026-10-03T17:00:00.000Z' &&
              request.to === '2026-11-02T16:59:00.000Z',
          ),
        )
        .toBe(true);

      // Cash flow.
      await main.getByRole('tab', { name: 'Dòng tiền', exact: true }).click();
      await main.getByText('Tiền ra tăng 12%, chủ yếu do nhập hàng', { exact: true }).waitFor();
      await main.getByText('412.300.000 ₫', { exact: true }).waitFor();
      await main.getByText('268.900.000 ₫', { exact: true }).waitFor();
      await main.getByText('143.400.000 ₫', { exact: true }).waitFor();
      await main.getByText('Còn 18.400.000 ₫ chưa thu về', { exact: true }).waitFor();
      await main
        .getByText('Đến hết 7 ngày tới phải trả 6.200.000 ₫, kể cả khoản đã quá hạn', { exact: true })
        .waitFor();
      await main.getByRole('figure', { name: 'Tiền vào Tiền ra' }).waitFor();
      await main.getByRole('table', { name: 'Tiền vào và tiền ra theo tuần' }).waitFor({ state: 'attached' });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: resolve(directory, 'cash-1440.png'), fullPage: true });

      // Demand.
      await main.getByRole('tab', { name: 'Nhu cầu', exact: true }).click();
      await main.getByText('Thứ Sáu và Thứ Bảy kín hơn ngày thường 34%', { exact: true }).waitFor();
      await main.getByText('Khách đặt trước trung bình 6 ngày', { exact: true }).waitFor();
      await main.getByText('9% đặt phòng bị hủy hoặc không đến', { exact: true }).waitFor();
      const heatmap = main.getByRole('table', { name: 'Phòng kín theo thứ trong tuần' });
      await heatmap.waitFor();
      await heatmap.getByRole('rowheader', { name: 'Tháng 10/2026' }).waitFor();
      await heatmap.getByText('90%', { exact: true }).waitFor();
      await main.getByRole('list', { name: 'Hạng phòng bán chạy' }).getByText('Deluxe đôi', { exact: true }).waitFor();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: resolve(directory, 'demand-1440.png'), fullPage: true });
      expect(full.errors).toEqual([]);
      expect(full.unanswered).toEqual([]);
      await page.close();

      // 390 px: no horizontal page scroll on any tab, the wide weekly chart scrolls inside its own region.
      const phone = await openPage(browser, origin, { path: '/hotel/analytics', width: 390 });
      for (const [tab, wait] of [
        ['Khách', 'Độ tuổi'],
        ['Dòng tiền', 'Khách trả bằng gì'],
        ['Nhu cầu', 'Khách đặt trước bao lâu'],
      ]) {
        await phone.page.getByRole('main').getByRole('tab', { name: tab, exact: true }).click();
        await phone.page.getByRole('main').getByText(wait, { exact: true }).first().waitFor();
        await phone.page.waitForTimeout(1500);
        expect(
          await phone.page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        ).toBe(true);
        await phone.page.screenshot({
          path: resolve(directory, `${tab === 'Khách' ? 'guests' : tab === 'Dòng tiền' ? 'cash' : 'demand'}-390.png`),
          fullPage: true,
        });
      }
      expect(phone.errors).toEqual([]);
      await phone.page.close();

      // A hotel on another PMS: guests and demand stay, the cash tab is not offered and never asked for.
      const externalRequests = [];
      const external = await openPage(browser, origin, {
        path: '/hotel/analytics',
        pms: 'EXTERNAL',
        requests: externalRequests,
      });
      await external.page.getByRole('main').getByText('Khách đến từ đâu', { exact: true }).first().waitFor();
      expect(await external.page.getByRole('main').getByRole('tab').allInnerTexts()).toEqual(['Khách', 'Nhu cầu']);
      await external.page.getByRole('main').getByRole('tab', { name: 'Nhu cầu', exact: true }).click();
      await external.page.getByRole('main').getByText('Hạng phòng bán chạy', { exact: true }).first().waitFor();
      expect(externalRequests.some((request) => request.kind === 'cash')).toBe(false);
      expect(external.errors).toEqual([]);
      await external.page.close();

      // Too few records: the figures stay and a notice says no verdicts are drawn from them; nothing is hidden.
      const few = await openPage(browser, origin, {
        path: '/hotel/analytics',
        answers: { guests: (json, query) => json({ ...guests(query), bookings: 7, enough: false, notices: [] }) },
      });
      await few.page.getByRole('main').getByRole('heading', { name: 'Chưa đủ dữ liệu' }).waitFor();
      await few.page
        .getByRole('main')
        .getByText('Chưa đủ lượt khách đến trong khoảng này để nhận xét. Hiện mới có 7 lượt.', { exact: true })
        .waitFor();
      await few.page.getByRole('main').getByText('Khách đến từ đâu', { exact: true }).first().waitFor();
      expect(await few.page.getByRole('main').getByText('Điều đáng chú ý').count()).toBe(0);
      await few.page.waitForTimeout(800);
      await few.page.screenshot({ path: resolve(directory, 'thin-data-1440.png') });
      await few.page.close();

      // A short range on the cash tab: bars by the hour, and the same thin-data notice over the figures.
      const hours = await openPage(browser, origin, {
        path: '/hotel/analytics',
        answers: {
          cash: (json, query) =>
            json({
              ...cash(query),
              enough: false,
              notices: [],
              unit: 'HOUR',
              buckets: Array.from({ length: 12 }, (_, index) => {
                const from = new Date(Date.parse('2026-11-02T00:00:00Z') + index * 3_600_000);
                return {
                  from: from.toISOString(),
                  until: new Date(from.getTime() + 3_600_000).toISOString(),
                  income: index % 3 === 0 ? 0 : 2_400_000 + index * 310_000,
                  expense: index % 4 === 0 ? 900_000 : 0,
                };
              }),
            }),
        },
      });
      await hours.page.getByRole('main').getByRole('tab', { name: 'Dòng tiền', exact: true }).click();
      await hours.page
        .getByRole('main')
        .getByText('Khoảng thời gian ngắn, chưa đủ dữ liệu để nhận xét tăng giảm.', { exact: true })
        .waitFor();
      await hours.page.getByRole('main').getByText('Mỗi cột là một giờ', { exact: true }).waitFor();
      await hours.page
        .getByRole('main')
        .getByRole('table', { name: 'Tiền vào và tiền ra theo giờ' })
        .waitFor({ state: 'attached' });
      await hours.page.waitForTimeout(1500);
      await hours.page.screenshot({ path: resolve(directory, 'cash-hours-1440.png') });
      await hours.page.close();

      // Demand is counted per date: its times are shown but cannot be edited, and the page says so.
      const perDate = await openPage(browser, origin, { path: '/hotel/analytics' });
      await perDate.page.getByRole('main').getByRole('tab', { name: 'Nhu cầu', exact: true }).click();
      await perDate.page.getByRole('main').getByText('Nhu cầu tính theo đêm: 05/08 – 02/11', { exact: true }).waitFor();
      await perDate.page
        .getByRole('main')
        .getByRole('button', { name: /05\/08\/2026 → 02\/11\/2026/ })
        .click();
      await perDate.page.getByRole('dialog', { name: 'Khoảng thời gian' }).getByLabel('Từ giờ').waitFor();
      expect(await perDate.page.getByRole('dialog').getByLabel('Từ giờ').isDisabled()).toBe(true);
      await perDate.page.waitForTimeout(600);
      await perDate.page.screenshot({ path: resolve(directory, 'demand-per-date-1440.png') });
      await perDate.page.close();

      // A range the backend refuses is explained in the page in its own words, with no retry that would fail again.
      const refused = await openPage(browser, origin, {
        path: '/hotel/analytics',
        answers: {
          guests: (json) =>
            json(
              {
                code: 'REPORTING_ANALYTICS_RANGE_TOO_LONG',
                message: 'Range is too long',
                params: { field: 'to', maxDays: 366 },
              },
              400,
            ),
        },
      });
      await refused.page
        .getByRole('main')
        .getByText('Chọn tối đa 1 năm mỗi lần xem.', { exact: true })
        .first()
        .waitFor();
      // The trigger takes the error border, Áp dụng stays open to a new range, and nothing is compared without data.
      const refusedTrigger = refused.page.getByRole('main').getByRole('button', { name: /Khoảng thời gian:/ });
      expect(await refusedTrigger.getAttribute('aria-invalid')).toBe('true');
      expect(
        await refused.page
          .getByRole('main')
          .getByText(/^So với /)
          .count(),
      ).toBe(0);
      expect(await refused.page.getByRole('button', { name: 'Thử lại' }).count()).toBe(0);
      await refused.page.waitForTimeout(600);
      await refused.page.screenshot({ path: resolve(directory, 'range-refused-1440.png') });
      await refused.page.close();

      // A plan without the Operations insights cluster: no menu entry, and the address falls back to the first page.
      const locked = await openPage(browser, origin, { path: '/hotel/analytics', grant: false });
      await locked.page.getByRole('main').getByText('Chỉ số 7 ngày đến', { exact: false }).first().waitFor();
      expect(await locked.page.getByRole('button', { name: 'Phân tích', exact: true }).count()).toBe(0);
      // The fallback page can paint before the router replaces the address, so wait for the address itself.
      await locked.page.waitForURL((url) => url.pathname !== '/hotel/analytics');
      await locked.page.close();

      // The plan lost while the page is open: the backend refuses and the page says so in plain words.
      const lost = await openPage(browser, origin, {
        path: '/hotel/analytics',
        answers: {
          guests: (json) => json({ code: 'SUBSCRIPTION_FEATURE_UNAVAILABLE', message: 'Feature is not included' }, 403),
        },
      });
      await lost.page
        .getByText('Gói hiện tại chưa bao gồm tính năng này. Liên hệ Agency hoặc StayFlow để được hỗ trợ.')
        .first()
        .waitFor();
      await lost.page.getByRole('button', { name: 'Thử lại' }).first().waitFor();
      await lost.page.close();
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  180000,
);
