import { cleanupAll } from './cleanup.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

const ZONE = 'Asia/Ho_Chi_Minh';
const isoDay = (epoch) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(epoch);
const shift = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

/*
 * R5-01/R5-07/R5-10/R5-13 and #9: Console reports at 1280 and 1440 px. A daily report wider than its card scrolls
 * inside the card with native scrolling and keyboard access, keeps its first column in place, right-aligns money in
 * tabular figures, wraps headers instead of cutting them and ends with the total row. Reports open on month to date,
 * the tax report's VAT rate reads "8%", the night audit opens on yesterday, the sidebar keeps its labels at 1280 and
 * the header date reads "T2 05/10/2026". R7-console-06: the dashboard KPI tiles keep "101.625.000 ₫" on one line and
 * stay as tall as each other at both widths.
 */
it.runIf(process.env.FE_REPORTS_BROWSER_TEST === '1')(
  'Console reports scroll wide tables inside the card and open on month to date',
  async () => {
    // After midnight in Vietnam while the device is still on the previous UTC date.
    const instant = Date.parse('2026-10-05T17:30:00Z');
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({
        viewport: { width: 1280, height: 800 },
        locale: 'vi-VN',
        timezoneId: 'UTC',
      });
      await page.clock.setFixedTime(new Date(instant));
      const errors = [],
        unanswered = [],
        reportRequests = [],
        auditDates = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const now = new Date(instant).toISOString(),
        later = new Date(instant + 172800000).toISOString();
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
        permissionCodes: [
          'property.accommodation.read',
          'reporting.dashboard.read',
          'reporting.report.read',
          'reporting.night_audit.read',
        ],
      };
      const revenueColumns = [
        ['period', 'Kỳ', 'text'],
        ['bookings', 'Số booking', 'number'],
        ['room', 'Tiền phòng', 'money'],
        ['service', 'Dịch vụ', 'money'],
        ['surcharge', 'Phụ thu', 'money'],
        ['discount', 'Giảm giá', 'money'],
        ['adjustment', 'Điều chỉnh', 'money'],
        ['fees', 'Phí hủy/không đến (sau miễn)', 'money'],
        ['revenue', 'Doanh thu', 'money'],
        ['vat', 'VAT trên doanh thu', 'money'],
      ];
      const taxColumns = [
        ['date', 'Ngày', 'text'],
        ['invoiceNo', 'Số hóa đơn', 'text'],
        ['buyer', 'Người mua', 'text'],
        ['baseAmount', 'Trước thuế', 'money'],
        ['vatPercent', 'Thuế suất (%)', 'percent'],
        ['vatAmount', 'Tiền thuế', 'money'],
        ['total', 'Tổng', 'money'],
      ];
      const columns = (list) => list.map(([key, label, kind]) => ({ key, label, kind }));
      let legacyCapacity = false;
      const report = (key, from, to) => {
        if (key === 'inventory')
          return {
            key,
            title: 'Kho',
            from,
            to,
            columns: columns([
              ['item', 'Mặt hàng', 'text'],
              ['stock', 'Tồn cuối kỳ', 'number'],
            ]),
            rows: [{ item: 'Nước uống', stock: 10 }],
            totals: { stock: 10 },
          };
        if (key === 'services')
          return {
            key,
            title: 'Dịch vụ',
            from,
            to,
            columns: columns([
              ['item', 'Mặt hàng', 'text'],
              ['qty', 'Số lượng', 'number'],
              ['revenue', 'Doanh thu', 'money'],
            ]),
            rows: [{ item: 'Điều chỉnh nước uống', qty: -2, revenue: -100000 }],
            totals: { qty: -2, revenue: -100000 },
          };
        if (key === 'tax')
          return {
            key,
            title: 'VAT hóa đơn điện tử đã phát hành',
            from,
            to,
            columns: columns(taxColumns),
            rows: [
              {
                date: to,
                invoiceNo: '0000123',
                buyer: 'Công ty TNHH Du lịch Sông Hàn',
                baseAmount: 1_000_000,
                vatPercent: 8,
                vatAmount: 80_000,
                total: 1_080_000,
              },
            ],
            totals: { baseAmount: 1_000_000, vatAmount: 80_000, total: 1_080_000 },
          };
        const rows = [];
        for (let date = from; date <= to; date = shift(date, 1))
          rows.push({
            period: date,
            bookings: 12,
            room: 123_456_000,
            service: 2_340_000,
            surcharge: 450_000,
            discount: 120_000,
            adjustment: 0,
            fees: 300_000,
            revenue: 126_426_000,
            vat: 10_114_080,
          });
        const totals = Object.fromEntries(
          revenueColumns
            .filter(([, , kind]) => kind !== 'text')
            .map(([key]) => [key, rows.reduce((sum, row) => sum + row[key], 0)]),
        );
        // The same twelve revenue origins occur across these dates; the period total is distinct, not their daily sum.
        totals.bookings = rows.length ? 12 : 0;
        return { key, title: 'Doanh thu theo ngày', from, to, columns: columns(revenueColumns), rows, totals };
      };
      await page.route('**/api/**', async (route) => {
        const url = new URL(route.request().url());
        const path = url.pathname;
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        if (path.endsWith('/refresh')) return json({ status: 'AUTHENTICATED', ...session });
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/staff/accommodations/hotel/work-shifts/current')
          return json(staffDutyFixture(identity, now, later));
        if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
        if (path === '/api/property/accommodations/hotel') {
          // Rights/catalog can arrive first; no report may use the device zone while this record is pending.
          await new Promise((done) => setTimeout(done, 250));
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
        }
        if (path === '/api/reporting/accommodations/hotel/reports')
          return json([
            { key: 'revenue-daily', title: 'Doanh thu theo ngày', group: 'Doanh thu' },
            { key: 'tax', title: 'VAT hóa đơn điện tử đã phát hành', group: 'Tài chính' },
            { key: 'services', title: 'Dịch vụ', group: 'Doanh thu' },
            { key: 'inventory', title: 'Kho', group: 'Kho' },
          ]);
        const reportKey = path.match(/^\/api\/reporting\/accommodations\/hotel\/reports\/([^/]+)$/)?.[1];
        if (reportKey) {
          const from = url.searchParams.get('from'),
            to = url.searchParams.get('to');
          reportRequests.push({ key: reportKey, from, to });
          return json(report(reportKey, from, to));
        }
        if (path === '/api/reporting/accommodations/hotel/dashboard') {
          const date = url.searchParams.get('date') ?? isoDay(instant);
          const week = Array.from({ length: 7 }, (_, index) => shift(date, index - 6));
          const attention = [
            { key: 'ARRIVING', count: 3, permission: 'booking.booking.read' },
            { key: 'DEPARTING', count: 2, permission: 'reservation.reservation.read' },
            { key: 'OVERDUE', count: 0, permission: 'reservation.reservation.read' },
            { key: 'RESERVED', count: 0, permission: 'booking.booking.read' },
            { key: 'HOUSEKEEPING_OPEN', count: 2, permission: 'task.task.read' },
            { key: 'MAINTENANCE_OPEN', count: 0, permission: 'task.task.read' },
            { key: 'DEBTS_UNSETTLED', count: 0, permission: 'finance.debt.read' },
            {
              key: 'STOCK_LOW',
              count: 0,
              permission: date === isoDay(instant) ? 'inventory.item.read' : 'reporting.report.read',
            },
          ]
            .filter(({ permission }) => identity.permissionCodes.includes(permission))
            .map(({ key, count }) => ({ key, count }));
          return json({
            date,
            kpi: {
              from: week[0],
              to: date,
              sold: 70,
              available: legacyCapacity ? null : 140,
              // R7-console-06: the demo's nine-digit room revenue, 101.625.000 ₫ with the day-use part.
              revenue: 101_225_000,
              occupancy: legacyCapacity ? null : 64.8,
              adr: 747_243,
              revpar: legacyCapacity ? null : 483_929,
              dayUse: 2,
              dayUseRevenue: 400_000,
              days: week.map((day) => ({
                date: day,
                sold: 10,
                available: legacyCapacity ? null : 20,
                revenue: 8_000_000,
                occupancy: legacyCapacity ? null : 50,
                adr: 800_000,
                revpar: legacyCapacity ? null : 400_000,
                dayUse: 0,
                dayUseRevenue: 0,
              })),
            },
            rooms: {
              total: 20,
              byStatus: { READY: 8, OCCUPIED: 10, DIRTY: 2 },
              byBusinessState: { ARRIVING: 3, DEPARTING: 2 },
            },
            exceptions: [{ key: 'HOUSEKEEPING_OPEN', count: 2 }],
            attention: { items: attention },
            revenue: week.map((day) => ({ date: day, revenue: 8_000_000 })),
            sources: [{ source: 'DIRECT', bookings: 12, revenue: 24_000_000 }],
          });
        }
        if (path === '/api/reporting/accommodations/hotel/night-audit') {
          const date = url.searchParams.get('date');
          auditDates.push(date);
          return json({
            date: date ?? isoDay(instant),
            generatedAt: now,
            stayHistoryComplete: !legacyCapacity,
            stayHistoryKnownFrom: legacyCapacity ? now : null,
            ...(legacyCapacity ? { asOf: new Date(instant - 30 * 60 * 1000 - 1).toISOString() } : {}),
            summary: legacyCapacity
              ? { HOUSEKEEPING_OVER_24H: 250, EINVOICE_STUCK: 240 }
              : { OCCUPIED_NO_GUEST: 0, OVERDUE_CHECKOUT: 1 },
            total: legacyCapacity ? 490 : 1,
            truncated: legacyCapacity,
            items: legacyCapacity
              ? ['HOUSEKEEPING_OVER_24H', 'EINVOICE_STUCK'].flatMap((kind) =>
                  Array.from({ length: 200 }, (_, i) => ({
                    kind,
                    roomId: null,
                    roomCode: null,
                    bookingId: null,
                    bookingCode: null,
                    referenceId: `${kind}-${i}`,
                    since: new Date(instant - 72 * 60 * 60 * 1000).toISOString(),
                  })),
                )
              : [
                  {
                    kind: 'OVERDUE_CHECKOUT',
                    roomId: 'room',
                    roomCode: '101',
                    bookingId: 'booking',
                    bookingCode: 'BK26-0001',
                    reservationId: 'reservation',
                    reservationCode: 'RS26-0001',
                    referenceId: null,
                    since: new Date(instant - 72 * 60 * 60 * 1000).toISOString(),
                  },
                ],
            figures: {
              sold: 10,
              available: legacyCapacity ? null : 20,
              occupancy: legacyCapacity ? null : 50,
              adr: 800_000,
              revpar: legacyCapacity ? null : 400_000,
              bookings: 9,
              room: 8_200_000,
              service: 300_000,
              surcharge: 0,
              discount: 0,
              adjustment: 0,
              fees: 0,
              revenue: 8_500_000,
              vat: 680_000,
              dayUse: 1,
              overnightRevenue: 8_000_000,
              dayUseRevenue: 200_000,
            },
          });
        }
        unanswered.push(path);
        return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
      });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/hotel/reports`);
      const main = page.getByRole('main');
      const table = main.getByRole('table');
      await table.waitFor();
      await main.getByText('Tổng cộng', { exact: true }).waitFor();
      // PMS tabs share the Console fix: no vertical gutter between selected underline and divider.
      const tabs = page.getByRole('main').getByRole('tablist').first();
      await tabs.waitFor();
      expect(
        await tabs.evaluate((list) => {
          const selected = list.querySelector('[role="tab"][aria-selected="true"]');
          const gap = list.parentElement.getBoundingClientRect().bottom - selected.getBoundingClientRect().bottom;
          return gap >= 0 && gap <= 1.5 && list.offsetHeight === list.clientHeight;
        }),
      ).toBe(true);

      // R5-07: month to date on the hotel calendar; on the 1st the month just ended comes along.
      const today = isoDay(instant);
      const monthStart = `${today.slice(0, 8)}01`;
      const start = monthStart === today ? `${shift(today, -1).slice(0, 8)}01` : monthStart;
      expect(reportRequests).toContainEqual({ key: 'revenue-daily', from: start, to: today });
      const periodDays = Math.round((Date.parse(today) - Date.parse(start)) / 86_400_000) + 1;
      await main.getByText(/^So với .* · cùng số ngày$/).waitFor();
      expect(reportRequests).toContainEqual({
        key: 'revenue-daily',
        from: shift(start, -periodDays),
        to: shift(start, -1),
      });
      expect(await main.getByText('Chênh lệch: 0\u00a0₫', { exact: true }).count()).toBe(3);
      await main.getByRole('columnheader', { name: /^Số đặt phòng \/ lưu trú/ }).waitFor();
      expect(await table.getByRole('row').last().getByRole('cell').nth(1).innerText()).toBe('12');

      // Number help: the "?" beside a column title explains the figure on hover, keyboard focus and press; Escape,
      // leaving the icon (unless pressed) and a press elsewhere close it.
      const tip = page.getByRole('tooltip');
      const columnHelp = table.getByRole('button', { name: 'Giải thích: Doanh thu', exact: true });
      expect(await tip.count()).toBe(0);
      await columnHelp.hover();
      await tip.waitFor();
      expect(await tip.innerText()).toContain('Ví dụ:');
      expect(await columnHelp.getAttribute('aria-expanded')).toBe('true');
      await page.mouse.move(2, 2);
      await tip.waitFor({ state: 'detached' });
      await columnHelp.focus();
      await tip.waitFor();
      await page.keyboard.press('Escape');
      await tip.waitFor({ state: 'detached' });
      await columnHelp.click();
      await tip.waitFor();
      await page.mouse.move(2, 2);
      await page.waitForTimeout(300);
      expect(await tip.count()).toBe(1);
      await main.getByText('Tổng cộng', { exact: true }).click();
      await tip.waitFor({ state: 'detached' });
      // A self-explanatory column has no "?".
      expect(await table.getByRole('button', { name: 'Giải thích: Kỳ', exact: true }).count()).toBe(0);

      await main.getByRole('img', { name: 'Xu hướng doanh thu', exact: true }).waitFor();
      await main.getByRole('list', { name: 'Cơ cấu doanh thu', exact: true }).waitFor();

      // R5-10/#9: the header date in the standard format and a labelled sidebar at 1280 px.
      await page.getByText(/^(CN|T[2-7]) \d{2}\/\d{2}\/\d{4}$/).waitFor();
      const directory = resolve('test-results/reports-browser');
      await mkdir(directory, { recursive: true });
      for (const width of [1280, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(400);
        const sidebar = await page.getByRole('complementary', { name: 'Thanh điều hướng' }).boundingBox();
        expect(sidebar.width).toBeGreaterThanOrEqual(200);
        await table.evaluate((element) => (element.scrollLeft = 0));
        await page.waitForTimeout(200);
        expect(await main.getByRole('button', { name: /Cuộn bảng sang/ }).count()).toBe(0);
        expect(await main.getByText('Bảng rộng hơn khung, cuộn ngang để xem thêm cột', { exact: true }).count()).toBe(
          0,
        );
        const before = await table.evaluate((element) => {
          const card = element.closest('section').getBoundingClientRect();
          const box = element.getBoundingClientRect();
          const document = element.ownerDocument.documentElement;
          const firstCell = element.querySelector('[role="row"]:nth-child(2) [role="cell"]');
          const money = [...element.querySelectorAll('[role="row"]:nth-child(2) [role="cell"]')].at(-1);
          const headers = [...element.querySelectorAll('[role="columnheader"]')];
          return {
            overflowing: element.scrollWidth > element.clientWidth,
            inside: box.left >= card.left - 1 && box.right <= card.right + 1,
            sideways: document.scrollWidth > document.clientWidth,
            fade:
              globalThis.getComputedStyle(element).maskImage || globalThis.getComputedStyle(element).webkitMaskImage,
            firstLeft: firstCell.getBoundingClientRect().left,
            numeric: globalThis.getComputedStyle(money).fontVariantNumeric,
            moneyText: money.textContent,
            clipped: headers.filter((header) => header.scrollWidth > header.clientWidth + 1).map((h) => h.textContent),
          };
        });
        expect(before.overflowing).toBe(true);
        expect(before.inside).toBe(true);
        expect(before.sideways).toBe(false);
        expect(before.fade).toContain('linear-gradient');
        expect(before.numeric).toContain('tabular-nums');
        expect(before.moneyText).toContain('₫');
        expect(before.clipped).toEqual([]);
        await page.screenshot({ path: resolve(directory, `console-reports-daily-${width}.png`) });
        await table.focus();
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(500);
        const after = await table.evaluate((element) => ({
          scrolled: element.scrollLeft,
          firstLeft: element.querySelector('[role="row"]:nth-child(2) [role="cell"]').getBoundingClientRect().left,
        }));
        expect(after.scrolled).toBeGreaterThan(0);
        // The first column is frozen: its cells stay where they were while the rest scrolls.
        expect(Math.abs(after.firstLeft - before.firstLeft)).toBeLessThanOrEqual(1);

        await page.screenshot({ path: resolve(directory, `console-reports-daily-${width}-scrolled.png`) });
      }

      // R5-01: the tax rate is a percent.
      await main.getByRole('combobox', { name: 'Loại báo cáo', exact: true }).selectOption('tax');
      await main.getByText('Công ty TNHH Du lịch Sông Hàn', { exact: true }).waitFor();
      await main.getByRole('cell', { name: '8%', exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'console-reports-tax-1440.png') });

      // R5-13/R5-12: the audit opens on yesterday's hotel calendar and says "trong ngày", not "Day use".
      await main.getByRole('tab', { name: 'Kiểm toán đêm', exact: true }).click();
      const auditSummary = main.locator('summary').filter({ hasText: /^Chi tiết và cách tính$/ });
      await auditSummary.waitFor();
      const auditDetails = auditSummary.locator('..');
      expect(await auditDetails.evaluate((details) => details.open)).toBe(false);
      expect(await main.getByText('Lượt trong ngày', { exact: true }).isVisible()).toBe(false);
      await auditSummary.click();
      expect(await auditDetails.evaluate((details) => details.open)).toBe(true);
      await main.getByText('Lượt trong ngày', { exact: true }).waitFor();
      // Native disclosure supports both pointer and keyboard without dropping secondary financial figures.
      await auditSummary.focus();
      await page.keyboard.press('Space');
      expect(await auditDetails.evaluate((details) => details.open)).toBe(false);
      await page.keyboard.press('Enter');
      expect(await auditDetails.evaluate((details) => details.open)).toBe(true);
      for (const [label, value] of [
        ['Tiền phòng', '8.200.000\u00a0₫'],
        ['Dịch vụ', '300.000\u00a0₫'],
        ['Phụ thu', '0\u00a0₫'],
        ['Giảm giá', '0\u00a0₫'],
        ['Điều chỉnh', '0\u00a0₫'],
        ['Phí hủy/không đến (sau miễn)', '0\u00a0₫'],
        ['VAT trên doanh thu', '680.000\u00a0₫'],
        ['Số đặt phòng / lưu trú', '9'],
        ['Lượt trong ngày', '1'],
        ['Tiền phòng qua đêm', '8.000.000\u00a0₫'],
        ['Tiền phòng trong ngày', '200.000\u00a0₫'],
      ]) {
        expect(await auditDetails.getByText(label, { exact: true }).locator('..').innerText()).toContain(value);
      }
      await main.getByText('RS26-0001', { exact: true }).waitFor();
      expect(await main.getByRole('button', { name: 'RS26-0001', exact: true }).count()).toBe(0);
      expect(await main.getByText('Lịch sử lưu trú chưa đầy đủ', { exact: true }).count()).toBe(0);
      expect(auditDates[0]).toBe(shift(today, -1));
      expect(await main.getByText('Day use').count()).toBe(0);
      // The page scrolls inside the shell, so the evidence shot uses a viewport tall enough for every card, taken
      // after the staggered card entrance.
      await page.setViewportSize({ width: 1440, height: 1500 });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: resolve(directory, 'console-night-audit-1440.png') });

      // The dashboard's "Sắp đến hôm nay" tile leads to bookings only for a viewer who may read them.
      identity.permissionCodes.push('booking.booking.read');
      // #3: one caption names the KPI period and each KPI hint states its formula.
      // R7-console-06: at 1280 and 1440 every KPI value stays on one line inside its tile ("₫" never alone on the
      // next line), each label takes at most two lines and the four tiles are as tall as each other, values aligned.
      for (const width of [1280, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.goto(`${origin}/hotel/dashboard`);
        await main.getByText(/^Chỉ số 7 ngày đến \d{2}\/\d{2}\/\d{4}$/).waitFor();
        await main.getByText('Tiền phòng qua đêm / phòng-đêm đã bán', { exact: true }).waitFor();
        await main.getByText('Tiền phòng qua đêm / phòng-đêm sẵn có', { exact: true }).waitFor();
        await main.getByText('101.625.000\u00a0₫', { exact: true }).waitFor();
        // The tile that opens a list keeps its own name (label, value, hint) while its "?" is a separate control.
        await main.getByRole('button', { name: /^Sắp đến hôm nay 3/ }).waitFor();
        await main.getByRole('button', { name: 'Giải thích: Sắp đến hôm nay', exact: true }).hover();
        expect(await page.getByRole('tooltip').innerText()).toContain('Ví dụ:');
        await page.mouse.move(2, 2);
        await page.waitForTimeout(1500);
        const tiles = await main.getByText('Tiền phòng', { exact: true }).evaluate((label) =>
          Array.from(label.closest('[data-tone]').parentElement.children).map((tile) => {
            const [labelText, value] = tile.querySelectorAll('span[title], span[data-help], b');
            const valueStyle = globalThis.getComputedStyle(value);
            const card = value.closest('[data-tone]');
            const cardStyle = globalThis.getComputedStyle(card);
            const contentRight =
              card.getBoundingClientRect().right -
              parseFloat(cardStyle.paddingRight) -
              parseFloat(cardStyle.borderRightWidth);
            return {
              height: tile.getBoundingClientRect().height,
              labelLines: Math.round(labelText.getBoundingClientRect().height / 18),
              valueTop: value.getBoundingClientRect().top,
              valueLines: Math.round(value.getBoundingClientRect().height / parseFloat(valueStyle.lineHeight)),
              valueCut: value.scrollWidth > value.clientWidth + 1,
              valueInside: value.getBoundingClientRect().right <= contentRight + 1,
              fontSize: parseFloat(valueStyle.fontSize),
              text: value.textContent,
            };
          }),
        );
        expect(tiles).toHaveLength(4);
        for (const tile of tiles) {
          expect(tile.valueLines, tile.text).toBe(1);
          expect(tile.valueCut, tile.text).toBe(false);
          expect(tile.valueInside, tile.text).toBe(true);
          expect(tile.fontSize, tile.text).toBeGreaterThanOrEqual(16);
          expect(tile.labelLines, tile.text).toBeLessThanOrEqual(2);
          expect(tile.height).toBe(tiles[0].height);
          expect(Math.abs(tile.valueTop - tiles[0].valueTop)).toBeLessThanOrEqual(1);
        }
        await page.screenshot({ path: resolve(directory, `console-dashboard-${width}.png`) });
      }

      identity.permissionCodes.pop();
      // Mocked API regression: truthful legacy gaps, signed corrections and uncapped exception counts.
      legacyCapacity = true;
      await page.goto(`${origin}/hotel/dashboard`);
      const missingCapacity = main.getByText(/^Chưa đủ dữ liệu phòng trong 7 ngày để tính (?:OCC|RevPAR)\.$/);
      await missingCapacity.first().waitFor();
      expect(await missingCapacity.count()).toBe(2);
      // Missing capacity must remain unknown for both ratios, never become 0% or a zero-money value.
      for (const label of ['Công suất phòng (OCC)', 'Tiền phòng / phòng sẵn có (RevPAR)']) {
        expect(
          await main
            .getByText(label, { exact: true })
            .evaluate((element) => element.closest('[data-tone]').querySelector('b').textContent),
        ).toBe('—');
      }
      // useCountUp uses Date.now; advance the fixed clock so screenshot totals can settle.
      await page.clock.setFixedTime(new Date(instant + 2000));
      await page.waitForTimeout(1500);
      await page.screenshot({ path: resolve(directory, 'p2-legacy-capacity.png') });
      await page.goto(`${origin}/hotel/reports`);
      await main.getByRole('combobox', { name: 'Loại báo cáo', exact: true }).selectOption('services');
      await main.getByRole('cell', { name: 'Điều chỉnh nước uống', exact: true }).waitFor();
      await main
        .locator('summary')
        .filter({ hasText: /^Cách tính báo cáo$/ })
        .click();
      await main
        .getByText('Doanh số khi phục vụ; điều chỉnh sau đó ghi vào ngày thao tác, giữ lịch sử các ngày trước.', {
          exact: true,
        })
        .waitFor();
      await main.getByRole('cell', { name: '-100.000\u00a0₫', exact: true }).first().waitFor();
      await page.screenshot({ path: resolve(directory, 'p2-service-correction.png') });
      await main.getByRole('combobox', { name: 'Loại báo cáo', exact: true }).selectOption('inventory');
      await main.getByRole('columnheader', { name: /^Tồn cuối kỳ/ }).waitFor();
      await main.getByRole('cell', { name: '10', exact: true }).first().waitFor();
      await page.screenshot({ path: resolve(directory, 'p2-inventory-closing.png') });
      await main.getByRole('tab', { name: 'Kiểm toán đêm', exact: true }).click();
      await main.getByText('Hiển thị 200/250 mục cũ nhất', { exact: true }).waitFor();
      await main.getByText('Hiển thị 200/240 mục cũ nhất', { exact: true }).waitFor();
      await main.getByText('10/— phòng-đêm đã bán', { exact: true }).waitFor();
      await main.getByText('Lịch sử lưu trú chưa đầy đủ', { exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'p2-audit-truncated.png') });

      expect(errors).toEqual([]);
      expect(unanswered).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);
