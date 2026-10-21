import { cleanupAll } from './cleanup.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

/*
 * B101/R5-02: the booking detail drawer is a detail drawer (`DRAWER_WIDTHS.detail`, 720 px) at every laptop size.
 * Its key/value fields, room cards (types, money, statuses) and folio remain readable on desktop and mobile:
 * no clipped field or amount, no horizontal scrolling. Card assertions replace the old table-specific geometry
 * checks while retaining every room/guest/amount and folio reconciliation check. R7-13: the folio explains Tạm tính by charge group,
 * and each room names its guests (the primary one first) or says it is not checked in yet.
 */
it.runIf(process.env.FE_BOOKING_DETAIL_BROWSER_TEST === '1')(
  'Console booking detail drawer stays readable at 1280 and 1440 px',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'vi-VN' });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const now = new Date().toISOString(),
        later = new Date(Date.now() + 172800000).toISOString();
      let pmsProfileId = 'StayFlow';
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
        name: 'Reception',
        accommodationName: null,
        roomCode: null,
        roleCodes: ['receptionist'],
        permissionCodes: [
          'property.accommodation.read',
          'property.room_type.read',
          'booking.booking.read',
          'booking.booking.update',
          'booking.stay.check_in',
          'billing.folio.read',
          'guest.guest.read',
        ],
      };
      const type = (id, name) => ({
        id,
        accommodationId: 'hotel',
        code: id,
        name,
        isActive: true,
        standardAdult: 2,
        standardChildren: 1,
        maxAdult: 2,
        maxChildren: 1,
        createdAt: now,
        updatedAt: now,
      });
      const room = (id, roomTypeId, roomTotal, stay = {}) => ({
        id,
        roomTypeId,
        roomId: null,
        roomCode: null,
        ratePlan: 'DAY',
        baseAmount: roomTotal,
        roomTotal,
        status: 'PENDING',
        reservationId: null,
        checkedInAt: null,
        checkedOutAt: null,
        occupants: [],
        ...stay,
      });
      // The suite is in house: its primary guest and a companion whose name this viewer may not read.
      const inHouse = {
        roomId: 'room-301',
        roomCode: '301',
        status: 'IN_HOUSE',
        checkedInAt: now,
        occupants: [
          { id: 'companion', guestId: null, fullName: null, ageGroup: 'CHILD', isPrimary: false, erased: false },
          {
            id: 'primary',
            guestId: 'guest-an',
            fullName: 'Nguyễn An',
            ageGroup: 'ADULT',
            isPrimary: true,
            erased: false,
          },
        ],
      };
      const booking = {
        id: 'booking',
        accommodationId: 'hotel',
        code: 'BK26-0048',
        status: 'CHECKED_IN',
        source: 'DIRECT',
        booker: { guestId: 'guest', fullName: 'DEMO-Công ty Biển Xanh', erased: false },
        checkIn: now,
        checkOut: later,
        voucherCode: null,
        holdExpiresAt: null,
        note: null,
        cancelReason: null,
        confirmedAt: now,
        checkedInAt: now,
        checkedOutAt: null,
        cancelledAt: null,
        noShowAt: null,
        createdBy: { type: 'STAFF', id: 'staff' },
        version: 1,
        createdAt: now,
        updatedAt: now,
        roomsTotal: 3600000,
        rooms: [room('suite-room', 'suite', 2400000, inHouse), room('deluxe-room', 'deluxe', 1200000)],
        folio: { folioId: 'folio', status: 'OPEN', total: 3960000, vat: 360000, paid: 0, balance: 3960000 },
      };
      // Before VAT: 3,400,000 room nights + 150,000 surcharge + 30,000 service + 20,000 extra = 3,600,000; 10% VAT.
      const charge = (id, type, amount) => ({
        id,
        type,
        description: type,
        quantity: 1,
        unitAmount: amount,
        amount,
        vatPercent: 10,
        vatAmount: amount / 10,
        refType: null,
        refId: null,
        originReservationId: 'room-1',
        createdBy: null,
        createdAt: now,
        updatedAt: now,
      });
      const folio = {
        id: 'folio',
        bookingId: 'booking',
        status: 'OPEN',
        closedAt: null,
        subtotal: 3600000,
        vat: 360000,
        total: 3960000,
        paid: 0,
        balance: 3960000,
        pendingCashAmount: 27000,
        charges: [
          charge('suite-nights', 'ROOM', 2200000),
          charge('deluxe-nights', 'ROOM', 1200000),
          charge('early', 'SURCHARGE', 150000),
          charge('minibar', 'SERVICE', 30000),
          charge('towel', 'EXTRA', 20000),
        ],
        payments: [],
        transfers: [],
        createdAt: now,
        updatedAt: now,
      };
      const guest = {
        id: 'guest',
        code: 'KH-0001',
        fullName: booking.booker.fullName,
        phone: null,
        email: null,
        nationality: 'VN',
        source: 'DIRECT',
        tags: [],
        isActive: true,
        erased: false,
        anonymised: false,
      };
      let folioReads = 0;
      const bookingWrites = [];
      const reservationRequests = [];
      await page.route('**/api/**', async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        if (path.includes('/reservations')) reservationRequests.push({ path, method: request.method() });
        if (path.endsWith('/refresh')) return json(session);
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/staff/accommodations/hotel/work-shifts/current')
          return json(staffDutyFixture(identity, now, later));
        if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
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
            pmsProfileId,
            createdAt: now,
            updatedAt: now,
          });
        if (path.endsWith('/room-types'))
          return json({
            items: [type('suite', 'Suite gia đình'), type('deluxe', 'Deluxe hướng phố')],
            page: 0,
            size: 100,
            hasNext: false,
          });
        if (path.endsWith('/unassigned-rooms')) return json({ total: 0, items: [] });
        if (path.endsWith('/tape-chart'))
          return json({ from: now.slice(0, 10), to: later.slice(0, 10), rooms: [], unassigned: [] });
        if (path.endsWith('/bookings'))
          return json({
            items: [
              {
                ...booking,
                bookerGuestId: 'guest',
                bookerName: booking.booker.fullName,
                roomCount: 2,
                pendingRoomCount: 1,
              },
            ],
            page: 0,
            size: 20,
            hasNext: false,
          });
        if (path.endsWith('/bookings/booking')) {
          if (request.method() === 'PATCH') {
            const body = request.postDataJSON();
            bookingWrites.push(body);
            booking.note = body.note;
            booking.version++;
          }
          return json(booking);
        }
        if (path.endsWith('/bookings/booking/folio')) {
          folioReads++;
          return json(folio);
        }
        if (path.endsWith('/guests')) return json({ items: [guest], page: 0, size: 20, hasNext: false });
        if (path.endsWith('/guests/guest')) return json({ ...guest, note: null, createdAt: now, updatedAt: now });
        return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
      });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/hotel/bookings`);
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByRole('button', { name: 'BK26-0048', exact: true }).click();
      const drawer = page.getByRole('dialog');
      await drawer.evaluate((dialog) => Promise.all(dialog.getAnimations().map((animation) => animation.finished)));
      await drawer.getByRole('region', { name: 'Phòng trong đặt phòng', exact: true }).waitFor();
      await drawer
        .getByRole('region', { name: 'Chi phí', exact: true })
        .getByText('3.400.000 ₫', { exact: true })
        .waitFor();
      const directory = resolve('test-results/booking-detail-browser');
      await mkdir(directory, { recursive: true });
      for (const viewport of [
        { width: 1280, height: 720 },
        { width: 1440, height: 900 },
        { width: 390, height: 844 },
        { width: 360, height: 800 },
      ]) {
        await page.setViewportSize(viewport);
        // Control density follows matchMedia through React; wait for its actual target size after resizing.
        await expect
          .poll(async () =>
            drawer
              .locator('[data-overlay-header] button')
              .evaluateAll((buttons) =>
                buttons
                  .filter((button) => button.getAttribute('aria-label') !== 'Đóng')
                  .map((button) => button.getBoundingClientRect().height),
              ),
          )
          .toEqual(viewport.width <= 640 ? [44, 44] : [40, 40]);
        const roomSection = drawer.getByRole('region', { name: 'Phòng trong đặt phòng', exact: true });
        expect(await roomSection.getByRole('article').count()).toBe(2);
        const layout = await drawer.evaluate((dialog) => {
          const box = (element) => element.getBoundingClientRect();
          const lineHeight = (element) => parseFloat(globalThis.getComputedStyle(element).lineHeight) || 20;
          const normal = (text) => text.replace(/\s/g, ' ');
          const leaves = [...dialog.querySelectorAll('*')].filter((element) => element.childElementCount === 0);
          const lines = (text) => {
            const element = leaves.find((element) => normal(element.textContent) === text);
            return element ? Math.round(box(element).height / lineHeight(element)) : 0;
          };
          const fields = [...dialog.querySelectorAll('[data-record-field]')];
          const value = (label) => {
            const field = fields.find((element) => element.querySelector('dt')?.textContent === label);
            return field ? normal(field.querySelector('dd').textContent) : null;
          };
          const clipped = leaves
            .filter((element) => element.textContent.trim() && element.scrollWidth > element.clientWidth + 1)
            .map((element) => element.textContent);
          const roomCards = [...dialog.querySelectorAll('article')];
          const actions = [...dialog.querySelectorAll('[data-overlay-header] button')].filter(
            (button) => button.getAttribute('aria-label') !== 'Đóng',
          );
          return {
            actions: actions.map((button) => button.textContent),
            actionHeights: actions.map((button) => box(button).height),
            booker: lines('DEMO-Công ty Biển Xanh'),
            amount: lines('2.400.000 ₫'),
            folioTotal: lines('3.960.000 ₫'),
            folio: Object.fromEntries(
              [
                'Tiền phòng',
                'Giảm giá',
                'Phụ thu',
                'Dịch vụ',
                'Tạm tính',
                'Thuế VAT',
                'Tổng',
                'Đã ghi nhận thanh toán',
                'Khách đã trả cho buồng phòng (chờ bàn giao)',
                'Khách còn phải trả',
              ].map((label) => [label, value(label)]),
            ),
            guests: roomCards.map((card) =>
              normal(
                [...card.querySelectorAll('[data-record-field]')]
                  .find((field) => field.querySelector('dt')?.textContent === 'Khách')
                  .querySelector('dd').textContent,
              ),
            ),
            clipped,
            drawerWidth: Math.round(box(dialog).width),
            sideways:
              dialog.scrollWidth > dialog.clientWidth + 1 ||
              [...dialog.querySelectorAll('*')].some(
                (element) =>
                  ['auto', 'scroll'].includes(globalThis.getComputedStyle(element).overflowX) &&
                  element.scrollWidth > element.clientWidth + 1,
              ),
          };
        });
        await page.screenshot({ path: resolve(directory, `console-booking-drawer-${viewport.width}.png`) });
        expect(layout.booker, `booker at ${viewport.width}`).toBe(1);
        expect(layout.amount, `room amount at ${viewport.width}`).toBe(1);
        expect(layout.folioTotal, `folio total at ${viewport.width}`).toBe(1);
        expect(layout.clipped, `clipped detail text at ${viewport.width}`).toEqual([]);
        expect(layout.actions, `record actions at ${viewport.width}`).toEqual(['Sửa đặt phòng', 'Nhận phòng thủ công']);
        if (viewport.width <= 640)
          expect(
            layout.actionHeights.every((height) => height >= 44),
            `touch targets at ${viewport.width}`,
          ).toBe(true);
        expect(layout.folio).toEqual({
          'Tiền phòng': '3.400.000 ₫',
          'Giảm giá': null,
          'Phụ thu': '150.000 ₫',
          'Dịch vụ': '50.000 ₫',
          'Tạm tính': '3.600.000 ₫',
          'Thuế VAT': '360.000 ₫',
          Tổng: '3.960.000 ₫',
          'Đã ghi nhận thanh toán': '0 ₫',
          'Khách đã trả cho buồng phòng (chờ bàn giao)': '27.000 ₫',
          'Khách còn phải trả': '3.933.000 ₫',
        });
        expect(layout.guests).toEqual(['Nguyễn An +1', 'Chưa nhận phòng']);
        expect(layout.drawerWidth).toBe(Math.min(720, viewport.width));
        expect(layout.sideways).toBe(false);
        for (const value of [
          'Suite gia đình',
          'Deluxe hướng phố',
          'Theo ngày',
          '2.400.000 ₫',
          '1.200.000 ₫',
          'Đang ở',
          'Chờ nhận phòng',
        ])
          expect((await roomSection.innerText()).replace(/\s/g, ' ')).toContain(value);
        expect(await drawer.getByRole('button', { name: 'Cuộn bảng sang phải' }).count()).toBe(0);
      }

      // Overpaid totals remain an explicit excess to resolve rather than a negative amount due.
      folio.balance = -120000;
      folio.pendingCashAmount = 0;
      folio.paid = folio.total + 120000;
      booking.stayingGuest = { ...booking.booker };
      await page.reload();
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByRole('button', { name: 'BK26-0048', exact: true }).click();
      await drawer.getByText('Khoản dư cần xử lý', { exact: true }).waitFor();
      expect(await drawer.getByText('DEMO-Công ty Biển Xanh', { exact: true }).count()).toBe(1);
      await drawer.getByText('Người đặt cũng lưu trú', { exact: true }).waitFor();
      const balance = drawer
        .locator('[data-record-field]')
        .filter({ has: page.getByText('Khoản dư cần xử lý', { exact: true }) });
      expect((await balance.innerText()).replace(/\s/g, ' ')).toContain('120.000 ₫');
      await page.screenshot({ path: resolve(directory, 'console-booking-refund-mobile.png') });

      // The backend's unpriced contract does not become visible financial information in the new cards.
      const readsBeforeUnpriced = folioReads;
      identity.permissionCodes = identity.permissionCodes.filter(
        (code) => !['billing.folio.read', 'booking.booking.update', 'booking.stay.check_in'].includes(code),
      );
      booking.roomsTotal = null;
      booking.folio = null;
      booking.rooms.forEach((room) => {
        room.roomTotal = null;
      });
      await page.reload();
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByRole('button', { name: 'BK26-0048', exact: true }).click();
      await drawer.getByRole('region', { name: 'Phòng trong đặt phòng', exact: true }).waitFor();
      expect(await drawer.getByText('Thành tiền', { exact: true }).count()).toBe(0);
      expect(await drawer.getByText('Hóa đơn phòng', { exact: true }).count()).toBe(0);
      expect(await drawer.getByText(/₫/).count()).toBe(0);
      expect(await drawer.getByRole('button', { name: 'Sửa đặt phòng', exact: true }).count()).toBe(0);
      expect(await drawer.getByRole('button', { name: 'Nhận phòng thủ công', exact: true }).count()).toBe(0);
      expect(folioReads).toBe(readsBeforeUnpriced);

      // R5-02: the guest profile is a detail drawer too; its stays table fits without sideways scrolling.
      await page.keyboard.press('Escape');
      await page.goto(`${origin}/hotel/guests`);
      await page.getByRole('button', { name: guest.fullName, exact: true }).click();
      const profile = page.getByRole('dialog');
      const stays = profile.getByRole('table', { name: /^Mã, Nhận phòng/ });
      await stays.waitFor();
      for (const viewport of [
        { width: 1280, height: 720 },
        { width: 1440, height: 900 },
      ]) {
        await page.setViewportSize(viewport);
        await page.waitForTimeout(300);
        const width = await profile.evaluate((dialog) => Math.round(dialog.getBoundingClientRect().width));
        expect(width, `guest profile width at ${viewport.width}`).toBe(720);
        expect(await stays.evaluate((table) => table.scrollWidth > table.clientWidth + 1)).toBe(false);
        expect(await profile.getByRole('button', { name: 'Cuộn bảng sang phải' }).count()).toBe(0);
        await page.screenshot({ path: resolve(directory, `console-guest-profile-${viewport.width}.png`) });
      }
      // Losing Reservation read never unlocks legacy whole-booking extension. Commercial notes stay editable.
      identity.permissionCodes.push('booking.booking.update');
      booking.rooms[0].reservationId = 'stay-301';
      await page.goto(`${origin}/hotel/bookings`);
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByRole('button', { name: 'BK26-0048', exact: true }).click();
      await drawer.getByRole('region', { name: 'Phòng trong đặt phòng', exact: true }).waitFor();
      expect(await drawer.getByRole('button', { name: 'Quản lý lưu trú', exact: true }).count()).toBe(0);
      await drawer.getByRole('button', { name: 'Sửa đặt phòng', exact: true }).click();
      await drawer
        .getByText('Gia hạn, đổi phòng và thanh toán được quản lý riêng cho từng lưu trú.', { exact: true })
        .waitFor();
      expect(await drawer.getByText('Ngày trả phòng', { exact: true }).count()).toBe(0);
      expect(await drawer.getByRole('textbox', { name: 'Giờ trả phòng', exact: true }).count()).toBe(0);
      expect(await drawer.getByRole('button', { name: 'Phòng 301', exact: true }).count()).toBe(0);
      const noteVersion = booking.version;
      await drawer.getByRole('textbox', { name: 'Ghi chú', exact: true }).fill('Ghi chú thương mại, không đổi lưu trú');
      await drawer.getByRole('button', { name: 'Xem thay đổi', exact: true }).click();
      await drawer.getByRole('button', { name: 'Xác nhận lưu thay đổi', exact: true }).click();
      await drawer.getByText('Đã cập nhật đặt phòng', { exact: true }).waitFor();
      expect(bookingWrites).toEqual([{ version: noteVersion, note: 'Ghi chú thương mại, không đổi lưu trú' }]);
      expect(await drawer.getByRole('button', { name: 'Thu thêm', exact: true }).count()).toBe(0);
      expect(await drawer.getByRole('button', { name: 'Hoàn tiền', exact: true }).count()).toBe(0);
      expect(reservationRequests).toEqual([]);
      expect(new URL(page.url()).pathname).toBe('/hotel/bookings');
      await drawer.getByRole('button', { name: 'Xong', exact: true }).click();

      // Opening the same booking through the guest's history uses the same ownership and permission rules.
      const openGuestBooking = async () => {
        await page.goto(`${origin}/hotel/guests`);
        await page.getByRole('button', { name: guest.fullName, exact: true }).click();
        await page.getByRole('button', { name: 'BK26-0048', exact: true }).click();
        await drawer.getByRole('button', { name: 'Sửa đặt phòng', exact: true }).click();
      };
      await openGuestBooking();
      await drawer
        .getByText('Gia hạn, đổi phòng và thanh toán được quản lý riêng cho từng lưu trú.', { exact: true })
        .waitFor();
      expect(await drawer.getByRole('textbox', { name: 'Giờ trả phòng', exact: true }).count()).toBe(0);
      expect(await drawer.getByRole('button', { name: 'Phòng 301', exact: true }).count()).toBe(0);
      expect(reservationRequests).toEqual([]);

      // Explicitly known external mode keeps its existing legacy extension path, including guest history.
      pmsProfileId = 'EXTERNAL';
      await openGuestBooking();
      await drawer.getByRole('textbox', { name: 'Giờ trả phòng', exact: true }).waitFor();
      expect(await drawer.getByText('Quản lý lưu trú', { exact: true }).count()).toBe(0);
      expect(reservationRequests).toEqual([]);

      // Native in-house operations open the real stay when its own read permission is present.
      pmsProfileId = 'StayFlow';
      identity.permissionCodes.push('reservation.reservation.read');
      booking.note = null;
      await page.goto(`${origin}/hotel/bookings`);
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByRole('button', { name: 'BK26-0048', exact: true }).click();
      await drawer.getByRole('button', { name: 'Quản lý lưu trú', exact: true }).waitFor();
      expect(await drawer.getByRole('button', { name: 'Quản lý lưu trú', exact: true }).count()).toBe(1);
      await drawer.getByRole('button', { name: 'Sửa đặt phòng', exact: true }).click();
      await drawer
        .getByText('Gia hạn, đổi phòng và thanh toán được quản lý riêng cho từng lưu trú.', { exact: true })
        .waitFor();
      expect(await drawer.getByText('Ngày trả phòng', { exact: true }).count()).toBe(0);
      expect(await drawer.getByText('Giờ trả phòng', { exact: true }).count()).toBe(0);
      const stayAction = drawer.getByRole('button', { name: 'Phòng 301', exact: true });
      const note = drawer.getByRole('textbox', { name: 'Ghi chú', exact: true });
      await note.fill('Pending commercial note');
      expect(await stayAction.isDisabled()).toBe(true);
      await note.fill('');
      expect(await stayAction.isEnabled()).toBe(true);
      await stayAction.click();
      await expect.poll(() => new URL(page.url()).pathname).toBe('/hotel/reservations/stay-301');
      expect(errors).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);
