import { cleanupAll } from './cleanup.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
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

it.runIf(process.env.FE_BOOKING_EDIT_CONSOLE_BROWSER_TEST === '1')(
  'Console previews paid room upgrades and downgrades before confirming booking changes',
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
      let pmsProfileId = 'StayFlow';
      const permissionCodes = [
        'property.accommodation.read',
        'property.room_type.read',
        'property.room.read',
        'booking.booking.read',
        'booking.booking.create',
        'booking.booking.update',
        'billing.folio.read',
        'billing.payment.create',
        'billing.payment.refund',
        'guest.guest.read',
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
        roomId: 'room-101',
        roomCode: '101',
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
        booker: { guestId: 'guest', fullName: 'Nguyễn An', phone: '0900000052', erased: false },
        bookingForOther: false,
        stayingGuest: { guestId: 'guest', fullName: 'Nguyễn An', phone: '0900000052', erased: false },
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
        roomsTotal: 2000000,
        rooms: [room],
        folio: { folioId: 'folio', status: 'OPEN', total: 2000000, vat: 0, paid: 2000000, balance: 0 },
      };
      let created = true;
      let lastPreview = null;
      const quotes = [];
      let rejectNextUpdate = false;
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
            pmsProfileId,
            createdAt: now,
            updatedAt: now,
          });
        const currentFolio = () => ({
          id: 'folio',
          bookingId: 'booking',
          status: 'OPEN',
          closedAt: null,
          subtotal: booking.folio.total,
          ...booking.folio,
          charges: [],
          payments: [],
          transfers: [],
          createdAt: now,
          updatedAt: now,
        });
        if (path.endsWith('/bookings/booking/folio')) return json(currentFolio());
        if (path.endsWith('/bookings/booking/folios'))
          return json({
            mode: 'SHARED_ALL',
            folios: [{ folio: currentFolio(), rooms: [{ reservationId: 'stay', kinds: ['STAY', 'SERVICE'] }] }],
          });
        if (path.endsWith('/reservations/stay/qr'))
          return json({
            accessToken: 'fixture-only',
            expiresAt: booking.checkOut,
            guestUrl: 'https://guest.example/#fixture-only',
            reservationId: 'stay',
          });
        if (path.endsWith('/quotes')) {
          // The price card of the shared form: the booking's own id lets the backend price it as that booking.
          const body = req.postDataJSON();
          quotes.push(body);
          const subtotal = body.rooms.length * 1000000;
          return json({
            rooms: body.rooms.map((line) => ({
              ...line,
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
            discount: 0,
            total: subtotal,
            vatPercent: 0,
            vat: 0,
            totalWithVat: subtotal,
            voucherCode: body.voucherCode ?? null,
          });
        }
        if (path.endsWith('/preview-update')) {
          const body = req.postDataJSON();
          posts.push({ path, body });
          const proposedTotal =
            body.rooms?.[0].roomTypeId === 'premium'
              ? 3000000
              : body.rooms?.[0].roomTypeId === 'basic'
                ? 1500000
                : booking.folio.total;
          lastPreview = {
            version: booking.version,
            currentTotal: booking.folio.total,
            proposedTotal,
            paid: 2000000,
            balance: proposedTotal - 2000000,
            vat: 0,
            confirmationToken: 'fixture-preview-' + booking.version,
          };
          return json(lastPreview);
        }
        if (path.endsWith('/bookings/booking') && req.method() === 'PATCH') {
          const body = req.postDataJSON();
          posts.push({ path, body });
          if (booking.status !== 'CHECKED_IN') expect(body.confirmationToken).toBe(lastPreview.confirmationToken);
          if (rejectNextUpdate) {
            rejectNextUpdate = false;
            return json(
              { code: 'BOOKING_PRICE_CHANGED', message: 'Giá đã thay đổi. Kiểm tra lại trước khi lưu.' },
              409,
            );
          }
          booking.version += 1;
          if (body.rooms)
            booking.rooms = body.rooms.map((next) => ({
              ...room,
              ...next,
              id: next.bookingRoomId,
              roomId: next.roomId ?? null,
              roomCode: null,
            }));
          booking.folio.total = lastPreview.proposedTotal;
          booking.folio.balance = lastPreview.balance;
          booking.note = body.note ?? booking.note;
          booking.checkOut = body.checkOut ?? booking.checkOut;
          return json(booking);
        }
        if (path.endsWith('/room-types'))
          return json({
            items: ['type', 'premium', 'basic'].map((id) => ({
              id,
              accommodationId: 'hotel',
              code: id,
              name: id === 'premium' ? 'Thượng hạng' : id === 'basic' ? 'Tiêu chuẩn' : 'Deluxe',
              isActive: true,
              standardAdult: 2,
              standardChildren: 1,
              maxAdult: 2,
              maxChildren: 1,
              createdAt: now,
              updatedAt: now,
            })),
            page: 0,
            size: 100,
            hasNext: false,
          });
        if (path.endsWith('/unassigned-rooms')) return json({ total: 0, items: [] });
        if (path.endsWith('/tape-chart'))
          return json({ from: now.slice(0, 10), to: later.slice(0, 10), rooms: [], unassigned: [] });
        if (path.endsWith('/bookings') && req.method() === 'POST') {
          const body = req.postDataJSON();
          posts.push({ path, body });
          created = true;
          booking.checkIn = body.checkIn;
          booking.checkOut = body.checkOut;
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
        if (path.endsWith('/rooms/booked-room/early-check-in'))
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
          booking.rooms[0].status = 'IN_HOUSE';
          booking.rooms[0].reservationId = 'stay';
          permissionCodes.push('reservation.qr.generate');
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
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/hotel/bookings`);
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByText('BK-MANUAL', { exact: true }).click();
      await page.getByRole('button', { name: 'Sửa đặt phòng', exact: true }).click();
      const drawer = page.getByRole('dialog');
      const directory = resolve('test-results/booking-edit-console-browser');
      await mkdir(directory, { recursive: true });
      await page.setViewportSize({ width: 1440, height: 900 });
      await drawer.getByText('Nguyễn An', { exact: true }).waitFor();
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '01-edit-prefilled.png') });
      const layout = await drawerLayout(page, drawer, 'Xem thay đổi');
      expect(layout.clipped).toEqual([]);
      expect(layout.sideways).toBe(0);
      expect(layout.footerVisible).toBe(true);
      // One form body with the new-booking form: same sections in the same order, the saved booking filled in.
      const sections = ['Người đặt', 'Thời gian lưu trú', 'Phòng', 'Thông tin giá'];
      const heads = await drawer.getByRole('heading').allInnerTexts();
      expect(sections.map((title) => heads.indexOf(title))).toEqual(
        sections.map((title) => heads.indexOf(title)).sort((a, b) => a - b),
      );
      for (const title of sections) expect(heads).toContain(title);
      await drawer.getByText('BK-MANUAL', { exact: true }).waitFor();
      await drawer.getByText('Khách đã có', { exact: true }).waitFor();
      await drawer.getByRole('button', { name: 'Nhập khách mới', exact: true }).waitFor();
      await drawer.getByText('Chỉ đổi người trong đặt phòng này; hồ sơ khách đã lưu không thay đổi.').waitFor();
      for (const gone of ['Thêm phòng', 'Xóa phòng', 'Đổi người', 'Tìm khách đã có'])
        expect(await drawer.getByRole('button', { name: gone, exact: true }).count()).toBe(0);
      expect(await drawer.getByText('Người đặt cũng lưu trú', { exact: true }).count()).toBe(0);
      // Reverting a room type must restore the physical assignment, even if another priced field changes.
      await drawer.getByRole('combobox', { name: 'Hạng phòng', exact: true }).click();
      await page.getByRole('option', { name: 'Thượng hạng', exact: true }).click();
      await drawer.getByRole('combobox', { name: 'Hạng phòng', exact: true }).click();
      await page.getByRole('option', { name: 'Deluxe', exact: true }).click();
      await drawer.getByRole('combobox', { name: 'Gói giá', exact: true }).click();
      await page.getByRole('option', { name: 'Theo giờ', exact: true }).click();
      await expect.poll(() => quotes.length).toBeGreaterThan(0);
      expect(quotes.every((quote) => quote.bookingId === 'booking')).toBe(true);
      await drawer.getByRole('button', { name: 'Xem thay đổi', exact: true }).click();
      await drawer.getByText('Kiểm tra thay đổi', { exact: true }).waitFor();
      expect(posts.at(-1).body.rooms[0].roomId).toBe('room-101');
      await drawer.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      await drawer.getByRole('combobox', { name: 'Gói giá', exact: true }).click();
      await page.getByRole('option', { name: 'Theo ngày', exact: true }).click();
      await drawer.getByRole('textbox', { name: 'Ghi chú', exact: true }).fill('Bản nháp khi giá thay đổi');
      for (const [type, expected, filename] of [
        ['Thượng hạng', 1000000, '02-upgrade-review.png'],
        ['Tiêu chuẩn', -500000, '03-downgrade-review.png'],
      ]) {
        await drawer.getByRole('combobox', { name: 'Hạng phòng', exact: true }).click();
        await page.getByRole('option', { name: type, exact: true }).click();
        await drawer.getByRole('button', { name: 'Xem thay đổi', exact: true }).click();
        await drawer.getByText('Kiểm tra thay đổi', { exact: true }).waitFor();
        expect(lastPreview.balance).toBe(expected);
        expect(posts.filter((item) => !item.path.endsWith('/preview-update'))).toHaveLength(expected > 0 ? 0 : 2);
        await drawer.getByText(expected < 0 ? 'Khoản dư cần xử lý' : 'Cần thu thêm', { exact: true }).waitFor();
        await page.screenshot({ animations: 'disabled', path: resolve(directory, filename) });
        await drawer.screenshot({
          animations: 'disabled',
          path: resolve(directory, filename.replace('.png', '-panel.png')),
        });
        if (expected > 0) {
          rejectNextUpdate = true;
          const previewCount = posts.filter((item) => item.path.endsWith('/preview-update')).length;
          await drawer.getByRole('button', { name: 'Xác nhận lưu thay đổi', exact: true }).click();
          await drawer.getByRole('button', { name: 'Xem thay đổi', exact: true }).waitFor();
          expect(await drawer.getByRole('textbox', { name: 'Ghi chú', exact: true }).inputValue()).toBe(
            'Bản nháp khi giá thay đổi',
          );
          expect(await drawer.getByRole('button', { name: 'Xác nhận lưu thay đổi', exact: true }).count()).toBe(0);
          expect(booking.version).toBe(1);
          await drawer.getByRole('button', { name: 'Xem thay đổi', exact: true }).click();
          await drawer.getByText('Kiểm tra thay đổi', { exact: true }).waitFor();
          expect(posts.filter((item) => item.path.endsWith('/preview-update'))).toHaveLength(previewCount + 1);
          expect(posts.at(-1).body.note).toBe('Bản nháp khi giá thay đổi');
          expect(posts.at(-1).body.rooms[0].roomTypeId).toBe('premium');
          await page.screenshot({ animations: 'disabled', path: resolve(directory, '02-stale-preview-retained.png') });
        }
        await drawer.getByRole('button', { name: 'Xác nhận lưu thay đổi', exact: true }).click();
        await drawer.getByText('Đã cập nhật đặt phòng', { exact: true }).waitFor();
        await drawer.getByRole('button', { name: expected < 0 ? 'Hoàn tiền' : 'Thu thêm', exact: true }).waitFor();
        expect(posts.some((item) => item.path.endsWith('/payments') || item.path.endsWith('/refunds'))).toBe(false);
        await drawer.getByRole('button', { name: 'Xong', exact: true }).click();
        await page.getByRole('button', { name: 'Sửa đặt phòng', exact: true }).click();
      }
      // Notes alone must not silently reprice the existing stay.
      await drawer.getByRole('textbox', { name: 'Ghi chú', exact: true }).fill('Khách đến muộn');
      await drawer.getByRole('button', { name: 'Đóng', exact: true }).click();
      await page.getByText('Bỏ thông tin chưa lưu và đóng?', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      await drawer.getByRole('button', { name: 'Xem thay đổi', exact: true }).click();
      await drawer.getByText('Kiểm tra thay đổi', { exact: true }).waitFor();
      const notePreview = posts.at(-1).body;
      expect(notePreview).toEqual({ version: booking.version, note: 'Khách đến muộn' });
      expect(notePreview.rooms).toBeUndefined();
      expect(notePreview.checkIn).toBeUndefined();
      expect(notePreview.checkOut).toBeUndefined();
      await drawer.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      await drawer.getByRole('checkbox', { name: 'Đặt hộ người khác', exact: true }).click();
      // D1: Review is enabled with the new guest still blank; a press explains it under the guest fields.
      await drawer.getByRole('button', { name: 'Xem thay đổi', exact: true }).click();
      await drawer.getByText('Nhập họ tên người lưu trú.', { exact: true }).waitFor();
      await drawer.getByRole('textbox', { name: 'Họ tên', exact: true }).fill('Trần Bình');
      await drawer.getByRole('textbox', { name: 'Số điện thoại', exact: true }).fill('0900000053');
      await drawer.getByRole('button', { name: 'Xem thay đổi', exact: true }).click();
      await drawer.getByText('Kiểm tra thay đổi', { exact: true }).waitFor();
      expect(posts.at(-1).body).toMatchObject({
        bookingForOther: true,
        stayingGuest: { fullName: 'Trần Bình', phone: '0900000053' },
      });
      expect(posts.at(-1).body.bookerGuestId).toBeUndefined();
      expect(posts.at(-1).body.rooms).toBeUndefined();
      await drawer.getByRole('button', { name: 'Đóng', exact: true }).click();
      await page.getByRole('button', { name: 'Bỏ bản nháp', exact: true }).click();
      // Before arrival the price is checked from the invoice: without the right to read it nothing is previewed.
      permissionCodes.splice(permissionCodes.indexOf('billing.folio.read'), 1);
      await page.reload();
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByText('BK-MANUAL', { exact: true }).click();
      await page.getByRole('button', { name: 'Sửa đặt phòng', exact: true }).click();
      await drawer.getByText('Cần quyền xem hóa đơn để kiểm tra giá trước khi sửa đặt phòng.').waitFor();
      await drawer.getByRole('textbox', { name: 'Ghi chú', exact: true }).fill('Không có quyền xem hóa đơn');
      await drawer.getByText('Đặt phòng đã thay đổi hoặc bạn không có quyền thực hiện thao tác này.').waitFor();
      expect(await drawer.getByRole('button', { name: 'Xem thay đổi', exact: true }).isDisabled()).toBe(true);
      await drawer.getByRole('button', { name: 'Đóng', exact: true }).click();
      await page.getByRole('button', { name: 'Bỏ bản nháp', exact: true }).click();
      // In-house note changes retain the established direct update route, with an explicit confirmation.
      booking.status = 'CHECKED_IN';
      booking.rooms[0].status = 'IN_HOUSE';
      booking.rooms[0].reservationId = 'stay';
      permissionCodes.push('reservation.qr.generate', 'reservation.reservation.read');
      await page.reload();
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByText('BK-MANUAL', { exact: true }).click();
      await page.getByRole('button', { name: 'Sửa đặt phòng', exact: true }).click();
      // The stays of a native hotel are managed in their own screen: only that link and the note are left.
      await drawer.getByText('Quản lý lưu trú', { exact: true }).waitFor();
      // One link per room in the stay, named by its room, or by its type while no room is assigned.
      await drawer.getByRole('button', { name: 'Tiêu chuẩn', exact: true }).waitFor();
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '06-edit-checked-in-native.png') });
      for (const title of ['Người đặt', 'Thời gian lưu trú', 'Phòng', 'Thông tin giá'])
        expect(await drawer.getByRole('heading', { name: title, exact: true }).count()).toBe(0);
      expect(await drawer.getByRole('combobox', { name: 'Hạng phòng', exact: true }).count()).toBe(0);
      await drawer.getByRole('textbox', { name: 'Ghi chú', exact: true }).fill('Khách đang ở, yêu cầu yên tĩnh');
      const previewCount = posts.filter((item) => item.path.endsWith('/preview-update')).length;
      await drawer.getByRole('button', { name: 'Xem thay đổi', exact: true }).click();
      await drawer.getByRole('button', { name: 'Xác nhận lưu thay đổi', exact: true }).click();
      await drawer.getByText('Đã cập nhật đặt phòng', { exact: true }).waitFor();
      expect(posts.filter((item) => item.path.endsWith('/preview-update')).length).toBe(previewCount);
      expect(posts.at(-1).body).toEqual({ version: booking.version - 1, note: 'Khách đang ở, yêu cầu yên tĩnh' });
      expect(await drawer.getByRole('button', { name: 'Thu thêm', exact: true }).count()).toBe(0);
      await drawer.getByRole('button', { name: 'Xong', exact: true }).click();
      // The established booking-wide extension/QR route belongs only to a known external PMS.
      pmsProfileId = 'EXTERNAL';
      await page.reload();
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByText('BK-MANUAL', { exact: true }).click();
      await page.getByRole('button', { name: 'Sửa đặt phòng', exact: true }).click();
      await drawer.getByText('Khách đã nhận phòng: chỉ gia hạn trả phòng và sửa ghi chú.', { exact: true }).waitFor();
      for (const hidden of ['Họ tên người đặt', 'Ngày nhận phòng', 'Nguồn đặt', 'Mã voucher', 'Hạng phòng'])
        expect(await drawer.getByText(hidden, { exact: true }).count()).toBe(0);
      expect(await drawer.getByRole('button', { name: 'Quản lý lưu trú', exact: true }).count()).toBe(0);
      await drawer.getByRole('textbox', { name: 'Giờ trả phòng', exact: true }).fill('23:59');
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '07-edit-checked-in.png') });
      await drawer.getByRole('button', { name: 'Xem thay đổi', exact: true }).click();
      await drawer.getByRole('button', { name: 'Xác nhận lưu thay đổi', exact: true }).click();
      await drawer.getByText('QR mới sau gia hạn', { exact: true }).waitFor();
      expect(Object.keys(posts.at(-1).body).sort()).toEqual(['checkOut', 'version']);
      await drawer.getByRole('button', { name: 'Tạo QR mới', exact: true }).click();
      await drawer.getByRole('img', { name: 'Mã QR truy cập dịch vụ lưu trú', exact: true }).waitFor();
      // App preference overrides the browser's vi-VN locale; booking codes/customer data are not translated.
      booking.status = 'CONFIRMED';
      booking.rooms[0].status = 'PENDING';
      permissionCodes.push('billing.folio.read');
      for (const copy of [
        {
          locale: 'en',
          list: 'List',
          edit: 'Edit booking',
          type: 'Room type',
          review: 'Review changes',
          code: 'Booking code',
          stay: 'Updated stay details',
          balance: 'Additional payment due',
          option: 'Thượng hạng',
          confirm: 'Confirm changes',
          file: '04-upgrade-en.png',
        },
        {
          locale: 'ko',
          list: '목록',
          edit: '예약 수정',
          type: '객실 유형',
          review: '변경 사항 확인',
          code: '예약 코드',
          stay: '변경 후 숙박 정보',
          balance: '처리가 필요한 초과 결제',
          option: 'Deluxe',
          confirm: '변경 사항 저장',
          file: '05-downgrade-ko.png',
        },
      ]) {
        await page.evaluate((locale) => globalThis.localStorage.setItem('di-console-locale', locale), copy.locale);
        await page.reload();
        await page.getByRole('button', { name: copy.list, exact: true }).click();
        await page.getByText('BK-MANUAL', { exact: true }).click();
        await page.getByRole('button', { name: copy.edit, exact: true }).click();
        await drawer.getByText(copy.code, { exact: true }).waitFor();
        await drawer.getByRole('combobox', { name: copy.type, exact: true }).click();
        await page.getByRole('option', { name: copy.option, exact: true }).click();
        await drawer.getByRole('button', { name: copy.review, exact: true }).click();
        await drawer.getByText(copy.review, { exact: true }).waitFor();
        await drawer.getByText(copy.stay, { exact: true }).waitFor();
        await drawer.getByText(copy.balance, { exact: true }).waitFor();
        expect(await drawer.locator('[data-overlay-body]').evaluate((element) => element.scrollTop)).toBe(0);
        expect(await drawer.evaluate((element) => element.contains(element.ownerDocument.activeElement))).toBe(true);
        expect(await page.locator('html').getAttribute('lang')).toBe(copy.locale);
        expect(await drawer.getByText('Kiểm tra thay đổi', { exact: true }).count()).toBe(0);
        const reviewLayout = await drawerLayout(page, drawer, copy.confirm);
        expect(reviewLayout.sideways).toBe(0);
        expect(reviewLayout.footerVisible).toBe(true);
        await page.screenshot({ animations: 'disabled', path: resolve(directory, copy.file) });
      }
      await page.setViewportSize({ width: 1280, height: 720 });
      const compactReview = await drawerLayout(page, drawer, '변경 사항 저장');
      expect(compactReview.sideways).toBe(0);
      expect(compactReview.footerVisible).toBe(true);
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '06-review-ko-1280.png') });
      expect(errors).toEqual([]);
      expect(unanswered).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);
