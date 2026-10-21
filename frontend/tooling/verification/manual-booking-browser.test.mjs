import { cleanupAll } from './cleanup.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chooseCalendarYear } from './calendar-year-wheel-controls.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { recordClientReports } from './client-reports.mjs';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

/**
 * C06 drawer layout at one laptop size: every field label whole and inside the drawer, nothing scrolling sideways,
 * and the footer's primary action on screen without scrolling.
 */
async function drawerLayout(page, drawer, primary) {
  const layout = await drawer.evaluate((dialog) => {
    const frame = dialog.getBoundingClientRect();
    const clipped = [...dialog.querySelectorAll('label')]
      .filter((label) => label.textContent.trim())
      .filter((label) => {
        const box = label.getBoundingClientRect();
        return (
          label.scrollWidth > label.clientWidth + 1 ||
          box.width === 0 ||
          box.left < frame.left - 1 ||
          box.right > frame.right + 1
        );
      })
      .map((label) => label.textContent);
    const sideways = [...dialog.querySelectorAll('*')].filter(
      (element) =>
        ['auto', 'scroll'].includes(globalThis.getComputedStyle(element).overflowX) &&
        element.scrollWidth > element.clientWidth + 1,
    ).length;
    return { clipped, sideways, labels: dialog.querySelectorAll('label').length };
  });
  const button = await drawer.getByRole('button', { name: primary, exact: true }).boundingBox();
  const viewport = page.viewportSize();
  return {
    ...layout,
    footerVisible: !!button && button.y >= 0 && button.y + button.height <= viewport.height,
  };
}

it.runIf(process.env.FE_MANUAL_BOOKING_BROWSER_TEST === '1')(
  'Console creates a manual booking and ends check-in with a room reservation',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'vi-VN' });
      const errors = [],
        posts = [],
        unanswered = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const now = new Date().toISOString(),
        later = new Date(Date.now() + 172800000).toISOString();
      const permissionCodes = [
        'property.accommodation.read',
        'property.room_type.read',
        'property.room.read',
        'booking.booking.read',
        'booking.booking.create',
        'booking.booking.update',
        'booking.stay.check_in',
      ];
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
        permissionCodes,
      };
      const room = {
        id: 'booked-room',
        roomTypeId: 'type',
        roomId: null,
        roomCode: null,
        ratePlan: 'DAY',
        baseAmount: null,
        roomTotal: null,
        status: 'PENDING',
        reservationId: null,
        checkedInAt: null,
        checkedOutAt: null,
        occupants: [],
      };
      const booking = {
        id: 'booking',
        accommodationId: 'hotel',
        code: 'BK-MANUAL',
        status: 'CONFIRMED',
        source: 'DIRECT',
        booker: { guestId: 'guest', fullName: 'Nguyễn An', erased: false },
        checkIn: now,
        checkOut: later,
        voucherCode: null,
        holdExpiresAt: null,
        note: null,
        cancelReason: null,
        confirmedAt: now,
        checkedInAt: null,
        checkedOutAt: null,
        cancelledAt: null,
        noShowAt: null,
        createdBy: { type: 'STAFF', id: 'staff' },
        version: 1,
        createdAt: now,
        updatedAt: now,
        roomsTotal: null,
        rooms: [room, { ...room, id: 'second-room' }],
        folio: { folioId: 'folio', status: 'OPEN', total: 0, vat: 0, paid: 0, balance: 0 },
      };
      let created = false;
      let rejectBooking = false;
      let rejectDeparture = true;
      const creationKeys = [];
      let rejectedKey;
      let lostResponse = true;
      let vatPercent = 0;
      let offlineOnce = true;
      let delayedDone;
      let releaseDelayed;
      const quotes = [];
      const failures = {
        MISSING: ['PRICING_VOUCHER_NOT_FOUND', 'Không tìm thấy mã voucher.'],
        INACTIVE: ['PRICING_VOUCHER_INACTIVE', 'Voucher đang ngừng áp dụng.'],
        FUTURE: ['PRICING_VOUCHER_NOT_STARTED', 'Voucher chưa đến thời gian áp dụng.'],
        EXPIRED: ['PRICING_VOUCHER_EXPIRED', 'Voucher đã hết hạn.'],
        EMPTY: ['PRICING_VOUCHER_QUOTA_EXCEEDED', 'Voucher đã hết lượt sử dụng.'],
        MIN: ['PRICING_VOUCHER_MIN_SPEND', 'Tiền phòng chưa đạt giá trị tối thiểu'],
      };
      await page.route('**/api/**', async (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname;
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        if (path.endsWith('/refresh')) return json({ status: 'AUTHENTICATED', ...session });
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
            pmsProfileId: 'StayFlow',
            createdAt: now,
            updatedAt: now,
          });
        if (path.endsWith('/room-types'))
          return json({
            items: [
              {
                id: 'type',
                accommodationId: 'hotel',
                code: 'standard',
                name: 'Standard',
                isActive: true,
                standardAdult: 2,
                standardChildren: 1,
                maxAdult: 2,
                maxChildren: 1,
                createdAt: now,
                updatedAt: now,
              },
              {
                id: 'superior',
                accommodationId: 'hotel',
                code: 'superior',
                name: 'Superior',
                isActive: true,
                standardAdult: 2,
                standardChildren: 1,
                maxAdult: 2,
                maxChildren: 1,
                createdAt: now,
                updatedAt: now,
              },
            ],
            page: 0,
            size: 100,
            hasNext: false,
          });
        if (path.endsWith('/unassigned-rooms')) return json({ total: 0, items: [] });
        if (path.endsWith('/tape-chart'))
          return json({ from: now.slice(0, 10), to: later.slice(0, 10), rooms: [], unassigned: [] });
        if (path.endsWith('/quotes')) {
          const body = req.postDataJSON();
          quotes.push(body);
          if (body.rooms.some((room) => room.ratePlan === 'OVERNIGHT'))
            return json(
              {
                code: 'PRICING_OVERNIGHT_OUT_OF_WINDOW',
                message: 'Rejected',
                params: { startTime: '20:30', endTime: '09:30' },
              },
              400,
            );
          if (body.voucherCode === 'OFFLINE' && offlineOnce) {
            offlineOnce = false;
            return route.abort('failed');
          }
          if (failures[body.voucherCode])
            return json(
              { code: failures[body.voucherCode][0], message: 'Rejected', params: { minSpend: 1000000 } },
              409,
            );
          if (body.voucherCode === 'SLOW') {
            delayedDone = new Promise((done) => {
              releaseDelayed = done;
            });
            await delayedDone;
          }
          if (body.voucherCode === 'EXPIRED') return json({ code: 'PRICING_VOUCHER_EXPIRED', message: 'Expired' }, 409);
          const subtotal = body.rooms.length * 1000000;
          const discount = body.voucherCode ? 300000 : 0;
          return json({
            rooms: body.rooms.map((room) => ({
              ...room,
              nights: 1,
              hours: 0,
              baseAmount: 1000000,
              seasonPct: 0,
              roomTotal: 1000000,
              dates: [],
            })),
            nights: 1,
            hours: 0,
            subtotal,
            discount,
            total: subtotal - discount,
            vatPercent,
            vat: ((subtotal - discount) * vatPercent) / 100,
            totalWithVat: ((subtotal - discount) * (100 + vatPercent)) / 100,
            voucherCode: body.voucherCode ?? null,
          });
        }
        if (path.endsWith('/bookings') && req.method() === 'POST') {
          const body = req.postDataJSON();
          if (rejectDeparture) {
            rejectDeparture = false;
            return json(
              {
                code: 'BOOKING_INVALID_INPUT',
                params: { field: 'checkOut', reason: 'DAY_RATE_REQUIRES_LATER_DATE' },
                message: 'Rejected',
              },
              400,
            );
          }
          if (rejectBooking) {
            expect(body.voucherCode).toBe('CHAOXUAN');
            rejectedKey = req.headers()['idempotency-key'];
            return json({ code: 'PRICING_VOUCHER_QUOTA_EXCEEDED', message: 'Last slot taken' }, 409);
          }
          const key = req.headers()['idempotency-key'];
          expect(key).toBeTruthy();
          expect(key).not.toBe(rejectedKey);
          creationKeys.push(key);
          if (created) {
            expect(key).toBe(creationKeys[0]);
            return json(booking, 201);
          }
          posts.push({ path, body });
          await new Promise((done) => setTimeout(done, 200));
          created = true;
          booking.checkIn = body.checkIn;
          booking.checkOut = body.checkOut;
          if (lostResponse) {
            lostResponse = false;
            return route.abort('failed');
          }
          return json(booking, 201);
        }
        if (path.endsWith('/bookings'))
          return json({
            items: created ? [{ ...booking, bookerGuestId: 'guest', bookerName: 'Nguyễn An', roomCount: 1 }] : [],
            page: 0,
            size: 20,
            hasNext: false,
          });
        if (path.endsWith('/bookings/booking')) return json(booking);
        if (path.endsWith('/bookings/booking/folio'))
          return json({
            id: 'folio',
            bookingId: 'booking',
            status: 'OPEN',
            closedAt: null,
            subtotal: 0,
            vat: 0,
            total: 0,
            paid: 0,
            balance: 0,
            charges: [],
            payments: [],
            transfers: [],
            createdAt: now,
            updatedAt: now,
          });
        if (path.endsWith('/bookings/booking/folios')) return json({ mode: 'SHARED_STAY', folios: [] });
        if (path.endsWith('/availability'))
          return json({
            items: [
              {
                roomId: 'room-101',
                roomCode: '101',
                roomTypeId: 'type',
                statusCode: 'READY',
                available: true,
                reasons: [],
                businessStates: [],
              },
            ],
          });
        // On time: the early check-in quote (B34) asks no surcharge decision.
        if (path.endsWith('/early-check-in'))
          return json({
            applicable: true,
            tier: 'NONE',
            scheduledCheckIn: now,
            earlyMinutes: 0,
            amount: 0,
            autoApplyToFolio: false,
          });
        if (path.endsWith('/check-in')) {
          const body = req.postDataJSON();
          posts.push({ path, body });
          room.roomId = body.roomId;
          room.roomCode = '101';
          room.status = 'IN_HOUSE';
          room.reservationId = 'reservation-101';
          room.occupants = [
            {
              id: 'person',
              guestId: 'guest',
              fullName: body.people[0].fullName,
              ageGroup: 'ADULT',
              isPrimary: true,
              erased: false,
            },
          ];
          booking.status = 'CHECKED_IN';
          booking.folioLockedAt = now;
          return json(
            {
              booking,
              guestCredential: {
                accessToken: 'test',
                expiresAt: later,
                guestUrl: 'https://guest.example/#q=test',
                reservationId: 'reservation-101',
              },
            },
            201,
          );
        }
        unanswered.push(path);
        return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
      });
      const reports = await recordClientReports(page);
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/hotel/bookings`);
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByRole('button', { name: 'Tạo đặt phòng', exact: true }).click();
      await page.getByRole('dialog').getByRole('textbox', { name: 'Họ tên người đặt', exact: true }).waitFor();
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Lịch phòng', exact: true }).click();
      await page.getByRole('button', { name: 'Tạo đặt phòng', exact: true }).click();
      const drawer = page.getByRole('dialog');
      await drawer.getByRole('textbox', { name: 'Họ tên người đặt', exact: true }).waitFor();
      const directory = resolve('test-results/manual-booking-browser');
      await mkdir(directory, { recursive: true });
      // C06: grouped sections, labelled fields, dd/MM/yyyy dates, 24-hour times and the footer action at 1280 and 1440.
      for (const viewport of [
        { width: 1280, height: 720 },
        { width: 1440, height: 900 },
      ]) {
        await page.setViewportSize(viewport);
        await page.waitForTimeout(300);
        const layout = await drawerLayout(page, drawer, 'Tạo đặt phòng');
        expect(layout.clipped, `clipped labels at ${viewport.width}`).toEqual([]);
        expect(layout.sideways, `sideways scrolling at ${viewport.width}`).toBe(0);
        expect(layout.footerVisible, `footer action on screen at ${viewport.width}`).toBe(true);
        for (const section of ['Người đặt', 'Thời gian lưu trú', 'Phòng'])
          await drawer.getByRole('heading', { name: section, exact: true }).waitFor();
        for (const label of [
          'Họ tên người đặt',
          'Số điện thoại',
          'Email',
          'Giờ nhận phòng',
          'Giờ trả phòng',
          'Ghi chú',
        ])
          await drawer.getByRole('textbox', { name: label, exact: true }).waitFor();
        for (const label of ['Nguồn đặt', 'Hạng phòng', 'Gói giá'])
          await drawer.getByRole('combobox', { name: label, exact: true }).waitFor();
        for (const label of ['Ngày nhận phòng', 'Ngày trả phòng'])
          expect(await drawer.getByRole('button', { name: label, exact: true }).innerText()).toMatch(
            /^\d{2}\/\d{2}\/\d{4}$/,
          );
        for (const label of ['Giờ nhận phòng', 'Giờ trả phòng'])
          expect(await drawer.getByRole('textbox', { name: label, exact: true }).inputValue()).toMatch(
            /^([01]\d|2[0-3]):[0-5]\d$/,
          );
        await drawer.getByText('1 đêm', { exact: true }).waitFor();
        await page.screenshot({ path: resolve(directory, `console-new-booking-${viewport.width}.png`) });
      }
      await drawer.getByRole('textbox', { name: 'Họ tên người đặt', exact: true }).fill('Nguyễn An');
      await drawer.getByRole('textbox', { name: 'Số điện thoại', exact: true }).fill('0900000052');
      await drawer.getByRole('button', { name: 'Đóng', exact: true }).click();
      await page.getByText('Bỏ thông tin chưa lưu và đóng?', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      expect(await drawer.getByRole('textbox', { name: 'Họ tên người đặt', exact: true }).inputValue()).toBe(
        'Nguyễn An',
      );
      await drawer.getByRole('combobox', { name: 'Hạng phòng', exact: true }).click();
      await drawer.getByRole('option', { name: 'Standard', exact: true }).click();
      const voucherInput = drawer.getByRole('textbox', { name: 'Mã voucher', exact: true });
      const apply = drawer.getByRole('button', { name: 'Áp dụng', exact: true });
      const createButton = drawer.getByRole('button', { name: 'Tạo đặt phòng', exact: true });
      const waitEnabled = async () => {
        await expect.poll(() => createButton.isEnabled()).toBe(true);
      };
      const applyCode = async (code) => {
        await voucherInput.fill(code);
        await apply.click();
      };
      await waitEnabled();
      await createButton.click();
      await drawer
        .getByText(
          'Gói theo ngày yêu cầu ngày trả phòng sau ngày nhận phòng. Hãy đổi ngày trả hoặc chọn gói theo giờ.',
          { exact: true },
        )
        .waitFor();
      const departure = drawer.getByRole('button', { name: 'Ngày trả phòng', exact: true });
      await expect.poll(() => departure.evaluate((node) => node === globalThis.document.activeElement)).toBe(true);
      await drawer.getByRole('textbox', { name: 'Giờ trả phòng', exact: true }).fill('12:15');
      await drawer.getByRole('textbox', { name: 'Giờ trả phòng', exact: true }).press('Tab');
      await drawer.getByRole('combobox', { name: 'Gói giá', exact: true }).click();
      await drawer.getByRole('option', { name: 'Qua đêm', exact: true }).click();
      await waitEnabled();
      await createButton.click();
      await drawer
        .getByText(
          'Giá qua đêm chỉ áp dụng một đêm, nhận từ 20:30 và trả trước 09:30 hôm sau. Hãy chọn giá theo ngày.',
          { exact: true },
        )
        .waitFor();
      const stay = drawer.locator('[role="group"][aria-invalid="true"]');
      await expect.poll(() => stay.evaluate((node) => node === globalThis.document.activeElement)).toBe(true);
      const stayError = stay.getByText(
        'Giá qua đêm chỉ áp dụng một đêm, nhận từ 20:30 và trả trước 09:30 hôm sau. Hãy chọn giá theo ngày.',
        { exact: true },
      );
      const departureTime = await drawer.getByRole('textbox', { name: 'Giờ trả phòng', exact: true }).boundingBox();
      const errorBox = await stayError.boundingBox();
      const sourceBox = await drawer.locator('label').filter({ hasText: 'Nguồn đặt' }).boundingBox();
      expect(errorBox.y).toBeGreaterThanOrEqual(departureTime.y + departureTime.height);
      expect(errorBox.y + errorBox.height).toBeLessThanOrEqual(sourceBox.y);
      expect(created).toBe(false);
      await drawer.getByRole('combobox', { name: 'Gói giá', exact: true }).click();
      await drawer.getByRole('option', { name: 'Theo ngày', exact: true }).click();
      await waitEnabled();
      expect(await stay.count()).toBe(0);
      // Blank/whitespace codes are omitted; never require a voucher for ordinary bookings.
      await voucherInput.fill('   ');
      // D1: applying a blank code is pressable and asks for a code under the field instead of a locked button.
      await apply.click();
      await drawer.getByText('Nhập mã voucher để áp dụng.', { exact: true }).waitFor();
      expect(await createButton.isEnabled()).toBe(true);
      await drawer.getByRole('button', { name: 'Bỏ mã', exact: true }).click();
      for (const [code, [, text]] of Object.entries(failures)) {
        await applyCode(code);
        await drawer.getByText(text, { exact: code !== 'MIN' }).waitFor();
        expect(await createButton.isDisabled()).toBe(true);
        expect(await drawer.getByText('Tổng thanh toán', { exact: true }).count()).toBe(0);
      }
      await applyCode('OFFLINE');
      await drawer.getByText('Không kết nối được máy chủ. Vui lòng thử lại.', { exact: true }).waitFor();
      expect(await createButton.isDisabled()).toBe(true);
      await drawer.getByRole('button', { name: 'Thử lại', exact: true }).click();
      await drawer.getByText('Voucher OFFLINE', { exact: true }).waitFor();
      await waitEnabled();
      await applyCode('SLOW');
      await expect.poll(() => !!releaseDelayed).toBe(true);
      expect(await createButton.isDisabled()).toBe(true);
      expect(await apply.isDisabled()).toBe(true);
      // Switch codes while the old HTTP request is held, then let its response arrive last.
      await applyCode(' chaoxuan ');
      await drawer.getByText('Voucher CHAOXUAN', { exact: true }).waitFor();
      releaseDelayed();
      await page.waitForTimeout(150);
      expect(await drawer.getByText('Voucher SLOW', { exact: true }).count()).toBe(0);
      await waitEnabled();
      await voucherInput.fill('changed-but-not-applied');
      // D1: an unapplied code no longer locks Create; a press explains it under the voucher field and sends nothing.
      expect(await createButton.isEnabled()).toBe(true);
      await createButton.click();
      await drawer
        .getByText('Bấm Áp dụng để kiểm tra mã hoặc Bỏ mã để tiếp tục không dùng voucher.', { exact: true })
        .waitFor();
      expect(created).toBe(false);
      await voucherInput.fill('chaoxuan');
      await waitEnabled();
      // Re-apply same code must refetch rather than trusting a cached success.
      const before = quotes.length;
      vatPercent = 8;
      await apply.click();
      await drawer.getByText(/756[.,]000/).waitFor();
      expect(quotes.length).toBeGreaterThan(before);
      await drawer.getByText('VAT 8%', { exact: true }).waitFor();
      // Date/time and rate-plan changes send a new quote with the code preserved.
      const oldCount = quotes.length;
      await drawer.getByRole('textbox', { name: 'Giờ trả phòng', exact: true }).fill('13:15');
      await drawer.getByRole('textbox', { name: 'Giờ trả phòng', exact: true }).press('Tab');
      await expect.poll(() => quotes.length).toBeGreaterThan(oldCount);
      expect(quotes.at(-1).voucherCode).toBe('CHAOXUAN');
      expect(quotes.at(-1).checkOut).not.toBe(quotes[0].checkOut);
      await drawer.getByRole('combobox', { name: 'Gói giá', exact: true }).click();
      await drawer.getByRole('option', { name: 'Theo giờ', exact: true }).click();
      await expect.poll(() => quotes.at(-1).rooms[0].ratePlan).toBe('HOUR');
      await waitEnabled();
      await drawer.getByRole('combobox', { name: 'Gói giá', exact: true }).click();
      await drawer.getByRole('option', { name: 'Theo ngày', exact: true }).click();
      await waitEnabled();
      await drawer.getByRole('button', { name: 'Thêm phòng', exact: true }).click();
      // D1: a room line without a type no longer locks Create; the press already made its problem visible.
      expect(await createButton.isEnabled()).toBe(true);
      await drawer.getByText('Chọn hạng phòng cho từng phòng.', { exact: true }).waitFor();
      expect(await drawer.getByText('Voucher CHAOXUAN', { exact: true }).count()).toBe(0);
      await drawer.getByRole('combobox', { name: 'Hạng phòng', exact: true }).last().click();
      await drawer.getByRole('option', { name: 'Standard', exact: true }).click();
      await drawer.getByText(/1[.,]836[.,]000/).waitFor();
      await drawer.getByRole('button', { name: 'Xóa phòng', exact: true }).last().click();
      await drawer.getByText(/756[.,]000/).waitFor();
      // Removing a middle room line removes that line; the lines after it keep their own selections.
      const roomTypes = drawer.getByRole('combobox', { name: 'Hạng phòng', exact: true });
      const pickRoomType = async (index, name) => {
        await roomTypes.nth(index).click();
        await drawer.getByRole('option', { name, exact: true }).click();
      };
      await drawer.getByRole('button', { name: 'Thêm phòng', exact: true }).click();
      await drawer.getByRole('button', { name: 'Thêm phòng', exact: true }).click();
      await pickRoomType(1, 'Superior');
      await pickRoomType(2, 'Standard');
      await expect.poll(() => quotes.at(-1).rooms.map((room) => room.roomTypeId)).toEqual(['type', 'superior', 'type']);
      await drawer.getByRole('button', { name: 'Xóa phòng', exact: true }).nth(1).click();
      // The two remaining Standard lines reuse the earlier two-room quote.
      await expect.poll(() => roomTypes.allInnerTexts()).toEqual(['Standard', 'Standard']);
      await drawer.getByText(/1[.,]836[.,]000/).waitFor();
      expect(await drawer.getByText(/^Phòng \d+$/).count()).toBe(0);
      await drawer.getByRole('button', { name: 'Xóa phòng', exact: true }).last().click();
      expect(await drawer.getByRole('button', { name: 'Xóa phòng', exact: true }).isDisabled()).toBe(true);
      await drawer.getByText(/756[.,]000/).waitFor();
      await waitEnabled();
      // The calendar and price query share the same stay instants; selecting another day must reprice.
      const dateCount = quotes.length;
      const oldDate = quotes.at(-1).checkOut;
      await drawer.getByRole('button', { name: 'Ngày trả phòng', exact: true }).click();
      const nextDate = new Date(oldDate);
      nextDate.setUTCDate(nextDate.getUTCDate() + 1);
      await page
        .getByRole('button', {
          name: new RegExp(
            ', ' +
              nextDate.getUTCDate() +
              ' tháng ' +
              (nextDate.getUTCMonth() + 1) +
              ', ' +
              nextDate.getUTCFullYear() +
              '$',
          ),
        })
        .click();
      await expect.poll(() => quotes.length).toBeGreaterThan(dateCount);
      expect(quotes.at(-1).checkOut).not.toBe(oldDate);
      expect(quotes.at(-1).voucherCode).toBe('CHAOXUAN');
      await waitEnabled();
      // Save can still lose the last redemption slot. The drawer must stay open and show the reason.
      rejectBooking = true;
      await createButton.click();
      await drawer.getByText('Voucher đã hết lượt sử dụng.', { exact: true }).waitFor();
      expect(created).toBe(false);
      rejectBooking = false;
      await drawer.getByRole('button', { name: 'Bỏ mã', exact: true }).click();
      await waitEnabled();
      expect(await voucherInput.inputValue()).toBe('');
      expect(await drawer.getByText('Voucher CHAOXUAN', { exact: true }).count()).toBe(0);
      expect(await drawer.getByRole('textbox', { name: 'Tìm khách đã có', exact: true }).count()).toBe(0);
      // An OTA booking arrives with names only: a blank phone is left out, the name alone is enough.
      await drawer.getByRole('textbox', { name: 'Số điện thoại', exact: true }).fill('   ');
      await waitEnabled();
      await drawer.getByRole('checkbox', { name: 'Đặt hộ người khác', exact: true }).click();
      // D1: the missing guest name is explained under its field on press; nothing is sent.
      await drawer.getByRole('textbox', { name: 'Họ tên', exact: true }).fill('  ');
      expect(await drawer.getByRole('button', { name: 'Tạo đặt phòng', exact: true }).isEnabled()).toBe(true);
      await drawer.getByRole('button', { name: 'Tạo đặt phòng', exact: true }).click();
      await drawer.getByText('Nhập họ tên người lưu trú.', { exact: true }).waitFor();
      expect(created).toBe(false);
      await drawer.getByRole('textbox', { name: 'Họ tên', exact: true }).fill('Trần Bình');
      await waitEnabled();
      await page.screenshot({ path: resolve(directory, 'console-booking-on-behalf-1440.png') });
      await drawer.getByRole('button', { name: 'Tạo đặt phòng', exact: true }).dblclick();
      await drawer.getByText('Không kết nối được máy chủ. Vui lòng thử lại.', { exact: true }).waitFor();
      expect(creationKeys).toHaveLength(1);
      // Retry the lost successful response without changing the key or creating a second booking.
      await drawer.getByRole('button', { name: 'Thử lại', exact: true }).click();
      await page.getByRole('button', { name: 'Nhận phòng thủ công', exact: true }).waitFor();
      expect(creationKeys).toHaveLength(2);
      expect(new Set(creationKeys).size).toBe(1);
      expect(posts.filter((post) => post.path.endsWith('/bookings'))).toHaveLength(1);
      expect(posts.find((post) => post.path.endsWith('/bookings')).body).not.toHaveProperty('voucherCode');
      await page.getByRole('button', { name: 'Nhận phòng thủ công', exact: true }).click();
      await drawer
        .getByRole('radiogroup', { name: 'Phòng trong đặt phòng', exact: true })
        .getByRole('radio')
        .first()
        .click();
      await drawer.getByRole('radio', { name: '101', exact: true }).click();
      await drawer.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      // The booking already names the guest, so the form opens on them.
      expect(await drawer.getByRole('textbox', { name: 'Họ và tên', exact: true }).inputValue()).toBe('Nguyễn An');
      // The birth date is picked on the calendar: the year first, then a day of that month.
      await drawer.getByRole('button', { name: 'Ngày sinh', exact: true }).click();
      await chooseCalendarYear(page, 1990);
      await drawer.getByRole('button', { name: /, 15 tháng \d+, 1990$/ }).click();
      expect(await drawer.getByRole('button', { name: 'Ngày sinh', exact: true }).innerText()).toMatch(
        /^15\/\d{2}\/1990$/,
      );
      // The nationality is a country picked by name (common ones first), stored as its ISO code.
      const nationality = drawer.getByRole('combobox', { name: 'Quốc tịch', exact: true });
      expect(await nationality.innerText()).toBe('Việt Nam');
      await nationality.click();
      expect(await page.getByRole('option').nth(1).innerText()).toBe('Hàn Quốc');
      await page.getByRole('option', { name: 'Việt Nam', exact: true }).click();
      // A Vietnamese citizen shows a CCCD by default and may pick a passport instead (CI-03).
      expect(await drawer.getByRole('combobox', { name: 'Loại giấy tờ', exact: true }).innerText()).toBe('CCCD');
      await drawer.getByRole('combobox', { name: 'Lý do lưu trú', exact: true }).click();
      await page.getByRole('option', { name: 'Công tác', exact: true }).click();
      await drawer.getByRole('combobox', { name: 'Giới tính', exact: true }).click();
      await page.getByRole('option', { name: 'Nữ', exact: true }).click();
      await drawer.getByRole('textbox', { name: 'Số giấy tờ', exact: true }).fill('001190123456');
      await drawer.getByRole('textbox', { name: 'Địa chỉ', exact: true }).fill('12 Tran Phu, Da Nang');
      const checkInLayout = await drawerLayout(page, drawer, 'Tiếp tục');
      expect(checkInLayout.clipped, 'clipped check-in labels').toEqual([]);
      expect(checkInLayout.sideways, 'sideways scrolling in check-in').toBe(0);
      expect(checkInLayout.footerVisible, 'check-in footer action on screen').toBe(true);
      await page.screenshot({ path: resolve(directory, 'console-manual-check-in-1440.png') });
      await drawer.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await drawer.getByRole('heading', { name: 'Tiền của khách', exact: true }).waitFor();
      // Two rooms, nothing declared: the desk picks, and a press without a pick explains itself and sends nothing.
      const way = drawer.getByRole('combobox', { name: 'Cách thanh toán của đoàn', exact: true });
      expect(await way.innerText(), 'nothing is preselected').toContain('Chọn cách thanh toán');
      await drawer.getByRole('button', { name: 'Giao phòng 101', exact: true }).click();
      await drawer.getByText('Vui lòng chọn một mục.', { exact: true }).waitFor();
      expect(posts.filter((post) => post.path.endsWith('/check-in'))).toHaveLength(0);
      await page.screenshot({ path: resolve(directory, 'console-group-payment-refused-1440.png') });
      await way.click();
      await page.getByRole('option', { name: /^Trả chung - lưu trú/ }).click();
      await drawer.getByRole('button', { name: 'Giao phòng 101', exact: true }).click();
      await page.getByText('Đã giao phòng 101', { exact: true }).waitFor();
      await page.getByRole('img', { name: 'Mã QR truy cập dịch vụ lưu trú', exact: true }).waitFor();
      // Validate the complete manual-arrival contract, including the person's visit purpose.
      expect(posts[0].body).toEqual({
        checkIn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/),
        checkOut: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/),
        source: 'DIRECT',
        status: 'CONFIRMED',
        rooms: [{ roomTypeId: 'type', ratePlan: 'DAY' }],
        booker: { fullName: 'Nguyễn An' },
        bookingForOther: true,
        stayingGuest: { fullName: 'Trần Bình' },
      });
      expect(Date.parse(posts[0].body.checkOut) - Date.parse(posts[0].body.checkIn)).toBeGreaterThan(0);
      expect(posts[0].body.booker.fullName).toBe('Nguyễn An');
      expect(posts[1].body.people).toMatchObject([
        {
          fullName: 'Nguyễn An',
          dateOfBirth: expect.stringMatching(/^1990-\d{2}-15$/),
          nationality: 'VN',
          documentType: 'cccd',
          stayPurpose: 'business',
          gender: 'female',
          ageGroup: 'ADULT',
        },
      ]);
      expect(posts[1].body.roomId).toBe('room-101');
      expect(posts[1].body.checkinGroupCode).toBeUndefined();
      expect(posts[1].body.paymentMode).toBe('SHARED_STAY');
      await drawer.getByRole('button', { name: 'Nhận phòng tiếp', exact: true }).click();
      await drawer.getByRole('heading', { name: 'Khách sẽ ở phòng nào?', exact: true }).waitFor();
      // The next room is a new form: nothing was pressed on it yet, so it opens without errors.
      expect(await drawer.getByText('Chọn một phòng đang sẵn sàng để tiếp tục.', { exact: true }).count()).toBe(0);
      expect(errors).toEqual([]);
      // Every read the drawers make is answered, so no error toast hides behind a passing flow.
      expect(unanswered).toEqual([]);
      // The lost quote and the lost booking are the only failures the app counts.
      await expect.poll(() => [...new Set(reports)]).toEqual(['network']);
      await page.screenshot({ path: resolve(directory, 'console-reservation-created.png') });
      permissionCodes.splice(permissionCodes.indexOf('booking.booking.create'), 1);
      permissionCodes.splice(permissionCodes.indexOf('booking.stay.check_in'), 1);
      await page.reload();
      await page.getByRole('button', { name: 'Lịch phòng', exact: true }).waitFor();
      expect(await page.getByRole('button', { name: 'Tạo đặt phòng', exact: true }).count()).toBe(0);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);
