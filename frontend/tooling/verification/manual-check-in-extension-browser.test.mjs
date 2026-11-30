import { listenExtensionFixture } from './socket-relay.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chooseCalendarYear } from './calendar-year-wheel-controls.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { browserOptions } from './browser-fixture';

const fixtureApiOrigin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;

it.runIf(process.env.FE_MANUAL_CHECK_IN_EXTENSION_BROWSER_TEST === '1')(
  'Reception receives a guest without a declaration code: searches the bookings first in a StayFlow hotel, then types a walk-in with a rate, types without money in an external PMS hotel, and types into a booking room, keeping the booking profile only while the name stays',
  async () => {
    const now = new Date().toISOString(),
      later = new Date(Date.now() + 172800000).toISOString();
    const identity = {
      type: 'STAFF',
      id: 'staff',
      accommodationId: 'hotel',
      email: 'fixture@example.test',
      name: 'Lễ tân',
      accommodationName: null,
      roomCode: null,
      roleCodes: ['receptionist'],
      permissionCodes: [
        'property.accommodation.read',
        'property.room.read',
        'property.room_type.read',
        'reservation.reservation.read',
        'booking.booking.read',
        'booking.stay.check_in',
        'guest.checkin_group.read',
        'billing.folio.read',
      ],
    };
    const session = {
      status: 'AUTHENTICATED',
      accessToken: 'fixture-access',
      refreshToken: 'fixture-refresh',
      tokenType: 'Bearer',
      serverTime: now,
      expiresAt: later,
    };
    const roomType = {
      id: 'type',
      accommodationId: 'hotel',
      code: 'FAMILY',
      name: 'Hạng Gia Đình',
      isActive: true,
      createdAt: now,
      updatedAt: now,
      standardAdult: 2,
      standardChildren: 1,
      maxAdult: 3,
      maxChildren: 2,
    };
    const rooms = ['101', '102', '103'].map((code, index) => ({
      id: `room-${code}`,
      accommodationId: 'hotel',
      code,
      name: null,
      roomTypeId: 'type',
      floorId: 'floor',
      roomStatusId: 'ready',
      isActive: true,
      sortOrder: index,
      createdAt: now,
      updatedAt: now,
    }));
    const bookingRoom = {
      id: 'booking-room',
      roomTypeId: 'type',
      roomId: 'room-103',
      roomCode: '103',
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
      code: 'BK001',
      status: 'CONFIRMED',
      source: 'DIRECT',
      booker: { guestId: 'guest', fullName: 'Lê Văn Booker', phone: '0901111122', erased: false },
      bookingForOther: false,
      stayingGuest: { guestId: 'guest', fullName: 'Lê Văn Booker', phone: '0901111122', erased: false },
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
      rooms: [bookingRoom],
      folio: { folioId: 'folio', status: 'OPEN', total: 0, vat: 0, paid: 0, balance: 0 },
    };
    const secondRoom = { ...bookingRoom, id: 'booking-room-2', roomId: 'room-102', roomCode: '102' };
    let pmsProfileId = 'StayFlow';
    let appliedPaymentReadable = false;
    const walkIns = [],
      roomCheckIns = [],
      processCases = [],
      processSteps = [],
      unexpected = [],
      streams = new Set();
    const server = createServer(async (req, res) => {
      const requestUrl = new URL(req.url, fixtureApiOrigin);
      const path = requestUrl.pathname;
      const json = (value, status = 200) => {
        res.statusCode = status;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(value));
      };
      const readBody = async () => {
        let body = '';
        for await (const chunk of req) body += chunk;
        return JSON.parse(body);
      };
      if (path.endsWith('/stream')) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write('event: ready\ndata: {}\n\n');
        streams.add(res);
        req.on('close', () => streams.delete(res));
        return;
      }
      if (path.endsWith('/refresh')) return json(session);
      if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
      if (path === '/api/authentication/me') return json(identity);
      if (path.endsWith('/work-shifts/current')) return json(staffDutyFixture(identity, now, later));
      if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
      if (path === '/api/property/accommodations/hotel')
        return json({
          id: 'hotel',
          ownerId: 'owner',
          name: 'Khách sạn StayFlow',
          code: 'HOTEL',
          type: 'hotel',
          address: 'Đà Nẵng',
          hotline: null,
          email: null,
          status: 'active',
          deletedAt: null,
          timeZone: 'Asia/Ho_Chi_Minh',
          pmsProfileId,
          createdAt: now,
          updatedAt: now,
        });
      if (path === '/api/booking/accommodations/hotel/reservations/context')
        return json({
          nativePms: pmsProfileId === 'StayFlow',
          timeZone: 'Asia/Ho_Chi_Minh',
          arrivalRoomStatuses: pmsProfileId === 'StayFlow' ? ['READY'] : ['READY', 'OCCUPIED'],
          arrivalRatePlans: pmsProfileId === 'StayFlow' ? ['HOUR', 'DAY', 'OVERNIGHT'] : [],
        });
      if (path === '/api/booking/accommodations/hotel/reservations/managed')
        return json({
          items: [],
          offset: 0,
          limit: 100,
          hasNext: false,
          timeZone: 'Asia/Ho_Chi_Minh',
          nativePms: pmsProfileId === 'StayFlow',
        });
      if (path === '/api/booking/accommodations/hotel/reservations/walk-in' && req.method === 'POST') {
        const input = await readBody();
        walkIns.push({ key: req.headers['idempotency-key'], input });
        return json(
          {
            reservation: {
              id: 'stay',
              code: 'MANUAL01',
              roomId: input.roomId,
              startsAt: now,
              expiresAt: input.checkOut,
            },
            folioId: 'folio',
            idempotent: false,
            guestCredential: {
              accessToken: 'manual-test',
              reservationId: 'stay',
              expiresAt: input.checkOut,
              guestUrl: 'https://guest.example/#access_token=manual-test',
            },
          },
          201,
        );
      }
      if (path === '/api/property/accommodations/hotel/room-types')
        return json({ items: [roomType], page: 0, size: 100, hasNext: false });
      if (path === '/api/property/accommodations/hotel/room-types/type') return json(roomType);
      if (path === '/api/property/accommodations/hotel/rooms')
        return json({ items: [...rooms].reverse(), page: 0, size: 100, hasNext: false });
      if (path.endsWith('/tape-chart'))
        return json({
          from: now.slice(0, 10),
          to: now.slice(0, 10),
          unassigned: [],
          rooms: [
            {
              roomId: 'room-103',
              roomCode: '103',
              roomTypeId: 'type',
              statusCode: 'READY',
              isActive: true,
              businessStates: [],
              segments: [
                {
                  bookingId: booking.id,
                  bookingRoomId: bookingRoom.id,
                  code: booking.code,
                  guestName: null,
                  roomTypeId: 'type',
                  checkIn: booking.checkIn,
                  checkOut: booking.checkOut,
                  status: booking.status,
                  roomStatus: bookingRoom.status,
                },
              ],
            },
          ],
        });
      if (path.endsWith('/availability'))
        return json({
          items: rooms.map((room) => ({
            roomId: room.id,
            roomCode: room.code,
            roomTypeId: 'type',
            statusCode: pmsProfileId === 'StayFlow' ? 'READY' : 'OCCUPIED',
            available:
              room.code !== '103' &&
              !(room.code === '102' && new Date(requestUrl.searchParams.get('checkOut')).getUTCHours() === 6),
            reasons: [],
            businessStates: [],
          })),
        });
      if (path.endsWith('/bookings')) {
        // The desk searches by code, guest name or phone, once per status: only a match of the one booking is listed.
        const text = (requestUrl.searchParams.get('q') ?? '').trim().toLowerCase();
        const status = requestUrl.searchParams.get('status');
        const matches =
          (!text ||
            [booking.code, booking.booker.fullName, booking.booker.phone].some((value) =>
              value.toLowerCase().includes(text),
            )) &&
          (!status || status === booking.status);
        return json({
          items: matches
            ? [
                {
                  ...booking,
                  bookerGuestId: 'guest',
                  bookerName: 'Lê Văn Booker',
                  stayingGuestName: null,
                  roomCodes: ['103'],
                  roomCount: 1,
                  pendingRoomCount: 1,
                },
              ]
            : [],
          page: 0,
          size: 20,
          hasNext: false,
        });
      }
      // Process_CheckIn answers as the backend does: each arrival choice opens a case, each step is taken.
      if (path === '/api/analytic/accommodations/hotel/process-cases' && req.method === 'POST') {
        const opened = {
          processId: (await readBody()).processId,
          version: 2,
          caseId: 'case-' + (processCases.length + 1),
          openedAt: now,
          created: true,
        };
        processCases.push(opened.caseId);
        return json(opened, 201);
      }
      const stepOf = /^\/api\/analytic\/accommodations\/hotel\/process-cases\/([^/]+)\/steps$/.exec(path);
      if (stepOf && req.method === 'POST') {
        processSteps.push({ caseId: stepOf[1], ...(await readBody()) });
        return json({ applied: true });
      }
      if (path.endsWith('/bookings/booking')) return json(booking);
      if (path === '/api/billing/accommodations/hotel/bookings/booking/folios')
        return appliedPaymentReadable
          ? json({ mode: 'SEPARATE', folios: [] })
          : json({ code: 'FIXTURE_UNAVAILABLE', message: 'Fixture unavailable' }, 503);
      if (path.endsWith('/bookings/booking/rooms/booking-room/check-in') && req.method === 'POST') {
        roomCheckIns.push(await readBody());
        return json(
          {
            booking: { ...booking, status: 'CHECKED_IN' },
            guestCredential: {
              accessToken: 'manual-room-test',
              reservationId: 'booking-stay',
              expiresAt: later,
              guestUrl: 'https://guest.example/#access_token=manual-room-test',
            },
          },
          201,
        );
      }
      // The booking arrives on time: no early surcharge to decide.
      if (path.endsWith('/early-check-in'))
        return json({
          applicable: false,
          tier: 'NONE',
          scheduledCheckIn: null,
          earlyMinutes: 0,
          amount: null,
          autoApplyToFolio: false,
        });
      if (path.endsWith('/notifications')) return json({ items: [], nextCursor: null, unreadCount: 0 });
      if (path.endsWith('/unread-count')) return json({ count: 0 });
      if (path.endsWith('/activities')) return json({ items: [], nextCursor: null });
      if (path.endsWith('/staff/roster') || path.endsWith('/tasks') || path.endsWith('/guests'))
        return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path.includes('/configuration/')) return json({ values: [] });
      unexpected.push(req.method + ' ' + path);
      json({ code: 'NOT_FOUND', message: 'Fixture unavailable' }, 404);
    });
    const reports = [];
    await listenExtensionFixture(server, fixtureApiOrigin, { reports });
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/manual-check-in-extension-browser');
    await mkdir(directory, { recursive: true });
    const extension = resolve(process.env.FE_CHECKIN_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
    let context;
    try {
      context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        ...browserOptions(),
        viewport: { width: 390, height: 844 },
        args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
      });
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto('chrome-extension://' + new URL(worker.url()).host + '/sidepanel.html');
      const key =
        'stayflow.session.v1.' +
        Array.from(JSON.stringify([fixtureApiOrigin, 'global']))
          .map((c) => c.charCodeAt(0).toString(16).padStart(4, '0'))
          .join('');
      await page.evaluate(async ({ key, value }) => globalThis.chrome.storage.local.set({ [key]: value }), {
        key,
        value: JSON.stringify({ version: 1, id: 'fixture-session', savedAt: Date.now(), session }),
      });
      const shot = (name) => page.screenshot({ path: resolve(directory, name + '.png'), animations: 'disabled' });
      const dialog = () => page.getByRole('dialog');
      const openArrival = async () => {
        await page.reload();
        await page.getByRole('button', { name: 'Nhận khách', exact: true }).click();
        await dialog().getByRole('button', { name: 'Nhập tay', exact: true }).waitFor();
      };
      /** Types one guest from a document: the first, or the n-th card. */
      const fillGuest = async (card, { name, birthYear, gender, document, address, purpose }) => {
        if (name !== null) await card.getByRole('textbox', { name: /^Họ và tên/ }).fill(name);
        await card.getByRole('button', { name: /^Ngày sinh/ }).click();
        await chooseCalendarYear(page, birthYear);
        await page.getByRole('button', { name: new RegExp(`, 15 tháng \\d+, ${birthYear}$`) }).click();
        await card.getByRole('combobox', { name: 'Giới tính', exact: true }).selectOption({ label: gender });
        await card.getByRole('textbox', { name: /^Số giấy tờ/ }).fill(document);
        await card.getByRole('textbox', { name: /^Địa chỉ/ }).fill(address);
        await card.getByRole('combobox', { name: 'Lý do lưu trú', exact: true }).selectOption({ label: purpose });
      };
      const representative = {
        name: 'Nguyễn Minh Anh',
        birthYear: 1990,
        gender: 'Nữ',
        document: '001190123456',
        address: '12 Trần Phú, Đà Nẵng',
        purpose: 'Công tác',
      };

      await page.getByRole('button', { name: 'Lưu trú', exact: true }).click();
      const bookedCard = page.getByRole('button', { name: 'Phòng 103', exact: true });
      await bookedCard.getByText('Đã đặt', { exact: true }).waitFor();
      await shot('q18-booked-card');
      await bookedCard.click();
      await page.getByRole('dialog').waitFor();
      await dialog().getByText('Phòng 103 · Hạng Gia Đình', { exact: true }).waitFor();
      expect(await dialog().locator('#walk-in-check-out-time').count()).toBe(0);
      await shot('q19-booked-check-in');
      await dialog().getByRole('button', { name: 'Đóng', exact: true }).click();
      // Step 1: two equal ways to enter guests; the code entry is the second step of the same dialog.
      await openArrival();
      expect(await dialog().getByRole('button', { name: 'Mã khai báo', exact: true }).count()).toBe(1);
      expect(await dialog().getByRole('button', { name: 'Danh sách đặt phòng', exact: true }).count()).toBe(1);
      expect(await dialog().getByLabel('Mã khai báo của khách', { exact: true }).count()).toBe(0);
      await shot('01-tiles');
      await dialog().getByRole('button', { name: 'Mã khai báo', exact: true }).click();
      await dialog().getByLabel('Mã khai báo của khách', { exact: true }).waitFor();
      await shot('02-code');
      await page
        .getByRole('dialog', { name: 'Mã khai báo', exact: true })
        .getByRole('button', { name: 'Quay lại' })
        .click();
      await dialog().getByRole('button', { name: 'Nhập tay', exact: true }).waitFor();
      expect(await dialog().getByLabel('Mã khai báo của khách', { exact: true }).count()).toBe(0);

      // Step 2, a StayFlow hotel: the bookings are searched first. A booking that cannot be found leads to typing anew.
      await dialog().getByRole('button', { name: 'Nhập tay', exact: true }).click();
      await page.getByRole('dialog', { name: 'Nhập tay', exact: true }).waitFor();
      await dialog().getByText('Khách đã đặt phòng chưa?', { exact: true }).waitFor();
      expect(
        await dialog()
          .getByRole('group', { name: /^Khách 1/ })
          .count(),
      ).toBe(0);
      const search = dialog().getByLabel('Mã đặt phòng, tên khách hoặc số điện thoại', { exact: true });
      await shot('03a-search');
      await search.fill('0901 234 567');
      await dialog().getByText('Không tìm thấy đặt phòng', { exact: true }).waitFor();
      expect(await dialog().getByRole('button', { name: 'Dùng đặt phòng này', exact: true }).count()).toBe(0);
      await shot('03b-search-empty');
      await search.fill('Booker');
      await dialog().getByRole('button', { name: 'Dùng đặt phòng này', exact: true }).waitFor();
      await dialog().getByText('1 đặt phòng', { exact: true }).waitFor();
      await dialog().getByText('Hạng Gia Đình · 1 phòng', { exact: true }).waitFor();
      await shot('03c-search-found');
      expect(roomCheckIns).toEqual([]);
      await dialog().getByRole('button', { name: 'Không phải khách này? Nhập khách mới', exact: true }).click();

      // Step 2, typed: validation is on press and every problem sits on its own field; nothing is sent.
      await dialog().getByRole('group', { name: 'Khách 1 · Người đại diện' }).waitFor();
      await shot('03-manual');
      const guests = dialog().getByRole('group', { name: 'Khách 1 · Người đại diện' });
      await guests.waitFor();
      await dialog().getByRole('button', { name: 'Tiếp tục: chọn phòng', exact: true }).click();
      await dialog().getByText('Họ tên từ 2 đến 120 ký tự và không chứa chữ số.', { exact: true }).waitFor();
      await dialog().getByText('Địa chỉ từ 5 đến 300 ký tự.', { exact: true }).waitFor();
      expect(walkIns).toEqual([]);
      await shot('04-manual-errors');

      // Native hotel: the rate plan is asked and sent with the typed guests; no declaration code exists.
      await fillGuest(guests, representative);
      await dialog().getByRole('button', { name: 'Tiếp tục: chọn phòng', exact: true }).click();
      await page.getByRole('dialog', { name: 'Chọn phòng', exact: true }).waitFor();
      expect(await dialog().getByLabel('Tìm phòng, hạng phòng', { exact: true }).count()).toBe(0);
      await shot('q20-before-checkout');
      await dialog().locator('#walk-in-check-out-time').fill('12:00');
      await dialog().getByRole('combobox', { name: 'Gói giá', exact: true }).waitFor();
      await dialog().getByRole('button', { name: 'Chọn phòng 102', exact: true }).click();
      expect(
        await dialog()
          .getByRole('button', { name: /^Chọn phòng \d+$/ })
          .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label'))),
      ).toEqual(['Chọn phòng 101', 'Chọn phòng 102']);
      await shot('05-rooms-native');
      expect(await dialog().getByRole('button', { name: 'Chọn phòng 103', exact: true }).count()).toBe(0);
      await dialog().locator('#walk-in-check-out-time').fill('13:00');
      await dialog().getByRole('button', { name: 'Chọn phòng 102', exact: true }).waitFor({ state: 'detached' });
      await dialog().getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      expect(walkIns).toEqual([]);
      await dialog().locator('#walk-in-check-out-time').fill('12:00');
      await dialog().getByRole('button', { name: 'Chọn phòng 102', exact: true }).waitFor();
      await dialog().getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      expect(walkIns).toEqual([]);
      await dialog().getByRole('button', { name: 'Chọn phòng 102', exact: true }).click();
      await dialog().getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await page.getByText('Nhận phòng thành công', { exact: true }).waitFor();
      await shot('07-result');
      expect(walkIns).toHaveLength(1);
      expect(walkIns[0].key).toBeTruthy();
      expect(walkIns[0].input).toMatchObject({
        roomId: 'room-102',
        ratePlan: 'DAY',
        people: [
          {
            fullName: 'Nguyễn Minh Anh',
            dateOfBirth: expect.stringMatching(/^1990-\d{2}-15$/),
            gender: 'female',
            nationality: 'VN',
            documentType: 'cccd',
            documentNumber: '001190123456',
            address: '12 Trần Phú, Đà Nẵng',
            ageGroup: 'ADULT',
          },
        ],
      });
      expect(walkIns[0].input).not.toHaveProperty('checkinGroupCode');
      expect(walkIns[0].input.people[0]).not.toHaveProperty('identityId');

      // External PMS hotel: the same screens, but no plan is asked and no money is sent (T11).
      pmsProfileId = 'EXTERNAL';
      await openArrival();
      await dialog().getByRole('button', { name: 'Nhập tay', exact: true }).click();
      // Bookings are not received in an external PMS hotel, so there is nothing to search: straight to typing.
      await dialog().getByRole('group', { name: 'Khách 1 · Người đại diện' }).waitFor();
      expect(await dialog().getByText('Khách đã đặt phòng chưa?', { exact: true }).count()).toBe(0);
      await fillGuest(dialog().getByRole('group', { name: 'Khách 1 · Người đại diện' }), representative);
      await dialog().getByRole('button', { name: 'Thêm người ở khác', exact: true }).click();
      await fillGuest(dialog().getByRole('group', { name: 'Khách 2' }), {
        name: 'Bé Na',
        birthYear: new Date().getFullYear() - 5,
        gender: 'Nữ',
        document: '',
        address: '12 Trần Phú, Đà Nẵng',
        purpose: 'Công tác',
      });
      await dialog().getByRole('button', { name: 'Tiếp tục: chọn phòng', exact: true }).click();
      await page.getByRole('dialog', { name: 'Chọn phòng', exact: true }).waitFor();
      expect(await dialog().getByLabel('Tìm phòng, hạng phòng', { exact: true }).count()).toBe(0);
      await dialog().locator('#walk-in-check-out-time').fill('12:00');
      expect(await dialog().getByRole('combobox', { name: 'Gói giá', exact: true }).count()).toBe(0);
      await dialog().getByRole('button', { name: 'Chọn phòng 101', exact: true }).click();
      await shot('06-rooms-external');
      await dialog().getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await page.getByText('Nhận phòng thành công', { exact: true }).waitFor();
      expect(walkIns).toHaveLength(2);
      expect(walkIns[1].input).not.toHaveProperty('ratePlan');
      expect(walkIns[1].input.people.map((person) => [person.fullName, person.ageGroup])).toEqual([
        ['Nguyễn Minh Anh', 'ADULT'],
        ['Bé Na', 'CHILD'],
      ]);
      expect(walkIns[1].input.roomId).toBe('room-101');

      // Booking path: the same two ways, then the typed guests go into that booking room.
      pmsProfileId = 'StayFlow';
      const paymentWays = () => dialog().getByRole('combobox', { name: 'Cách thanh toán của đoàn', exact: true });
      const reviewBookingRoom = async ({ tiles } = {}) => {
        await openArrival();
        await dialog().getByRole('button', { name: 'Danh sách đặt phòng', exact: true }).click();
        await dialog().getByLabel('SĐT, tên người đặt hoặc mã booking', { exact: true }).fill('BK001');
        await dialog().getByRole('button', { name: 'Tìm', exact: true }).click();
        await dialog().getByRole('button', { name: /BK001/ }).click();
        await dialog().getByRole('button', { name: 'Nhận phòng 103', exact: true }).click();
        await dialog().getByRole('button', { name: 'Mã khai báo', exact: true }).waitFor();
        if (tiles) await shot('08-booking-tiles');
        await dialog().getByRole('button', { name: 'Nhập tay', exact: true }).click();
        await fillGuest(dialog().getByRole('group', { name: 'Khách 1 · Người đại diện' }), representative);
        if (tiles) await shot('09-booking-manual');
        await dialog().getByRole('button', { name: 'Tiếp tục', exact: true }).click();
        await dialog()
          .getByText(/^Trả phòng:/)
          .waitFor();
      };
      await reviewBookingRoom({ tiles: true });
      expect(await paymentWays().count(), 'one room has no group way of paying to ask').toBe(0);
      await dialog().getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await page.getByText('Nhận phòng thành công', { exact: true }).waitFor();
      await shot('10-booking-result');
      expect(roomCheckIns).toHaveLength(1);
      expect(roomCheckIns[0]).not.toHaveProperty('paymentMode');
      expect(roomCheckIns[0]).not.toHaveProperty('checkinGroupCode');
      expect(roomCheckIns[0].people).toHaveLength(1);
      expect(roomCheckIns[0].people[0]).toMatchObject({
        fullName: 'Nguyễn Minh Anh',
        documentNumber: '001190123456',
        address: '12 Trần Phú, Đà Nẵng',
      });
      expect(roomCheckIns[0].people[0]).not.toHaveProperty('identityId');
      // The booking opened on its booker, but the desk typed another person: no booking profile is carried.
      expect(roomCheckIns[0].people[0]).not.toHaveProperty('guestId');

      // Using the booking found by the search: the booker is filled in and keeps the booking's own profile while the
      // name stays, so the check-in does not open a second profile for the same person.
      await openArrival();
      await dialog().getByRole('button', { name: 'Nhập tay', exact: true }).click();
      await dialog().getByLabel('Mã đặt phòng, tên khách hoặc số điện thoại', { exact: true }).fill('BK001');
      await dialog().getByRole('button', { name: 'Dùng đặt phòng này', exact: true }).click();
      const booked = dialog().getByRole('group', { name: 'Khách 1 · Người đại diện' });
      expect(await booked.getByRole('textbox', { name: /^Họ và tên/ }).inputValue()).toBe('Lê Văn Booker');
      await shot('11-booking-from-search');
      await fillGuest(booked, { ...representative, name: null });
      await dialog().getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await dialog()
        .getByText(/^Trả phòng:/)
        .waitFor();
      await dialog().getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await page.getByText('Nhận phòng thành công', { exact: true }).waitFor();
      expect(roomCheckIns).toHaveLength(2);
      expect(roomCheckIns[1].people[0]).toMatchObject({ fullName: 'Lê Văn Booker', guestId: 'guest' });
      expect(roomCheckIns[1].people[0]).not.toHaveProperty('identityId');

      // A cancelled room leaves one room to pay for: still nothing to ask.
      booking.rooms = [bookingRoom, { ...secondRoom, status: 'CANCELLED' }];
      await reviewBookingRoom();
      expect(await paymentWays().count(), 'only rooms still sold make a group').toBe(0);

      // Two rooms, nothing declared: the desk picks, a press without a pick explains itself and sends nothing.
      booking.rooms = [bookingRoom, secondRoom];
      await reviewBookingRoom();
      await paymentWays().waitFor();
      expect(await paymentWays().innerText(), 'nothing is preselected').toContain('Chọn cách thanh toán');
      const confirm = dialog().getByRole('button', { name: 'Xác nhận nhận phòng', exact: true });
      await confirm.scrollIntoViewIfNeeded();
      expect(await confirm.isEnabled(), 'the button is never locked for a missing answer').toBe(true);
      await shot('11-group-payment-open');
      await confirm.click();
      await dialog().getByText('Vui lòng chọn một mục.', { exact: true }).waitFor();
      await shot('12-group-payment-refused');
      expect(roomCheckIns).toHaveLength(2);
      await paymentWays().click();
      await page.getByRole('option', { name: /^Trả riêng/ }).click();
      expect(await dialog().getByText('Vui lòng chọn một mục.', { exact: true }).count()).toBe(0);
      await confirm.click();
      await page.getByText('Nhận phòng thành công', { exact: true }).waitFor();
      expect(roomCheckIns).toHaveLength(3);
      expect(roomCheckIns[2].paymentMode).toBe('SEPARATE');

      // The first room in fixed it: the way of paying reads back, a failed read says so, and nothing is sent.
      booking.folioLockedAt = now;
      secondRoom.status = 'IN_HOUSE';
      await reviewBookingRoom();
      await page.getByText('Chưa tải được cách thanh toán của đoàn.', { exact: true }).waitFor();
      appliedPaymentReadable = true;
      await page.getByRole('button', { name: 'Thử lại', exact: true }).first().click();
      await dialog().getByText('Trả riêng', { exact: true }).waitFor();
      await dialog()
        .getByText('Muốn đổi: hủy nhận phòng đó khi chưa có phòng khác đang ở, rồi tạo mã QR mới.', { exact: true })
        .waitFor();
      await shot('13-group-payment-locked');
      expect(await dialog().getByRole('radio').count(), 'a locked way of paying offers no choice').toBe(0);
      await confirm.click();
      await page.getByText('Nhận phòng thành công', { exact: true }).waitFor();
      expect(roomCheckIns).toHaveLength(4);
      expect(roomCheckIns[3]).not.toHaveProperty('paymentMode');

      // An external PMS hotel holds no money: two rooms, nothing to ask, nothing to send (T11).
      pmsProfileId = 'EXTERNAL';
      booking.folioLockedAt = null;
      booking.folio = null;
      secondRoom.status = 'PENDING';
      await reviewBookingRoom();
      expect(await paymentWays().count(), 'no way of paying where no money is held').toBe(0);
      await confirm.click();
      await page.getByText('Nhận phòng thành công', { exact: true }).waitFor();
      expect(roomCheckIns).toHaveLength(5);
      expect(roomCheckIns[4]).not.toHaveProperty('paymentMode');

      // The arrival choice opened a check-in case, and every step went to a case it opened.
      expect(processCases.length, 'an arrival opens a Process_CheckIn case').toBeGreaterThan(0);
      for (const step of processSteps) {
        expect(step.processId).toBe('Process_CheckIn');
        expect(processCases).toContain(step.caseId);
      }
      // Only the reads and writes above were made: nothing else is asked of the fixture.
      expect(unexpected.filter((request) => !request.startsWith('GET '))).toEqual([]);
      expect(errors).toEqual([]);
      // The unreadable folios are refused on purpose, a server failure the app counts.
      await expect.poll(() => [...new Set(reports)]).toEqual(['api_5xx']);
    } catch (error) {
      const failedPage = context?.pages().at(-1);
      if (failedPage) {
        await failedPage.screenshot({ path: resolve(directory, 'failure.png') });
        console.error('UI fixture failure', (await failedPage.locator('body').innerText()).slice(0, 2500), unexpected);
      }
      throw error;
    } finally {
      await context?.close();
      for (const stream of streams) stream.end();
      server.closeAllConnections();
      await new Promise((resolveClose) => server.close(resolveClose));
    }
  },
  120000,
);
