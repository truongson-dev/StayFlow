import { cleanupAll } from './cleanup.mjs';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

const longParty = 'Công ty Cổ phần Đầu tư Du lịch và Dịch vụ Khách sạn Biển Xanh Miền Trung Việt Nam';

it.runIf(process.env.FE_PMS_HOLDS_BROWSER_TEST === '1')(
  'tells an Owner what blocks leaving native PMS and opens each item inside the right hotel',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
      // Screenshots for review are written only when a directory is given.
      const capture = async (name) => {
        const directory = process.env.FE_PMS_HOLDS_CAPTURE_DIR;
        if (!directory) return;
        mkdirSync(resolve(directory), { recursive: true });
        await page.waitForTimeout(600);
        await page.screenshot({ path: resolve(directory, name) });
      };
      const now = new Date().toISOString();
      const today = now.slice(0, 10);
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
      const hotelOf = (id, name) => ({
        id,
        ownerId: 'owner',
        name,
        code: id.toUpperCase(),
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
      });
      // An Owner of two hotels: the switch under test belongs to the second one.
      const first = hotelOf('hotel1', 'First Hotel');
      const second = hotelOf('hotel2', 'Second Hotel');
      const permissionCodes = [
        'property.accommodation.read',
        'property.accommodation.update',
        'booking.booking.read',
        'reservation.reservation.read',
        'finance.cash_shift.read',
        'finance.cash_entry.read',
        'finance.debt.read',
        'inventory.supplier.read',
      ];
      const empty = {
        inHouse: [],
        awaitingBookings: [],
        deposits: [],
        balances: [],
        openCashShift: null,
        debts: [],
      };
      const allHolds = {
        inHouse: [
          {
            rooms: ['102'],
            bookingId: 'b-1024',
            bookingCode: 'BK-1024',
            reservationId: 'r1',
            stayCode: 'ST-1',
            due: 0,
          },
          { rooms: ['205'], bookingId: null, bookingCode: null, reservationId: 'r-walk', stayCode: 'ST-77', due: null },
        ],
        awaitingBookings: [{ bookingId: 'b-1040', bookingCode: 'BK-1040' }],
        deposits: [{ bookingId: 'b-1038', bookingCode: 'BK-1038', paid: 500000 }],
        balances: [
          {
            folioId: 'f1',
            bookingId: 'b-0996',
            bookingCode: 'BK-0996',
            reservationId: null,
            stayCode: null,
            balance: 120000,
          },
          {
            folioId: 'f2',
            bookingId: 'b-0997',
            bookingCode: 'BK-0997',
            reservationId: null,
            stayCode: null,
            balance: -45000,
          },
        ],
        openCashShift: { shiftId: 'shift-2', businessDate: today, sequence: 2 },
        debts: [
          { debtId: 'debt-ar', code: 'CN-1', kind: 'AR', partyName: longParty, remaining: 5000000 },
          { debtId: 'debt-ap', code: 'CN-2', kind: 'AP', partyName: 'Nhà cung cấp B', remaining: 750000 },
        ],
      };
      const actor = { type: 'STAFF', id: 'staff' };
      const debtOf = (id, code, kind, partyName, remaining) => ({
        id,
        code,
        kind,
        supplierId: null,
        bookingId: null,
        sourceType: null,
        sourceId: null,
        partyName,
        contactName: null,
        contactPhone: null,
        contactEmail: null,
        total: remaining,
        settled: 0,
        remaining,
        dueDate: null,
        status: 'OPEN',
        agingBucket: 'current',
        note: null,
        version: 0,
        createdAt: now,
        updatedAt: now,
      });
      const debts = [
        debtOf('debt-ar', 'CN-1', 'AR', longParty, 5000000),
        debtOf('debt-ap', 'CN-2', 'AP', 'Nhà cung cấp B', 750000),
      ];
      const shift = {
        id: 'shift-2',
        businessDate: today,
        sequence: 2,
        modeAtOpen: 'DAILY',
        status: 'OPEN',
        openingCash: 2000000,
        cashIn: 300000,
        cashOut: 0,
        entryCount: 1,
        expectedCash: 2300000,
        countedCash: null,
        variance: null,
        countedDenominations: null,
        closeMethod: null,
        openNote: null,
        handoverNote: null,
        openedBy: actor,
        closedBy: null,
        openedAt: now,
        closedAt: null,
        overdue: false,
      };

      // What each case needs: the holds the backend answers, whether the read fails, what the save answers.
      const state = { holds: allHolds, holdsStatus: 200, saveStatus: 200, holdsReads: 0, saves: 0 };
      const errors = [];
      const requests = [];
      const unanswered = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/api/**', async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        requests.push(`${request.method()} ${path}`);
        const json = (value, status = 200) => route.fulfill({ status, json: value });
        const paged = (items) => json({ items, page: 0, size: 100, hasNext: false });
        if (path.endsWith('/refresh')) return json(session);
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/property/accommodations') return paged([first, second]);
        const hotel = path.match(/^\/api\/property\/accommodations\/(hotel[12])$/)?.[1];
        if (hotel) return json(hotel === 'hotel1' ? first : second);
        if (path === '/api/property/accommodations/hotel2/pms-profile/holds') {
          state.holdsReads++;
          if (state.holdsStatus !== 200) return json({ code: 'PROPERTY_UNAVAILABLE' }, state.holdsStatus);
          return json(state.holds);
        }
        if (path === '/api/property/accommodations/hotel2/pms-profile' && request.method() === 'PUT') {
          state.saves++;
          if (state.saveStatus === 409)
            return json(
              {
                code: 'PROPERTY_PMS_NATIVE_MONEY_OPEN',
                params: {
                  inHouseCount: 0,
                  awaitingBookingCount: 1,
                  depositCount: 0,
                  openBalanceCount: 0,
                  openCashShiftCount: 0,
                  debtCount: 0,
                },
                message: 'Settle what StayFlow still holds before leaving native StayFlow mode',
              },
              409,
            );
          return json({ ...second, pmsProfileId: 'EXTERNAL' });
        }
        if (/^\/api\/authorization\/accommodations\/hotel[12]\/me$/.test(path))
          return json({
            type: 'OWNER',
            id: 'owner',
            accommodationId: path.split('/')[4],
            revision: null,
            roleCodes: [],
            permissionCodes,
            delegatablePermissionCodes: [],
          });
        if (path === '/api/finance/accommodations/hotel2/debts') return paged(debts);
        if (path === '/api/finance/accommodations/hotel2/debts/summary') return json({ asOf: today, items: [] });
        if (path === '/api/finance/accommodations/hotel2/cash-shifts/shift-2') return json(shift);
        if (path === '/api/finance/accommodations/hotel2/cash-shifts') return paged([shift]);
        if (path === '/api/finance/accommodations/hotel2/cash-shifts/current')
          return json({ mode: 'DAILY', businessDate: today, shift });
        if (path.endsWith('/unread-count')) return json({ count: 0 });
        if (path.endsWith('/notifications')) return paged([]);
        if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
        unanswered.push(path);
        return json({ code: 'FIXTURE_NOT_AVAILABLE' }, 404);
      });

      const dialog = () => page.getByRole('dialog', { name: 'Chưa thể chuyển sang PMS ngoài', exact: true });
      const confirm = () => page.getByRole('dialog', { name: 'Đổi chế độ PMS', exact: true });
      const pathname = () => new URL(page.url()).pathname;
      const search = () => new URL(page.url()).search;
      const openSwitch = async () => {
        await page.goto(`${origin}/owner/settings?accommodationId=hotel2`);
        try {
          // Sections start closed: open the PMS one, then edit it.
          await page
            .getByRole('heading', { name: /^Chế độ PMS/ })
            .first()
            .click({ timeout: 20000 });
          await page.getByRole('button', { name: 'Chỉnh sửa', exact: true }).last().click({ timeout: 20000 });
        } catch (error) {
          // A missing screen is explained by what the page showed and which requests had no fixture.
          const shown = (await page.getByRole('main').innerText()).slice(0, 900);
          throw new Error(
            `${error.message}\nurl: ${page.url()}\nunanswered: ${unanswered}\nerrors: ${errors}\nbody: ${shown}`,
            { cause: error },
          );
        }
        await page.getByRole('combobox', { name: 'Chế độ PMS', exact: true }).click();
        await page.getByRole('option', { name: 'PMS bên ngoài', exact: true }).click();
        await page.getByRole('button', { name: 'Đổi chế độ PMS', exact: true }).click();
      };
      const holdsRows = () => dialog().locator('li');

      await rememberConsoleSession(page, origin, session);

      // Every kind of item is listed, one row each, grouped, before anything is saved.
      await openSwitch();
      await dialog().waitFor();
      for (const group of [
        'Khách đang ở · 2',
        'Đặt phòng chưa đến · 1',
        'Tiền cọc đã thu · 1',
        'Tiền còn dư hoặc còn thiếu · 2',
        'Công nợ chưa tất toán · 2',
        'Ca thu ngân đang mở · 1',
      ])
        await dialog().getByRole('heading', { name: group, exact: true }).waitFor();
      expect(await holdsRows().count()).toBe(9);
      await dialog().getByText('Phòng 102 · BK-1024', { exact: true }).waitFor();
      await dialog().getByText('Phòng 205 · Khách vãng lai · ST-77', { exact: true }).waitFor();
      await dialog().getByText('BK-1040 · cần hủy hoặc nhận phòng', { exact: true }).waitFor();
      await dialog().getByText('BK-1038 · đã cọc 500.000', { exact: false }).waitFor();
      await dialog().getByText('BK-0996 · còn thiếu 120.000', { exact: false }).waitFor();
      await dialog().getByText('BK-0997 · còn dư 45.000', { exact: false }).waitFor();
      await dialog().getByText('phải trả 750.000', { exact: false }).waitFor();
      expect(state.saves).toBe(0);
      expect(await confirm().count()).toBe(0);
      // A long name wraps inside its row: the dialog never scrolls sideways and the button stays reachable.
      const overflow = await dialog().evaluate((node) => node.scrollWidth > node.clientWidth + 1);
      expect(overflow).toBe(false);
      await capture('pms-holds-1440.png');
      await dialog().getByRole('button', { name: 'Đã hiểu', exact: true }).click();
      await dialog().waitFor({ state: 'detached' });
      expect(pathname()).toBe('/owner/settings');

      // Phone width: the same list, one column, nothing cut off.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('button', { name: 'Đổi chế độ PMS', exact: true }).click();
      await dialog().waitFor();
      expect(await dialog().evaluate((node) => node.scrollWidth > node.clientWidth + 1)).toBe(false);
      const box = await dialog().boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      await capture('pms-holds-390.png');
      await page.keyboard.press('Escape');
      await dialog().waitFor({ state: 'detached' });
      await page.setViewportSize({ width: 1440, height: 900 });

      // A debt opens on its own id inside the right hotel, its row marked, nothing changed by the click.
      await page.getByRole('button', { name: 'Đổi chế độ PMS', exact: true }).click();
      await dialog().waitFor();
      await dialog()
        .getByRole('button', { name: /^Mở .*phải trả/ })
        .click();
      await page.waitForURL(/\/hotel\/finance\/debts\/debt-ap\?accommodationId=hotel2$/);
      const current = page.locator('[aria-current="true"]');
      const marked = current.getByText('Nhà cung cấp B', { exact: false });
      await marked.waitFor();
      // The row may render twice while the list settles: the mark must hold once it has.
      await page.waitForTimeout(1500);
      await marked.waitFor();
      expect(requests.filter((entry) => /hotel1/.test(entry) && /finance/.test(entry))).toEqual([]);
      expect(
        requests.filter(
          (entry) => /^(POST|PUT|PATCH|DELETE) /.test(entry) && !/onboarding|authentication\/refresh/.test(entry),
        ),
      ).toEqual([]);
      await capture('pms-holds-after-open-debt.png');

      // The open cash shift opens its own read-only page, which says who closes it.
      await openSwitch();
      await dialog()
        .getByRole('button', { name: /^Mở Ca 2/ })
        .click();
      await page.waitForURL(/\/hotel\/finance\/cash-shifts\/shift-2\?accommodationId=hotel2$/);
      await page.getByText('Lễ tân đóng ca trên Extension.', { exact: true }).waitFor();
      await capture('pms-holds-after-open-cash-shift.png');
      await page
        .getByRole('button', { name: /Đóng|Close/ })
        .first()
        .click();
      await expect.poll(pathname).toBe('/hotel/finance/cash-shifts');
      expect(search()).toBe('?accommodationId=hotel2');

      // A booking opens by its id in the second hotel, not the first one the Owner lands in by default.
      await openSwitch();
      await dialog().getByRole('button', { name: 'Mở BK-1040 · cần hủy hoặc nhận phòng', exact: true }).click();
      await page.waitForURL(/\/hotel\/bookings\/b-1040\?accommodationId=hotel2$/);
      await expect
        .poll(() => requests.some((entry) => entry.includes('/api/booking/accommodations/hotel2/')))
        .toBe(true);
      expect(requests.filter((entry) => entry.includes('/api/booking/accommodations/hotel1/'))).toEqual([]);

      // A walk-in stay has no booking: its reservation opens.
      await openSwitch();
      await dialog()
        .getByRole('button', { name: /^Mở Phòng 205/ })
        .click();
      await page.waitForURL(/\/hotel\/reservations\/r-walk\?accommodationId=hotel2$/);

      // A read that fails never lets the Owner through: the error shows, and Thử lại reads again.
      state.holdsStatus = 503;
      state.holds = empty;
      const readsBefore = state.holdsReads;
      await openSwitch();
      await page.getByText('Chưa kiểm tra được việc cần xử lý trước khi đổi chế độ PMS.', { exact: true }).waitFor();
      expect(await dialog().count()).toBe(0);
      expect(await confirm().count()).toBe(0);
      expect(state.saves).toBe(0);
      state.holdsStatus = 200;
      await page.getByRole('button', { name: 'Thử lại', exact: true }).first().click();
      await confirm().waitFor();
      expect(state.holdsReads).toBeGreaterThan(readsBefore + 1);

      // Nothing left: the usual confirmation. The save is refused because a booking appeared after the read, so the
      // Owner is shown what blocks now instead of a bare error.
      state.saveStatus = 409;
      state.holds = { ...empty, awaitingBookings: [{ bookingId: 'b-new', bookingCode: 'BK-2000' }] };
      await confirm().getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await dialog().waitFor();
      await dialog().getByText('BK-2000 · cần hủy hoặc nhận phòng', { exact: true }).waitFor();
      expect(await holdsRows().count()).toBe(1);
      expect(state.saves).toBe(1);
      await page.getByRole('button', { name: 'Đã hiểu', exact: true }).click();

      // The refusal wording no longer claims money when none is involved.
      expect(await page.getByText('Còn tiền chưa tất toán', { exact: false }).count()).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  180000,
);
