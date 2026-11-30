import { listenExtensionFixture } from './socket-relay.mjs';
import { verifyLoginInputs } from './login-inputs-browser-scenario.mjs';
import { verifyPaymentLayouts } from './payment-layout-browser-scenario.mjs';
import { chooseCalendarYear, wheelAtRest, wheelRow } from './calendar-year-wheel-controls.mjs';
import { verifyTaskFilter } from './task-filter-browser-scenario.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { createRequire } from 'node:module';
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';

const fixtureApiOrigin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;
it.runIf(process.env.FE_CHECKIN_EXTENSION_BROWSER_TEST === '1')(
  'prints hotel QR, receives booked and walk-in guests the same way for every hotel, and shows the actual stay',
  async () => {
    const now = new Date().toISOString(),
      later = new Date(Date.now() + 86400000).toISOString();
    const session = () => ({
      status: 'AUTHENTICATED',
      accessToken: 'fixture-access',
      refreshToken: 'fixture-refresh',
      tokenType: 'Bearer',
      serverTime: new Date().toISOString(),
      expiresAt: later,
    });
    const permissions = [
      'property.accommodation.read',
      'booking.booking.read',
      'reservation.reservation.read',
      'reservation.qr.generate',
      'task.task.read',
      'staff.account.read',
      'staff.activity.read',
      'booking.booking.create',
      'property.room.read',
      'property.room_type.read',
      'booking.stay.check_in',
      'booking.stay.check_out',
      'guest.checkin_group.read',
      'guest.guest.update',
      'guest.identity.read',
      'billing.folio.read',
      'billing.payment.create',
    ];
    const identity = {
      type: 'STAFF',
      id: 'staff',
      accommodationId: 'hotel',
      email: 'fixture@example.test',
      name: 'Lễ tân',
      accommodationName: null,
      roomCode: null,
      roleCodes: ['receptionist'],
      permissionCodes: permissions,
    };
    const person = {
      id: 'identity-1',
      guestId: null,
      checkinGroupId: 'group-1',
      bookingId: null,
      reservationId: null,
      role: 'REPRESENTATIVE',
      ageGroup: 'ADULT',
      gender: null,
      birthYear: 1990,
      nationality: 'VN',
      purged: false,
      anonymised: false,
      purgeAfter: null,
      person: {
        fullName: 'Nguyễn An',
        dateOfBirth: '1990-09-02',
        documentType: 'cccd',
        documentNumber: '001190123456',
        phone: null,
        email: null,
        address: '12 Tran Phu, Da Nang',
        relation: null,
      },
    };
    const group = {
      id: 'group-1',
      code: 'AB12CD',
      checkInDate: now.slice(0, 10),
      checkOutDate: later.slice(0, 10),
      purpose: 'leisure',
      roomPreference: 'family',
      preferredRoomTypeId: 'type',
      preferredRoomTypeName: 'Hạng Gia Đình',
      otaSource: 'not_online',
      status: 'SUBMITTED',
      expiresAt: later,
      people: [
        person,
        {
          ...person,
          id: 'identity-2',
          role: 'MEMBER',
          reservationId: 'other-stay',
          bookingId: 'other-booking',
          person: { ...person.person, fullName: 'Trần Bình' },
        },
      ],
    };
    const roomTypes = [
      ['type', 'FAMILY', 'Hạng Gia Đình'],
      ['type-double', 'DOUBLE', 'Hạng Đôi'],
    ].map(([id, code, name]) => ({
      id,
      accommodationId: 'hotel',
      code,
      name,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      standardAdult: 2,
      standardChildren: 1,
      maxAdult: 3,
      maxChildren: 2,
    }));
    const room = {
      id: 'booking-room',
      roomTypeId: 'type',
      roomId: 'room',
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
      code: 'BK001',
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
      rooms: [room],
      folio: null,
    };
    let handoff;
    const streams = new Set(),
      requests = [],
      bookingSearches = [];
    let posted;
    let walkInPosted;
    let walkInAttempts = 0;
    let nativeAdmissions = 0;
    const walkInBodies = [];
    const walkInKeys = [],
      nativeFolioReads = [];
    let pmsProfileId = 'StayFlow';
    let nativeStay = null;
    let checkoutPending = false;
    let nativeCheckoutPosted;
    let qrAttempts = 0;
    let paymentsPosted = 0;
    const folio = {
      id: 'folio',
      bookingId: 'booking',
      status: 'OPEN',
      closedAt: null,
      subtotal: 500000,
      vat: 0,
      total: 500000,
      paid: 0,
      balance: 500000,
      charges: [],
      payments: [],
      transfers: [],
      createdAt: now,
      updatedAt: now,
    };
    const nativeFolio = { ...folio, id: 'native-folio', bookingId: null, payments: [] };
    const nativeCheckoutProgress = () => ({
      initiatedAt: now,
      triggerSource: 'RECEPTION',
      progress: {
        scope: 'ROOM',
        inspectionRequired: false,
        inspectionCompletedAt: null,
        chargesRecordedAt: now,
        invoicePrintedAt: null,
        keyReturnedAt: null,
        finalizedAt: null,
      },
      chat: null,
    });
    let currentDuty = staffDutyFixture(identity, now, later);
    let dutyFailure = false;
    let dutyExempt = false;
    let rejectRoomReads = false;
    let dutyRejections = 0;
    let startedDuration;
    let stopCount = 0;
    const server = createServer(async (req, res) => {
      const requestUrl = new URL(req.url, fixtureApiOrigin);
      const path = requestUrl.pathname;
      requests.push(req.method + ' ' + path);
      const json = (data) => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(data));
      };
      if (path.endsWith('/stream')) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write('event: ready\ndata: {"accommodationId":"hotel"}\n\n');
        streams.add(res);
        if (path.includes('checkin-handoffs')) handoff = res;
        req.on('close', () => streams.delete(res));
        return;
      }
      if (path.endsWith('/staff/roster')) return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path.endsWith('/tasks')) return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path === '/api/staff/accommodations/hotel/activities') return json({ items: [], nextCursor: null });
      // Quote reads return realistic content height; a404 must not accidentally make the success-scroll assertion pass.
      if (path === '/api/pricing/accommodations/hotel/quotes') {
        let input = '';
        for await (const chunk of req) input += chunk;
        const request = JSON.parse(input);
        const rooms = request.rooms.map((room) => ({
          roomTypeId: room.roomTypeId,
          ratePlan: room.ratePlan ?? 'DAY',
          nights: 1,
          hours: 0,
          baseAmount: 500000,
          seasonPct: 0,
          roomTotal: 500000,
          dates: [{ date: request.checkIn.slice(0, 10), seasonPct: 0, amount: 500000 }],
        }));
        const total = rooms.length * 500000;
        return json({
          rooms,
          nights: 1,
          hours: 0,
          subtotal: total,
          discount: 0,
          total,
          vatPercent: 0,
          vat: 0,
          totalWithVat: total,
          voucherCode: null,
        });
      }
      if (path.endsWith('/refresh')) return json(session());
      if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
      if (path === '/api/authentication/me') return json(identity);
      if (path === '/api/staff/accommodations/hotel/work-shifts/current') {
        if (dutyFailure) {
          res.statusCode = 503;
          return json({ code: 'UNAVAILABLE', message: 'Duty unavailable' });
        }
        return json({ ...currentDuty, serverTime: new Date().toISOString() });
      }
      if (path.endsWith('/work-shifts/current/stop')) {
        stopCount++;
        const stopped = { ...currentDuty.shift, endedAt: new Date().toISOString() };
        currentDuty = { ...currentDuty, shift: null };
        return json(stopped);
      }
      if (path.endsWith('/work-shifts/current/start')) {
        let body = '';
        for await (const chunk of req) body += chunk;
        startedDuration = JSON.parse(body).durationHours;
        currentDuty = staffDutyFixture(
          identity,
          new Date().toISOString(),
          new Date(Date.now() + startedDuration * 3600000).toISOString(),
        );
        return json(currentDuty);
      }
      if (path === '/api/authorization/accommodations/hotel/me')
        return json({ ...staffAccessFixture(identity), ...(dutyExempt ? { requiresWorkShiftCodes: [] } : {}) });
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
      if (path === '/api/booking/accommodations/hotel/reservations/managed') {
        const offset = Number(requestUrl.searchParams.get('offset') ?? 0);
        const limit = Number(requestUrl.searchParams.get('limit') ?? 100);
        const visible =
          nativeStay &&
          requestUrl.searchParams.get('inHouse') !== 'false' &&
          (requestUrl.searchParams.get('checkoutPending') !== 'true' || checkoutPending)
            ? [nativeStay]
            : [];
        return json({
          items: visible.slice(offset, offset + limit),
          offset,
          limit,
          hasNext: false,
          timeZone: 'Asia/Ho_Chi_Minh',
          nativePms: pmsProfileId === 'StayFlow',
        });
      }
      if (path === '/api/booking/accommodations/hotel/reservations/native-stay/management') return json(nativeStay);
      if (path === '/api/booking/accommodations/hotel/reservations/native-stay/checkout-chat') {
        res.statusCode = 204;
        return res.end();
      }
      if (
        path === '/api/booking/accommodations/hotel/reservations/native-stay/checkout/cancel' &&
        req.method === 'POST'
      ) {
        checkoutPending = false;
        res.statusCode = 204;
        return res.end();
      }
      if (path === '/api/booking/accommodations/hotel/reservations/native-stay/checkout') {
        if (req.method === 'POST') {
          let body = '';
          for await (const chunk of req) body += chunk;
          nativeCheckoutPosted = JSON.parse(body);
          checkoutPending = true;
          return json({
            reservationId: 'native-stay',
            state: 'PAYMENT_REQUIRED',
            folioId: 'native-folio',
            balance: nativeFolio.balance,
            inspectionTaskId: null,
          });
        }
        if (checkoutPending) return json(nativeCheckoutProgress());
        res.statusCode = 204;
        return res.end();
      }
      if (path === '/api/billing/accommodations/hotel/reservations/native-stay/folio') {
        nativeFolioReads.push(path);
        return json({
          mode: 'SHARED_ALL',
          folios: [{ folio: nativeFolio, rooms: [{ reservationId: 'native-stay', kinds: ['STAY', 'SERVICE'] }] }],
        });
      }
      if (path === '/api/billing/accommodations/hotel/reservations/stay/folio')
        return json({
          mode: 'SHARED_ALL',
          folios: [{ folio, rooms: [{ reservationId: 'stay', kinds: ['STAY', 'SERVICE'] }] }],
        });
      if (path === '/api/billing/accommodations/hotel/bookings/booking/folio') return json(folio);
      // Money is recorded in Console; the extension must never post a payment.
      if (path.endsWith('/payments') && req.method === 'POST') {
        paymentsPosted++;
        res.statusCode = 403;
        return json({ code: 'FORBIDDEN', message: 'Payments are recorded in Console' });
      }
      if (path.endsWith('/reservations/stay-2/qr') && req.method === 'POST')
        return json({
          accessToken: 'test-2',
          reservationId: 'stay-2',
          expiresAt: later,
          guestUrl: 'https://guest.example/#access_token=test-2',
        });
      if (path.endsWith('/reservations/native-stay/qr') && req.method === 'POST') {
        if (++qrAttempts === 1) {
          res.statusCode = 503;
          return json({ code: 'UNAVAILABLE', message: 'Temporary QR error' });
        }
        return json({
          accessToken: 'test',
          reservationId: 'native-stay',
          expiresAt: later,
          guestUrl: 'https://guest.example/#access_token=test',
        });
      }
      if (path.endsWith('/checkin-link')) return json({ url: 'http://localhost:3017/checkin?accommodation=hotel' });
      if (req.method === 'DELETE' && path.endsWith('/identities/identity-2/sensitive')) {
        group.people[1] = { ...group.people[1], purged: true, person: null };
        res.statusCode = 204;
        res.end();
        return;
      }
      if (req.method === 'PUT' && path.endsWith('/identities/identity-1/declaration')) {
        let body = '';
        for await (const chunk of req) body += chunk;
        const input = JSON.parse(body);
        person.person = { ...person.person, ...input };
        person.gender = input.gender;
        person.nationality = input.nationality;
        return json(person);
      }
      if (path.includes('/checkin-groups/')) return json({ group });
      if (path === '/api/booking/accommodations/hotel/reservations/walk-in' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const input = JSON.parse(body);
        walkInKeys.push(req.headers['idempotency-key']);
        walkInBodies.push(input);
        if (++walkInAttempts === 1) {
          res.statusCode = 409;
          return json({ code: 'BOOKING_CONFLICT', message: 'Room just taken by another receptionist' });
        }
        if (input.applyEarlySurcharge === undefined) {
          res.statusCode = 409;
          return json({
            code: 'BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED',
            message: 'Confirm the early check-in surcharge',
            params: {
              amount: 200000,
              scheduledCheckIn: new Date(Date.now() + 402 * 60000).toISOString(),
              earlyMinutes: 402,
            },
          });
        }
        walkInPosted = input;
        for (const admitted of input.people) {
          const index = group.people.findIndex((entry) => entry.id === admitted.identityId);
          if (index >= 0)
            group.people[index] = { ...group.people[index], bookingId: null, reservationId: 'native-stay' };
        }
        if (group.people.every((entry) => entry.reservationId)) group.status = 'USED';
        const replay = nativeStay !== null;
        if (!replay) {
          nativeAdmissions++;
          nativeStay = {
            timeZone: 'Asia/Ho_Chi_Minh',
            nativePms: true,
            id: 'native-stay',
            bookingId: null,
            code: 'NATIVE01',
            status: 'IN_HOUSE',
            roomId: input.roomId,
            roomCode: '101',
            roomTypeId: 'type',
            roomTypeName: 'Hạng Gia Đình',
            ratePlan: input.ratePlan,
            checkIn: now,
            checkOut: input.checkOut,
            checkedOutAt: null,
            overdue: false,
            price: { baseAmount: 500000, roomTotal: 500000, nights: [] },
            occupants: input.people.map(({ identityId }, index) => ({
              identityId,
              guestId: null,
              ageGroup: 'ADULT',
              isPrimary: index === 0,
              erased: false,
              fullName: group.people.find((entry) => entry.id === identityId)?.person.fullName ?? null,
            })),
          };
          group.people = group.people.map((entry) =>
            input.people.some(({ identityId }) => identityId === entry.id)
              ? { ...entry, bookingId: null, reservationId: nativeStay.id }
              : entry,
          );
          // Drop the body after headers reach the browser. Closing a reused socket before headers can make Chromium
          // transparently replay a request; this models a committed response lost while reading, outside app retries.
          res.writeHead(200, { 'content-type': 'application/json', 'content-length': '10000' });
          res.write('{"reservation":');
          res.flushHeaders();
          setTimeout(() => res.destroy(), 25);
          return;
        }
        return json({
          reservation: {
            id: nativeStay.id,
            code: nativeStay.code,
            roomId: nativeStay.roomId,
            startsAt: now,
            expiresAt: input.checkOut,
          },
          folioId: 'native-folio',
          idempotent: replay,
          guestCredential: {
            accessToken: 'native-test',
            reservationId: 'native-stay',
            expiresAt: input.checkOut,
            guestUrl: 'https://guest.example/#access_token=native-test',
          },
        });
      }
      if (path === '/api/property/accommodations/hotel/room-types')
        return json({ items: roomTypes, page: 0, size: 100, hasNext: false });
      if (path.startsWith('/api/property/accommodations/hotel/room-types/'))
        return json(roomTypes.find((type) => path.endsWith('/' + type.id)));
      if (path.endsWith('/bookings')) {
        bookingSearches.push(new URL(req.url, fixtureApiOrigin).searchParams);
        return json({
          items: [{ ...booking, bookerGuestId: 'guest', bookerName: 'Nguyễn An', roomCodes: ['101'], roomCount: 1 }],
          page: 0,
          size: 20,
          hasNext: false,
        });
      }
      if (path.endsWith('/bookings/booking') || path.endsWith('/bookings/other-booking')) return json(booking);
      if (path === '/api/property/accommodations/hotel/rooms' && rejectRoomReads) {
        dutyRejections++;
        currentDuty = { ...currentDuty, shift: null };
        res.statusCode = 403;
        return json({ code: 'WORK_SHIFT_REQUIRED', message: 'Work shift required' });
      }
      if (path === '/api/property/accommodations/hotel/rooms')
        return json({
          items: Array.from({ length: 50 }, (_, i) => ({
            id: i === 0 ? 'room' : `room-${i + 1}`,
            accommodationId: 'hotel',
            code: String(101 + i),
            name: null,
            roomTypeId: 'type',
            floorId: 'floor',
            roomStatusId: 'ready',
            isActive: true,
            createdAt: now,
            updatedAt: now,
          })),
          page: 0,
          size: 100,
          hasNext: false,
        });
      if (path === '/api/property/accommodations/hotel/rooms/room')
        return json({
          id: 'room',
          accommodationId: 'hotel',
          code: '101',
          name: null,
          roomTypeId: 'type',
          floorId: 'floor',
          roomStatusId: 'ready',
          isActive: true,
          createdAt: now,
          updatedAt: now,
        });
      if (path.endsWith('/tape-chart'))
        return json({ from: now.slice(0, 10), to: now.slice(0, 10), rooms: [], unassigned: [] });
      if (path.endsWith('/availability'))
        return json({
          items: [
            {
              roomId: 'room',
              roomCode: '101',
              roomTypeId: 'type',
              statusCode: 'READY',
              available: nativeStay === null,
              reasons: nativeStay ? ['RESERVATION'] : [],
              businessStates: nativeStay ? ['IN_HOUSE'] : [],
            },
            ...Array.from({ length: 49 }, (_, i) => ({
              roomId: `room-${i + 2}`,
              roomCode: String(102 + i),
              roomTypeId: 'type',
              statusCode: 'READY',
              available: true,
              reasons: [],
              businessStates: [],
            })),
          ],
        });
      if (path.endsWith('/check-in')) {
        let body = '';
        for await (const chunk of req) body += chunk;
        posted = JSON.parse(body);
        room.status = 'IN_HOUSE';
        room.reservationId = 'stay';
        room.occupants = [
          {
            id: person.id,
            guestId: 'guest',
            fullName: person.person.fullName,
            ageGroup: 'ADULT',
            isPrimary: true,
            erased: false,
          },
        ];
        group.people[0] = { ...person, bookingId: booking.id, reservationId: 'stay' };
        if (group.people.every((entry) => entry.reservationId)) group.status = 'USED';
        booking.status = 'CHECKED_IN';
        return json({
          booking: { ...booking, status: 'CHECKED_IN' },
          guestCredential: {
            accessToken: 'test',
            reservationId: 'stay',
            expiresAt: later,
            guestUrl: 'https://guest.example/#access_token=test',
          },
        });
      }
      if (path.endsWith('/unread-count')) return json({ count: 3 });
      if (path.endsWith('/notifications')) return json({ items: [], nextCursor: null });
      // The booking arrives on time: no early surcharge to decide (a failed quote now keeps a status line on screen).
      if (path.endsWith('/early-check-in'))
        return json({
          applicable: false,
          tier: 'NONE',
          scheduledCheckIn: null,
          earlyMinutes: 0,
          amount: null,
          autoApplyToFolio: false,
        });
      res.statusCode = 404;
      json({ message: 'Fixture unavailable' });
    });
    const reports = [];
    await listenExtensionFixture(server, fixtureApiOrigin, { reports });
    const extension = resolve(process.env.FE_CHECKIN_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/checkin-extension-browser');
    await mkdir(directory, { recursive: true });
    let context;
    try {
      context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        ...browserOptions(),
        viewport: { width: 390, height: 844 },
        args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
      });
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      await context.addInitScript(() => {
        globalThis.window.print = () => {};
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto('chrome-extension://' + new URL(worker.url()).host + '/sidepanel.html');
      await verifyLoginInputs(page, directory);
      const key =
        'stayflow.session.v1.' +
        Array.from(JSON.stringify([fixtureApiOrigin, 'global']))
          .map((c) => c.charCodeAt(0).toString(16).padStart(4, '0'))
          .join('');
      await page.evaluate(async ({ key, value }) => globalThis.chrome.storage.local.set({ [key]: value }), {
        key,
        value: JSON.stringify({ version: 1, id: 'fixture-session', savedAt: Date.now(), session: session() }),
      });
      await page.reload();
      await page.getByLabel('Tìm phòng, khách, mã lưu trú', { exact: true }).waitFor();
      assert.equal(
        await page
          .getByRole('navigation', { name: 'Vận hành' })
          .getByRole('button', { name: 'Lưu trú', exact: true })
          .getAttribute('aria-current'),
        'page',
        'native management opens on the room rack',
      );
      await page.screenshot({ path: resolve(directory, 'sidebar-initial.png') });
      await page.getByRole('button', { name: 'Nhận khách', exact: true }).click();
      await page.getByRole('button', { name: 'Mã khai báo', exact: true }).click();
      await page.getByLabel('Mã khai báo của khách', { exact: true }).waitFor();
      assert.equal(
        await page.getByRole('button', { name: 'Lưu trú', exact: true }).getAttribute('aria-current'),
        'page',
      );
      assert.equal(
        await page.getByRole('navigation', { name: 'Vận hành' }).getByRole('button').first().getAttribute('aria-label'),
        'Lưu trú',
      );
      assert.equal(await page.getByRole('button', { name: 'Tạo đặt phòng', exact: true }).count(), 0);
      await page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
      await verifyTaskFilter(page, directory);
      const sidebar = page.locator('.operations-sidebar');
      await expect.poll(async () => (await sidebar.boundingBox()).width).toBe(56);
      const stayNavigation = sidebar.getByRole('button', { name: 'Lưu trú', exact: true });
      assert.equal(await stayNavigation.getByText('Lưu trú', { exact: true }).count(), 0);
      await stayNavigation.hover();
      await page.getByRole('tooltip').getByText('Lưu trú', { exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'sidebar-icon-only-tooltip.png') });
      await page.mouse.move(10, 10);
      await page.setViewportSize({ width: 640, height: 844 });
      await expect.poll(async () => (await sidebar.boundingBox()).width).toBe(88);
      await page.setViewportSize({ width: 390, height: 844 });
      await expect.poll(async () => (await sidebar.boundingBox()).width).toBe(56);
      const divider = page.getByRole('separator', { name: 'Điều chỉnh độ rộng thanh điều hướng' });
      const resizeRail = async (width) => {
        const rail = await sidebar.boundingBox();
        const handle = await divider.boundingBox();
        const center = handle.x + handle.width / 2;
        await page.mouse.move(center, 100);
        assert.equal(await divider.evaluate((element) => globalThis.getComputedStyle(element).cursor), 'col-resize');
        await page.mouse.down();
        await page.mouse.move(center + rail.width - width, 100, { steps: 8 });
        await page.mouse.up();
        await expect.poll(async () => (await sidebar.boundingBox()).width).toBe(width);
      };
      await resizeRail(104);
      assert.equal(await stayNavigation.getByText('Lưu trú', { exact: true }).isVisible(), true);
      await page.screenshot({ path: resolve(directory, 'sidebar-drag-expanded.png') });
      await resizeRail(56);
      await page.reload();
      await page.getByLabel('Tìm phòng, khách, mã lưu trú', { exact: true }).waitFor();
      await page.setViewportSize({ width: 640, height: 844 });
      await expect.poll(async () => (await sidebar.boundingBox()).width).toBe(56);
      await stayNavigation.focus();
      await page.getByRole('tooltip').getByText('Lưu trú', { exact: true }).waitFor();
      await page.mouse.move(10, 10);
      await divider.focus();
      await divider.press('End');
      await expect.poll(async () => (await sidebar.boundingBox()).width).toBe(128);
      await divider.press('Home');
      await expect.poll(async () => (await sidebar.boundingBox()).width).toBe(56);
      await resizeRail(88);
      await page.setViewportSize({ width: 390, height: 844 });
      await expect.poll(async () => (await sidebar.boundingBox()).width).toBe(88);
      const shiftClock = sidebar.getByRole('button', { name: 'Kết ca', exact: true });
      await shiftClock.waitFor();
      expect(await shiftClock.textContent()).toMatch(/^\d{2}:\d{2}$/);
      expect(await page.locator('main').getByRole('button', { name: 'Kết ca', exact: true }).count()).toBe(0);
      // The labelled account group keeps the clock centered directly above the profile tile.
      await expect
        .poll(() =>
          shiftClock.evaluate((button) => {
            const clock = button.getBoundingClientRect();
            const profile = globalThis.document.querySelector('[aria-label="Hồ sơ cá nhân"]').getBoundingClientRect();
            const clockGroup = button.parentElement.getBoundingClientRect();
            return (
              Math.abs(clock.x + clock.width / 2 - profile.x - profile.width / 2) <= 1 &&
              profile.top >= clockGroup.bottom &&
              profile.top - clockGroup.bottom <= 4
            );
          }),
        )
        .toBe(true);
      await page.screenshot({ path: resolve(directory, 'work-shift-sidebar-390.png'), animations: 'disabled' });
      const bell = sidebar.getByRole('button', { name: 'Thông báo, 3 chưa đọc', exact: true });
      await bell.waitFor();
      assert.equal(await bell.getByText('3', { exact: true }).count(), 1);
      for (const label of ['Lưu trú', 'Công việc', 'Nhân viên', 'Cài đặt', 'Hồ sơ cá nhân']) {
        assert.equal(await sidebar.getByRole('button', { name: label, exact: true }).count(), 1);
      }
      assert.equal(await sidebar.getByRole('button', { name: 'Đặt phòng', exact: true }).count(), 0);
      const rail = await sidebar.boundingBox();
      const content = await page.locator('#operations-content').boundingBox();
      const bellBounds = await bell.boundingBox();
      const bellIconBounds = await bell.locator('svg').boundingBox();
      assert.ok(
        Math.abs(bellIconBounds.x + bellIconBounds.width / 2 - bellBounds.x - bellBounds.width / 2) <= 1,
        'unread count never shifts the bell away from the navigation center',
      );
      const stayBounds = await sidebar.getByRole('button', { name: 'Lưu trú', exact: true }).boundingBox();
      const profileBounds = await sidebar.getByRole('button', { name: 'Hồ sơ cá nhân', exact: true }).boundingBox();
      assert.equal(rail.width, 88);
      assert.equal(rail.x + rail.width, 390, 'sidebar touches the right edge');
      assert.ok(content.x + content.width <= rail.x, 'content keeps clear of the sidebar');
      assert.ok(bellBounds.y < stayBounds.y, 'notifications appear above operational navigation');
      assert.ok(profileBounds.y + profileBounds.height > 800, 'profile stays at the bottom');
      const stayNav = sidebar.getByRole('button', { name: 'Lưu trú', exact: true });
      await stayNav.focus();
      assert.equal(await stayNav.evaluate((node) => node === globalThis.document.activeElement), true);
      assert.equal(await stayNav.getByText('Lưu trú', { exact: true }).isVisible(), true);
      await page.screenshot({ path: resolve(directory, 'sidebar-persistent-labels.png') });
      await stayNav.hover();
      await page.mouse.move(10, 10);
      await page.getByLabel('Tìm phòng, khách, mã lưu trú', { exact: true }).focus();
      assert.equal(await stayNav.getByText('Lưu trú', { exact: true }).isVisible(), true);
      assert.equal(await sidebar.getByText('VẬN HÀNH', { exact: true }).count(), 0);
      await bell.click();
      assert.equal(await sidebar.locator('[aria-current="page"]').count(), 1);
      await stayNav.click();
      await page.getByRole('button', { name: 'Nhận khách', exact: true }).click();
      await page.getByRole('button', { name: 'Mã khai báo', exact: true }).click();
      await page.getByLabel('Mã khai báo của khách', { exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'arrival-entry.png') });
      await page.setViewportSize({ width: 320, height: 700 });
      assert.equal(
        await sidebar.evaluate((node) => node.getBoundingClientRect().right),
        320,
        'sidebar stays at the right edge in a narrow panel',
      );
      await page.screenshot({ path: resolve(directory, 'sidebar-narrow.png') });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(
        await page.locator('.arrival-card').evaluate((node) => globalThis.getComputedStyle(node).animationName),
        'none',
      );
      assert.equal(
        await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        true,
      );
      await page.screenshot({ path: resolve(directory, 'arrival-entry-narrow.png') });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
      await sidebar.getByRole('button', { name: 'Lưu trú', exact: true }).click();
      const nativeRoomSearch = page.getByLabel('Tìm phòng, khách, mã lưu trú', { exact: true });
      await nativeRoomSearch.fill('101');
      const nativeRack = page.getByRole('region', { name: 'Danh sách phòng' });
      // An empty room has no stay to open: its card is readable content, never a button that does nothing.
      await nativeRack.getByRole('article', { name: 'Phòng 101', exact: true }).waitFor();
      assert.equal(await nativeRack.getByRole('button', { name: 'Phòng 101', exact: true }).count(), 0);
      assert.equal(await page.getByRole('article', { name: 'Phòng 102', exact: true }).count(), 0);
      assert.ok(
        requests.includes('GET /api/booking/accommodations/hotel/reservations/managed'),
        'native rack reads one paginated management collection',
      );
      assert.equal(
        requests.some((request) => request.endsWith('/management')),
        false,
        'an empty native rack never fetches one stay per room',
      );
      await page.screenshot({ path: resolve(directory, 'native-managed-rack.png'), animations: 'disabled' });
      // An external PMS hotel gets the same Lưu trú grid and the same Nhận khách arrival as a StayFlow PMS hotel.
      pmsProfileId = 'EXTERNAL';
      await page.reload();
      await sidebar.getByRole('button', { name: 'Lưu trú', exact: true }).click();
      const externalRack = page.getByRole('region', { name: 'Danh sách phòng' });
      await page.getByLabel('Tìm phòng, khách, mã lưu trú', { exact: true }).fill('101');
      await externalRack.getByRole('article', { name: 'Phòng 101', exact: true }).waitFor();
      for (const name of ['Mã', 'Phòng', 'Xác nhận & tạo QR'])
        assert.equal(await page.getByRole('button', { name, exact: true }).count(), 0, name + ' is gone');
      assert.equal(await page.getByLabel('Tìm số phòng', { exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Nhận khách', exact: true }).click();
      await page.getByRole('button', { name: 'Mã khai báo', exact: true }).click();
      await page.getByLabel('Mã khai báo của khách', { exact: true }).waitFor();
      await page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
      pmsProfileId = 'StayFlow';
      await page.reload();
      await page.getByRole('button', { name: 'Cài đặt', exact: true }).click();
      // The access list tells what the receptionist may do as plain sentences by work, never as raw permission names.
      await page.getByRole('button', { name: 'Quyền truy cập', exact: true }).click();
      const allowed = page.getByRole('dialog', { name: 'Bạn được phép' });
      await allowed.getByText('Các quyền bạn đang có.', { exact: true }).waitFor();
      for (const text of [
        'Xem và tạo đặt phòng.',
        'Nhận phòng và trả phòng.',
        'Xem thông tin lưu trú, giấy tờ của khách và nhóm khách khai báo trước.',
        'Xem công việc.',
        'Tạo thanh toán.',
        'Xem tài khoản nhân viên và hoạt động của nhân viên.',
        'Cần thêm quyền?',
        'Hãy nhờ Quản lý kiểm tra.',
      ])
        await allowed.getByText(text, { exact: true }).waitFor();
      assert.equal(await allowed.getByText(/booking\.|Đặt phòng: /).count(), 0, 'no raw permission names');
      await page.screenshot({ path: resolve(directory, 'extension-access-allowed.png') });
      await allowed.getByRole('button', { name: 'Đóng', exact: true }).click();
      await page.getByRole('button', { name: 'Mã QR khai báo', exact: true }).click();
      await page.getByRole('button', { name: 'In mã QR', exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'extension-hotel-qr.png') });
      assert.equal(await page.getByRole('img', { name: 'Mã QR khai báo trước' }).count(), 1);
      await page.setViewportSize({ width: 320, height: 700 });
      const narrowQr = await page.getByRole('img', { name: 'Mã QR khai báo trước' }).boundingBox();
      assert.ok(narrowQr.width > 0 && narrowQr.width < 256, 'QR fits the narrow side panel');
      assert.ok(Math.abs(narrowQr.width - narrowQr.height) < 1, 'QR remains square within subpixel rounding');
      assert.equal(
        await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        true,
      );
      await page.screenshot({ path: resolve(directory, 'extension-hotel-qr-narrow.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      const opened = context.waitForEvent('page');
      await page.getByRole('button', { name: 'In mã QR', exact: true }).click();
      const paper = await opened;
      await paper.locator('img').waitFor();
      const printed = await paper.locator('img').evaluate(async (image) => {
        await image.decode();
        const canvas = globalThis.document.createElement('canvas');
        canvas.width = Math.min(800, image.naturalWidth);
        canvas.height = Math.round((image.naturalHeight * canvas.width) / image.naturalWidth);
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let grayscale = '';
        for (let index = 0; index < rgba.length; index += 4)
          grayscale += String.fromCharCode((rgba[index] + 2 * rgba[index + 1] + rgba[index + 2]) / 4);
        return { width: canvas.width, height: canvas.height, grayscale: globalThis.btoa(grayscale) };
      });
      const { BinaryBitmap, HybridBinarizer, QRCodeReader, RGBLuminanceSource } = createRequire(
        new URL('../../packages/ui/package.json', import.meta.url),
      )('@zxing/library');
      const bitmap = new BinaryBitmap(
        new HybridBinarizer(
          new RGBLuminanceSource(Buffer.from(printed.grayscale, 'base64'), printed.width, printed.height),
        ),
      );
      assert.equal(
        new QRCodeReader().decode(bitmap).getText(),
        'http://localhost:3017/checkin?accommodation=hotel',
        'the actual print image decodes to the hotel declaration URL',
      );
      await paper.screenshot({ path: resolve(directory, 'extension-print.png') });
      await paper.close();
      await page.getByRole('button', { name: 'Đóng', exact: true }).click();
      for (let i = 0; !handoff && i < 20; i++) await page.waitForTimeout(100);
      assert.ok(handoff, 'extension connected to handoff stream');
      const data = { id: 'scan-1', accommodationId: 'hotel', groupId: 'group-1', code: 'AB12CD', createdAt: now };
      handoff.write('event: checkin-group\ndata: ' + JSON.stringify(data) + '\n\n');
      handoff.write('event: checkin-group\ndata: ' + JSON.stringify(data) + '\n\n');
      await page.getByRole('button', { name: 'OK · Chọn đặt phòng', exact: true }).waitFor();
      await page.getByText('Nguyễn An', { exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'extension-handoff.png') });
      assert.equal(await page.getByRole('dialog').count(), 1);
      // A dismissed scan can be sent again; long valid names and the maximum group size remain readable.
      await page.getByRole('button', { name: 'Để sau', exact: true }).click();
      const longName = 'Nguyễn ' + 'An'.repeat(54);
      group.people.push(
        ...Array.from({ length: 49 }, (_, index) => ({
          ...person,
          id: 'long-identity-' + index,
          role: 'MEMBER',
          person: { ...person.person, fullName: longName },
        })),
      );
      handoff.write('event: checkin-group\ndata: ' + JSON.stringify({ ...data, id: 'scan-large' }) + '\n\n');
      await page.getByText(longName, { exact: true }).last().waitFor();
      assert.equal(await page.getByText(longName, { exact: true }).count(), 49);
      await page.setViewportSize({ width: 320, height: 700 });
      for (const language of ['vi', 'en', 'ko']) {
        await page.evaluate((language) => {
          globalThis.localStorage.setItem('stayflow:language', language);
          globalThis.dispatchEvent(
            new globalThis.StorageEvent('storage', { key: 'stayflow:language', newValue: language }),
          );
        }, language);
        await page.waitForFunction((language) => globalThis.document.documentElement.lang === language, language);
        const layout = await page
          .getByRole('dialog')
          .locator('[data-dialog-body]')
          .evaluate((dialog) => ({
            width: dialog.clientWidth,
            scrollWidth: dialog.scrollWidth,
            height: dialog.clientHeight,
            scrollHeight: dialog.scrollHeight,
            top: dialog.scrollTop,
          }));
        assert.equal(layout.scrollWidth, layout.width, language + ': long names do not overflow horizontally');
        assert.ok(layout.scrollHeight > layout.height, language + ': large groups can scroll vertically');
        assert.equal(layout.top, 0, language + ': the preview opens at its heading');
        await page.screenshot({ path: resolve(directory, 'extension-handoff-large-') + language + '.png' });
      }
      await page.evaluate(() => {
        globalThis.localStorage.setItem('stayflow:language', 'vi');
        globalThis.dispatchEvent(new globalThis.StorageEvent('storage', { key: 'stayflow:language', newValue: 'vi' }));
      });
      await page.getByRole('button', { name: 'Để sau', exact: true }).click();
      group.people.splice(2);
      // Reconnect after EOF. Replay of an already seen event and a foreign-tenant event stay dismissed.
      const oldHandoff = handoff;
      oldHandoff.end();
      for (let i = 0; handoff === oldHandoff && i < 50; i++) await page.waitForTimeout(100);
      assert.notEqual(handoff, oldHandoff, 'handoff stream reconnects after clean disconnection');
      handoff.write('event: checkin-group\ndata: ' + JSON.stringify(data) + '\n\n');
      handoff.write(
        'event: checkin-group\ndata: ' +
          JSON.stringify({ ...data, id: 'wrong-tenant', accommodationId: 'another-hotel' }) +
          '\n\n',
      );
      await page.waitForTimeout(100);
      assert.equal(await page.getByRole('dialog').count(), 0);
      handoff.write('event: checkin-group\ndata: ' + JSON.stringify({ ...data, id: 'scan-retry' }) + '\n\n');
      await page.getByRole('button', { name: 'OK · Chọn đặt phòng', exact: true }).waitFor();
      await page.waitForFunction(
        (name) => !globalThis.globalThis.document.querySelector('dialog')?.textContent?.includes(name),
        longName,
      );
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('button', { name: 'OK · Chọn đặt phòng', exact: true }).click();
      await page.getByRole('button', { name: /Nguyễn An Đại diện nhóm/ }).click();
      const detail = page.getByRole('dialog', { name: 'Thông tin khách', exact: true });
      await detail.getByText('001190123456', { exact: true }).waitFor();
      assert.equal(await detail.getByRole('textbox').count(), 0, 'person opens in view mode');
      // The stored ISO code and business date read as a country name and dd/MM/yyyy, never as raw values.
      await detail.getByText('Việt Nam', { exact: true }).waitFor();
      await detail.getByText('02/09/1990', { exact: true }).waitFor();
      await detail.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
      const closeGuest = detail.getByRole('button', { name: 'Đóng', exact: true });
      const headerBeforeScroll = await closeGuest.boundingBox();
      await detail.getByRole('button', { name: 'Lưu thay đổi', exact: true }).scrollIntoViewIfNeeded();
      const headerAfterScroll = await closeGuest.boundingBox();
      assert.ok(headerBeforeScroll && headerAfterScroll);
      assert.ok(
        Math.abs(headerBeforeScroll.y - headerAfterScroll.y) < 1,
        'guest header stays fixed while form scrolls',
      );
      assert.ok(headerAfterScroll.y >= 0, 'guest close button remains visible');

      await detail.getByRole('combobox', { name: 'Quốc tịch', exact: true }).waitFor();
      // A birth date lies far from today: the header pill opens a year wheel, so another year takes a few steps
      // (pill, wheel, "Xong", month, day) instead of hundreds of month arrows.
      const birthDate = detail.getByRole('button', { name: /^Ngày sinh/ });
      const pill = page.getByRole('button', { name: /^Chọn năm và tháng: / });
      const wheel = page.getByRole('listbox', { name: 'Danh sách năm', exact: true });
      const wheelYear = wheel.getByRole('option', { selected: true });
      const thisYear = new Date().getFullYear();
      await birthDate.click();
      await pill.waitFor();
      await page.screenshot({ path: resolve(directory, 'declared-person-birth-days.png'), animations: 'disabled' });
      await pill.click();
      assert.equal(await wheelYear.innerText(), '1990', 'the wheel opens on the year of the stored date');
      assert.equal(await wheel.getByRole('option').first().innerText(), String(thisYear - 120), 'default range starts');
      assert.equal(await wheel.getByRole('option').last().innerText(), String(thisYear + 10), 'default range ends');
      await page.keyboard.press('PageUp');
      await wheel.getByRole('option', { name: '1980', exact: true, selected: true }).waitFor();
      await page.keyboard.press('ArrowDown');
      await wheel.getByRole('option', { name: '1981', exact: true, selected: true }).waitFor();
      // Dragging with the mouse moves the list with the pointer: two rows down shows two earlier years.
      await wheelAtRest(wheel);
      const box = await wheel.boundingBox();
      assert.ok(box);
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(x, y);
      await page.mouse.down();
      const row = await wheelRow(wheel);
      await page.mouse.move(x, y + row, { steps: 4 });
      await page.mouse.move(x, y + 2 * row, { steps: 4 });
      await page.mouse.up();
      await wheel.getByRole('option', { name: '1979', exact: true, selected: true }).waitFor();
      await page.keyboard.press('End');
      await wheel.getByRole('option', { name: String(thisYear + 10), exact: true, selected: true }).waitFor();
      await page.keyboard.press('Home');
      await wheel.getByRole('option', { name: String(thisYear - 120), exact: true, selected: true }).waitFor();
      await page.getByRole('button', { name: 'Năm hiện tại', exact: true }).click();
      await wheel.getByRole('option', { name: String(thisYear), exact: true, selected: true }).waitFor();
      await page.getByRole('button', { name: 'Quay lại lịch', exact: true }).click();
      await pill.waitFor();
      await chooseCalendarYear(page, 1985, {
        month: 3,
        onStep: async (step) => {
          if (step === 'years') {
            const top = await wheel.evaluate((node) => node.scrollTop);
            assert.equal(top % (await wheelRow(wheel)), 0, 'the wheel rests on a row once it stops (scroll snap)');
          }
          await page.screenshot({
            path: resolve(directory, `declared-person-birth-${step}.png`),
            animations: 'disabled',
          });
        },
      });
      await page.getByRole('button', { name: /, 17 tháng 3, 1985$/ }).click();
      assert.match(await birthDate.innerText(), /17\/03\/1985/);
      await detail.getByLabel('Số điện thoại', { exact: true }).fill('0900000012');
      await detail.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
      await detail.getByText('0900000012', { exact: true }).waitFor();
      await detail.getByText('17/03/1985', { exact: true }).waitFor();
      assert.equal(await detail.getByRole('textbox').count(), 0, 'successful save returns to view');
      await page.setViewportSize({ width: 320, height: 700 });
      assert.equal(
        await detail.evaluate((node) => node.scrollWidth <= node.clientWidth),
        true,
        'person details fit the narrow panel',
      );
      await page.screenshot({ path: resolve(directory, 'arrival-person-details.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await detail.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
      await detail.getByLabel('Họ và tên', { exact: true }).fill('Tên chưa lưu');
      await detail.getByRole('button', { name: 'Đóng', exact: true }).click();
      await detail.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      await detail.getByRole('button', { name: 'Hủy chỉnh sửa', exact: true }).click();
      await detail.getByText('Nguyễn An', { exact: true }).waitFor();
      await detail.getByRole('button', { name: 'Đóng', exact: true }).click();
      await page.getByRole('button', { name: /Đã nhận · 1/ }).click();
      await page.getByRole('button', { name: 'Trần Bình', exact: true }).click();
      await detail.getByText('Trần Bình', { exact: true }).waitFor();
      assert.equal(
        await detail.getByRole('button', { name: 'Chỉnh sửa', exact: true }).count(),
        0,
        'assigned people are read only',
      );
      await detail.getByRole('button', { name: 'Đóng', exact: true }).click();
      await page.getByRole('button', { name: /Đang chờ · 1/ }).click();
      assert.equal(
        await page.getByRole('button', { name: /^Chọn khách / }).count(),
        0,
        'group overview has no duplicate guest selection',
      );
      await page.setViewportSize({ width: 320, height: 700 });
      assert.equal(
        await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        true,
        'group overview fits 320px',
      );
      await page.getByText('Đoàn Nguyễn An', { exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: resolve(directory, 'arrival-group-overview.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      // Without a phone the representative's name finds exactly one booking awaiting arrival: the group opens on it.
      await page.getByText('Đặt phòng của đoàn', { exact: true }).waitFor();
      await page.getByText('Phòng 101', { exact: true }).waitFor();
      assert.ok(
        bookingSearches.some(
          (query) =>
            query.get('q') === 'Nguyễn An' && query.get('from') === group.checkInDate && !query.has('roomTypeId'),
        ),
        'auto-match looks the name up over the declared dates without narrowing by room type',
      );
      await page.getByRole('button', { name: 'Chọn booking khác', exact: true }).click();
      await page.getByRole('button', { name: 'Tìm đặt phòng có sẵn', exact: true }).click();
      const bookingSearch = page.getByLabel('SĐT, tên người đặt hoặc mã booking', { exact: true });
      assert.equal(await bookingSearch.inputValue(), 'Nguyễn An');
      await page.getByRole('button', { name: 'Lọc đặt phòng', exact: true }).click();
      const bookingFilter = page.getByRole('dialog', { name: 'Lọc đặt phòng', exact: true });
      const typeFilter = bookingFilter.getByRole('combobox', { name: 'Hạng phòng', exact: true });
      assert.equal(await typeFilter.inputValue(), 'type');
      await bookingFilter.getByRole('button', { name: 'Áp dụng', exact: true }).click();
      await page.getByRole('button', { name: /BK001/ }).waitFor();
      assert.equal(bookingSearches.at(-1).get('roomTypeId'), 'type');
      assert.equal(bookingSearches.at(-1).get('q'), 'Nguyễn An');
      await page.getByRole('button', { name: 'Lọc đặt phòng', exact: true }).click();
      await typeFilter.selectOption('');
      await bookingFilter.getByRole('button', { name: 'Áp dụng', exact: true }).click();
      await bookingSearch.fill('BK001');
      await page.getByRole('button', { name: 'Tìm', exact: true }).click();
      await page.getByRole('button', { name: /BK001/ }).click();
      const picker = page.locator('#operations-page');
      await picker.getByText('Hạng Gia Đình · Chờ nhận phòng', { exact: true }).waitFor();
      assert.equal(bookingSearches.at(-1).get('q'), 'BK001');
      assert.equal(bookingSearches.at(-1).has('roomTypeId'), false);
      await page.screenshot({ path: resolve(directory, 'booking-search-rooms.png') });
      await picker.getByRole('button', { name: 'Dùng đặt phòng này', exact: true }).click();
      await page.getByRole('button', { name: 'Nhận phòng 101', exact: true }).click();
      await page.getByRole('button', { name: /Nguyễn An Người lớn/ }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Nhập người ở', exact: true }).count(), 0);
      assert.equal(
        await page.getByText('Trần Bình', { exact: true }).count(),
        0,
        'already assigned guests cannot be selected',
      );
      await page.screenshot({ path: resolve(directory, 'extension-checkin-people.png') });
      assert.equal(
        await page.getByRole('button', { name: /Nguyễn An Người lớn/ }).getAttribute('aria-pressed'),
        'false',
        'guests are chosen once inside the room assignment',
      );
      await page.getByRole('button', { name: /Nguyễn An Người lớn/ }).click();
      handoff.write(
        'event: checkin-group\ndata: ' +
          JSON.stringify({ ...data, id: 'scan-during-draft', groupId: 'another-group', code: 'ZX90AB' }) +
          '\n\n',
      );
      await page.getByRole('button', { name: 'OK · Chọn đặt phòng', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      await page.getByRole('dialog').getByText('ZX90AB', { exact: true }).waitFor();
      assert.equal(await page.getByRole('dialog').count(), 1, 'canceling navigation retains the incoming scan');
      await page.getByRole('button', { name: 'Để sau', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByText('Chưa đủ thông tin đối chiếu', { exact: true }).waitFor();
      await page.getByText('Khách trên booking', { exact: true }).waitFor();
      await page.getByText('Khách đến nhận phòng', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: resolve(directory, 'booking-contact-comparison.png') });
      // The declarer may be the booking's guest: the desk answers before anything is sent, with nothing preselected.
      await page.getByText('Người khai báo có phải người đặt phòng không?', { exact: true }).waitFor();
      await page.getByText('CCCD ...3456', { exact: true }).waitFor();
      const sameGuestYes = page.getByRole('radio', { name: 'Đúng, là người này', exact: true });
      const sameGuestNo = page.getByRole('radio', { name: 'Không, người khác', exact: true });
      assert.equal(await sameGuestYes.getAttribute('aria-checked'), 'false');
      assert.equal(await sameGuestNo.getAttribute('aria-checked'), 'false');
      assert.equal(await page.getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).isDisabled(), false);
      await page.screenshot({ path: resolve(directory, 'same-guest-unanswered.png') });
      await page.getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await page.getByText('Chọn một đáp án để tiếp tục nhận phòng.', { exact: true }).waitFor();
      assert.equal(posted, undefined, 'an unanswered question sends nothing');
      await page.screenshot({ path: resolve(directory, 'same-guest-unanswered-error.png') });
      await sameGuestNo.click();
      assert.equal(await page.getByText('Chọn một đáp án để tiếp tục nhận phòng.', { exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await page.getByRole('img', { name: 'Mã QR truy cập dịch vụ lưu trú', exact: true }).waitFor();
      assert.deepEqual(posted.people, [{ identityId: 'identity-1' }], 'another person keeps today behaviour');
      assert.equal(posted.checkinGroupCode, 'AB12CD');
      await page.getByText('Nhận phòng thành công', { exact: true }).waitFor();
      assert.ok(
        await page.getByTestId('arrival-success').evaluate((node) => node.getBoundingClientRect().top >= 0),
        'success opens at the blossom instead of retaining the form scroll',
      );
      assert.equal(await page.getByRole('button', { name: 'Sao chép link', exact: true }).count(), 0);
      assert.deepEqual(errors, []);
      await page.screenshot({ path: resolve(directory, 'extension-stay-qr.png') });
      await page.getByRole('button', { name: 'Xem trạng thái đoàn', exact: true }).click();
      await page.getByText('Đã nhận đủ 2/2 khách trong đoàn', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Phòng 101 · Đã nhận', exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: /Chờ xếp phòng/ }).count(), 0);
      await page.screenshot({ path: resolve(directory, 'arrival-completed-folders.png') });
      const finishGroup = page.getByRole('button', { name: 'Hoàn tất', exact: true });
      assert.equal(await finishGroup.count(), 1, 'the group stays open after one room check-in');
      await finishGroup.click();
      await page.getByText('Đã nhận đủ 2/2 khách trong đoàn', { exact: true }).waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'Mã khai báo', exact: true }).waitFor();
      // Existing booking without an assigned room must explicitly choose a ready room.
      const resetGroup = () => {
        group.people = [{ ...person }];
        group.status = 'SUBMITTED';
        room.status = 'PENDING';
        room.reservationId = null;
        room.occupants = [];
        booking.status = 'CONFIRMED';
      };
      resetGroup();
      room.roomId = null;
      room.roomCode = null;
      await page.getByRole('button', { name: 'Mã khai báo', exact: true }).click();
      await page.getByLabel('Mã khai báo của khách', { exact: true }).fill('AB12CD');
      await page.getByRole('button', { name: 'Mở nhóm khách', exact: true }).click();
      await page.getByRole('button', { name: 'Chọn booking khác', exact: true }).click();
      await page.getByRole('button', { name: 'Tìm đặt phòng có sẵn', exact: true }).click();
      await page.getByLabel('SĐT, tên người đặt hoặc mã booking', { exact: true }).fill('BK001');
      await page.getByRole('button', { name: 'Tìm', exact: true }).click();
      await page.getByRole('button', { name: /BK001/ }).click();
      await page.getByRole('button', { name: 'Dùng đặt phòng này', exact: true }).click();
      await page.getByRole('button', { name: 'Chọn phòng cho phòng đặt 1', exact: true }).click();
      await page.getByRole('button', { name: '101', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByRole('button', { name: /Nguyễn An Người lớn/ }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByRole('radio', { name: 'Đúng, là người này', exact: true }).click();
      await page.getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await page.getByText('Nhận phòng thành công', { exact: true }).waitFor();
      assert.deepEqual(
        posted.people,
        [{ identityId: 'identity-1', guestId: 'guest' }],
        'the same person reuses the booking profile',
      );
      assert.ok(
        await page.getByTestId('arrival-success').evaluate((node) => node.getBoundingClientRect().top >= 0),
        'success opens at the blossom instead of retaining the form scroll',
      );
      assert.equal(await page.getByRole('button', { name: 'Sao chép link', exact: true }).count(), 0);
      assert.equal(posted.roomId, 'room');
      assert.equal('paymentMode' in posted, false, 'one room has no group way of paying to send');
      await page.getByRole('button', { name: 'Xem trạng thái đoàn', exact: true }).click();
      // A group's declaration carries its way of paying to the desk, which may change it before the first room is in.
      const reviewDeclaredGroup = async () => {
        resetGroup();
        await page.getByRole('button', { name: 'Đổi mã', exact: true }).click();
        await page.getByLabel('Mã khai báo của khách', { exact: true }).fill('AB12CD');
        await page.getByRole('button', { name: 'Mở nhóm khách', exact: true }).click();
        await page.getByRole('button', { name: 'Chọn booking khác', exact: true }).click();
        await page.getByRole('button', { name: 'Tìm đặt phòng có sẵn', exact: true }).click();
        await page.getByLabel('SĐT, tên người đặt hoặc mã booking', { exact: true }).fill('BK001');
        await page.getByRole('button', { name: 'Tìm', exact: true }).click();
        await page.getByRole('button', { name: /BK001/ }).click();
        await page.getByRole('button', { name: 'Dùng đặt phòng này', exact: true }).click();
        await page.getByRole('button', { name: 'Chọn phòng cho phòng đặt 1', exact: true }).click();
        await page.getByRole('button', { name: '101', exact: true }).click();
        await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
        await page.getByRole('button', { name: /Nguyễn An Người lớn/ }).click();
        await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      };
      group.paymentMode = 'SHARED_STAY';
      booking.rooms = [room, { ...room, id: 'room-2', status: 'PENDING' }];
      booking.folio = { folioId: 'folio', status: 'OPEN', total: 0, vat: 0, paid: 0, balance: 0 };
      await reviewDeclaredGroup();
      const declaredWay = page.getByRole('combobox', { name: 'Cách thanh toán của đoàn', exact: true });
      await declaredWay.waitFor();
      assert.match(await declaredWay.innerText(), /Trả chung - lưu trú/, 'the declared way of paying is shown');
      await page.screenshot({ path: resolve(directory, 'group-payment-declared.png'), animations: 'disabled' });
      await declaredWay.click();
      await page.getByRole('option', { name: /^Trả chung - toàn phần/ }).click();
      await page.getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await page.getByText('Nhận phòng thành công', { exact: true }).waitFor();
      assert.equal(posted.paymentMode, 'SHARED_ALL', 'the desk wins over the declaration');
      await page.getByRole('button', { name: 'Xem trạng thái đoàn', exact: true }).click();
      // Unchanged, the declaration goes through as the guest answered: the backend reads it from the group.
      await reviewDeclaredGroup();
      await declaredWay.waitFor();
      await page.getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await page.getByText('Nhận phòng thành công', { exact: true }).waitFor();
      assert.equal(posted.paymentMode, 'SHARED_STAY');
      await page.getByRole('button', { name: 'Xem trạng thái đoàn', exact: true }).click();
      delete group.paymentMode;
      booking.rooms = [room];
      booking.folio = null;
      // Native walk-in receives a Reservation from declared guests without creating a commercial Booking.
      resetGroup();
      group.preferredRoomTypeId = 'sold-out-type';
      group.preferredRoomTypeName = 'Hạng đã hết phòng';
      group.people.push({
        ...person,
        id: 'identity-3',
        role: 'MEMBER',
        person: { ...person.person, fullName: 'Phạm Minh', documentNumber: '001190123457' },
      });
      await page.getByRole('button', { name: 'Đổi mã', exact: true }).click();
      await page.getByLabel('Mã khai báo của khách', { exact: true }).fill('AB12CD');
      await page.getByRole('button', { name: 'Mở nhóm khách', exact: true }).click();
      const commercialBookingBeforeWalkIn = JSON.stringify(booking);
      await page.getByRole('button', { name: 'Tiếp tục xếp phòng', exact: true }).click();
      assert.equal(await page.getByLabel('Tìm phòng, hạng phòng', { exact: true }).count(), 0);
      await page.locator('#walk-in-check-out-time').fill('12:00');
      await page
        .getByText('Hạng phòng khách chọn chưa có phòng sẵn sàng. Xem hạng khác để tư vấn cho khách.', { exact: true })
        .waitFor();
      // D1: later steps stay pressable; going on without a room explains it on the rooms step.
      await page.getByRole('button', { name: 'Bước 2: Xếp khách', exact: true }).click();
      await page.getByText('Chọn một phòng đang sẵn sàng để tiếp tục.', { exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Bước 3: Xác nhận', exact: true }).isDisabled(), false);
      const checkoutTime = page.locator('#walk-in-check-out-time');
      await checkoutTime.evaluate((input) => {
        input.showPicker = () => {
          input.dataset.pickerOpened = 'true';
        };
      });
      await checkoutTime.click({ position: { x: 12, y: 12 } });
      assert.equal(
        await checkoutTime.getAttribute('data-picker-opened'),
        'true',
        'clicking the time text opens its picker',
      );
      assert.equal(await page.getByRole('button', { name: 'Chọn phòng 101', exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Xem tất cả hạng phòng', exact: true }).click();
      const lastRoomTile = page.getByRole('button', { name: 'Chọn phòng 150', exact: true });
      // Capture both positions after the filter has rendered; locator.evaluate below also waits for the tile.
      await lastRoomTile.waitFor({ state: 'visible' });
      const roomSearchBounds = await page.getByLabel('Tìm phòng, hạng phòng', { exact: true }).boundingBox();
      const pickerScroll = await lastRoomTile.evaluate((tile) => {
        for (let parent = tile.parentElement; parent; parent = parent.parentElement) {
          if (parent.scrollHeight > parent.clientHeight && globalThis.getComputedStyle(parent).overflowY === 'auto') {
            parent.scrollTop = parent.scrollHeight;
            return parent.scrollTop;
          }
        }
        return 0;
      });
      assert.ok(pickerScroll > 0, 'room tiles have their own bounded scroll area');
      const roomSearchAfter = await page.getByLabel('Tìm phòng, hạng phòng', { exact: true }).boundingBox();
      assert.ok(
        roomSearchBounds && roomSearchAfter && Math.abs(roomSearchBounds.y - roomSearchAfter.y) < 1,
        'room search remains fixed while tiles scroll',
      );
      await page.screenshot({ path: resolve(directory, 'walk-in-room-picker.png') });
      await page.getByRole('button', { name: 'Chọn phòng 101', exact: true }).click();
      assert.equal(await page.getByRole('dialog').count(), 0, 'standalone walk-in keeps selection inline');
      await page.getByRole('button', { name: 'Chọn phòng 102', exact: true }).click();
      await page.getByRole('button', { name: 'Chọn phòng 101', exact: true }).click();
      assert.equal(walkInPosted, undefined, 'changing rooms is only a draft');
      await page.getByRole('button', { name: 'Tiếp tục · Xếp khách', exact: true }).click();
      assert.equal(
        await page.getByRole('button', { name: /Phạm Minh Người lớn/ }).count(),
        1,
        'walk-in offers all unassigned guests without preselection',
      );
      await page.getByRole('button', { name: /Nguyễn An Người lớn/ }).click();
      assert.equal(walkInPosted, undefined, 'assigning a guest is still only a draft');
      await page.getByRole('button', { name: /Phạm Minh Người lớn/ }).click();
      await page.getByRole('button', { name: 'Xem lại · 1 phòng, 2 khách', exact: true }).click();
      await page.getByText('Còn 0 khách chờ.', { exact: true }).waitFor();
      // D1: different room types need the desk's acknowledgment; a press asks for it and receives nothing.
      await page.getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await page.getByText('Xác nhận chọn hạng phòng khác yêu cầu trước khi nhận phòng.', { exact: true }).waitFor();
      assert.equal(walkInPosted, undefined, 'different room types require deliberate desk acknowledgment');
      await page.getByRole('button', { name: 'Xác nhận chọn hạng phòng khác yêu cầu', exact: true }).click();
      await page.screenshot({ path: resolve(directory, 'walk-in-draft-review.png'), animations: 'disabled' });
      // Bottom toasts overlay content; dismiss the fixture's unavailable quote before using the covered action.
      for (const dismiss of await page
        .locator('[data-toast-layer]')
        .getByRole('button', { name: 'Đóng', exact: true })
        .all())
        await dismiss.click();
      const refused = page.waitForResponse(
        (response) => response.url().endsWith('/reservations/walk-in') && response.status() === 409,
      );
      await page.getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await refused;
      await page.getByText('Còn 0 khách chờ.', { exact: true }).waitFor();
      assert.equal(walkInPosted, undefined, 'failed confirmation does not lose the draft or receive a stay');
      await page.getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await page.getByText(/^Nhận phòng sớm: phụ thu 200[.,\s\u00a0]000/).waitFor();
      await page.getByText(/khách đến sớm 6 giờ 42 phút\.$/).waitFor();
      await page.screenshot({ path: resolve(directory, 'walk-in-early-surcharge.png'), animations: 'disabled' });
      assert.equal(walkInPosted, undefined, 'the early surcharge question receives no stay');
      // D1: the desk decides the early surcharge before resending; a press asks for the decision.
      await page.getByRole('button', { name: 'Xác nhận nhận phòng', exact: true }).click();
      await page.getByText('Chọn tính hoặc miễn phụ thu nhận phòng sớm.', { exact: true }).waitFor();
      assert.equal(walkInPosted, undefined, 'the desk decides the early surcharge before resending');
      await page.getByRole('radio', { name: 'Tính phụ thu', exact: true }).click();
      const finalConfirm = page.getByRole('button', { name: 'Xác nhận nhận phòng', exact: true });
      // The native review no longer repeats Booking contact fields. A short panel still exercises real form scrolling.
      await page.setViewportSize({ width: 320, height: 560 });
      await finalConfirm.scrollIntoViewIfNeeded();
      // Force the realistic long-form position before receiving; the success screen itself must restore the top.
      assert.ok(
        await finalConfirm.evaluate((node) => {
          for (let parent = node.parentElement; parent; parent = parent.parentElement)
            if (parent.scrollTop > 0) return true;
          return false;
        }),
        'the long receive form has scrolled before success',
      );
      const committedAvailability = page.waitForResponse(
        (response) => nativeAdmissions === 1 && new URL(response.url()).pathname.endsWith('/availability'),
      );
      const committedGroup = page.waitForResponse(
        (response) => nativeAdmissions === 1 && new URL(response.url()).pathname.includes('/checkin-groups/'),
      );
      await finalConfirm.click();
      await Promise.all([committedAvailability, committedGroup]);
      const retryAdmission = page.getByRole('button', { name: 'Thử lại yêu cầu nhận phòng', exact: true });
      await retryAdmission.waitFor();
      assert.equal(walkInAttempts, 3, 'an uncertain network outcome is never retried automatically');
      assert.equal(nativeAdmissions, 1, 'the first admission really committed before its response was lost');
      assert.equal(
        await finalConfirm.isDisabled(),
        true,
        'the desk cannot start another intent while resolving the committed one',
      );
      assert.ok(
        group.people.every((entry) => entry.reservationId === 'native-stay'),
        'refetched identities are already assigned',
      );
      await page.screenshot({ path: resolve(directory, 'native-reception-lost-response.png'), animations: 'disabled' });
      await page.setViewportSize({ width: 320, height: 420 });
      await retryAdmission.scrollIntoViewIfNeeded();
      assert.ok(
        await retryAdmission.evaluate((node) => {
          for (let parent = node.parentElement; parent; parent = parent.parentElement)
            if (parent.scrollTop > 0) return true;
          return false;
        }),
        'the receipt retry also restores a genuinely scrolled review',
      );
      await retryAdmission.click();
      await page.getByText('Nhận phòng thành công', { exact: true }).waitFor();
      assert.deepEqual(
        walkInBodies[3],
        walkInBodies[2],
        'explicit retry replays the exact captured body after authoritative refetch changed the draft',
      );
      assert.equal(nativeAdmissions, 1, 'receipt recovery never receives a second stay');
      await page.getByTestId('arrival-success').getByText('Nguyễn An', { exact: true }).waitFor();
      await page.getByTestId('arrival-success').getByText('Phạm Minh', { exact: true }).waitFor();
      assert.equal(walkInPosted.applyEarlySurcharge, true, 'the same walk-in is resent with the surcharge applied');
      assert.ok(
        await page.getByTestId('arrival-success').evaluate((node) => node.getBoundingClientRect().top >= 0),
        'success opens at the blossom instead of retaining the form scroll',
      );
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(qrAttempts, 0, 'native receipt uses its returned credential without generating another QR');
      assert.equal(await page.getByRole('button', { name: 'Tải lại QR', exact: true }).count(), 0);
      assert.equal(
        new Set(walkInKeys).size,
        1,
        'conflict, surcharge confirmation and response recovery retain the same reception intent',
      );
      assert.ok(typeof walkInKeys[0] === 'string' && walkInKeys[0].length > 0);
      assert.equal(
        JSON.stringify(booking),
        commercialBookingBeforeWalkIn,
        'standalone reception does not mutate the existing Booking',
      );
      assert.equal(
        requests.some(
          (request) =>
            request === 'POST /api/booking/accommodations/hotel/bookings/walk-in/check-in' ||
            request === 'POST /api/booking/accommodations/hotel/bookings/walk-in',
        ),
        false,
      );
      assert.equal(
        requests.some((request) => request === 'POST /api/booking/accommodations/hotel/reservations/native-stay/qr'),
        false,
      );
      await page.getByRole('img', { name: 'Mã QR truy cập dịch vụ lưu trú', exact: true }).first().waitFor();
      await page.waitForFunction(
        () =>
          Array.from(globalThis.document.querySelectorAll('[data-testid="arrival-success"] img')).filter(
            (image) => !image.closest('[aria-hidden="true"]'),
          ).length === 1,
      );
      assert.equal(walkInAttempts, 4, 'native success follows the four explicit attempts, including receipt recovery');
      assert.equal(await page.getByTestId('arrival-success').count(), 1);
      const issuedQr = await page.getByTestId('arrival-success').getByRole('img').getAttribute('src');
      const issuedAttempts = qrAttempts;
      const printOpened = context.waitForEvent('page');
      await page.getByRole('button', { name: 'In mã QR', exact: true }).click();
      assert.equal(
        await page.getByRole('dialog', { name: 'In mã QR', exact: true }).count(),
        0,
        'direct print has no app preview',
      );
      const qrPaper = await printOpened;
      await qrPaper.locator('img').waitFor();
      const printedStay = await qrPaper.locator('img').evaluate(async (image) => {
        await image.decode();
        const canvas = globalThis.document.createElement('canvas');
        canvas.width = Math.min(800, image.naturalWidth);
        canvas.height = Math.round((image.naturalHeight * canvas.width) / image.naturalWidth);
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let grayscale = '';
        for (let index = 0; index < rgba.length; index += 4)
          grayscale += String.fromCharCode((rgba[index] + 2 * rgba[index + 1] + rgba[index + 2]) / 4);
        return { width: canvas.width, height: canvas.height, grayscale: globalThis.btoa(grayscale) };
      });

      const stayBitmap = new BinaryBitmap(
        new HybridBinarizer(
          new RGBLuminanceSource(Buffer.from(printedStay.grayscale, 'base64'), printedStay.width, printedStay.height),
        ),
      );
      assert.equal(
        new QRCodeReader().decode(stayBitmap).getText(),
        'https://guest.example/#access_token=native-test',
        'the printed stay QR contains the original guest credential',
      );
      await qrPaper.screenshot({ path: resolve(directory, 'arrival-qr-printed.png') });
      await qrPaper.close();
      assert.equal(await page.getByTestId('arrival-success').getByRole('img').getAttribute('src'), issuedQr);
      assert.equal(qrAttempts, issuedAttempts, 'printing neither rotates the credential nor repeats check-in');
      assert.equal(walkInAttempts, 4);

      assert.equal(await page.getByRole('button', { name: 'Sao chép link', exact: true }).count(), 0);
      await page.screenshot({
        path: resolve(directory, 'walk-in-success.png'),
        animations: 'disabled',
        fullPage: true,
      });
      await page.setViewportSize({ width: 320, height: 740 });
      assert.ok(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth));
      const headingBeforeScroll = await page.locator('#operation-heading').boundingBox();
      const finish = page.getByRole('button', { name: 'Xem trạng thái đoàn', exact: true });
      await finish.scrollIntoViewIfNeeded();
      const finishBounds = await finish.boundingBox();
      const headingAfterScroll = await page.locator('#operation-heading').boundingBox();
      assert.ok(
        headingBeforeScroll && headingAfterScroll && Math.abs(headingBeforeScroll.y - headingAfterScroll.y) < 1,
        'back/title header remains fixed while the success body scrolls',
      );
      assert.ok(
        finishBounds && finishBounds.y >= 0 && finishBounds.y + finishBounds.height <= 740,
        'the receipt scrolls to its final action',
      );
      assert.equal(
        await page.getByRole('button', { name: 'Thu tiền', exact: true }).count(),
        0,
        'arrival receipt has no financial actions',
      );
      await page.getByRole('img', { name: 'Mã QR truy cập dịch vụ lưu trú', exact: true }).first().waitFor();
      await page.waitForFunction(
        () =>
          Array.from(globalThis.document.querySelectorAll('[data-testid="arrival-success"] img')).filter(
            (image) => !image.closest('[aria-hidden="true"]'),
          ).length === 1,
      );
      assert.equal(walkInPosted.roomId, 'room');
      assert.deepEqual(walkInPosted.people, [{ identityId: person.id }, { identityId: 'identity-3' }]);
      assert.equal('booker' in walkInPosted, false);
      assert.equal('rooms' in walkInPosted, false);
      assert.equal('idempotencyKey' in walkInPosted, false, 'reception key belongs in the HTTP header');
      assert.equal(walkInPosted.checkinGroupCode, 'AB12CD');

      // A declared arrival returns to its completed group before reception deliberately closes it.
      await page.getByRole('button', { name: 'Xem trạng thái đoàn', exact: true }).click();
      await page.getByText('Đã nhận đủ 2/2 khách trong đoàn', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Hoàn tất', exact: true }).click();
      await page.getByRole('button', { name: 'Mã khai báo', exact: true }).waitFor();
      await page
        .getByRole('navigation', { name: 'Vận hành' })
        .getByRole('button', { name: 'Lưu trú', exact: true })
        .click();
      // The occupied room in the stay grid opens the view-only stay detail.
      await page.getByRole('button', { name: 'Phòng 101', exact: true }).click();
      await page.getByText('NATIVE01', { exact: true }).waitFor();
      await page.getByText('Đang ở', { exact: true }).first().waitFor();
      for (const name of ['Chi phí', 'Dịch vụ', 'Gia hạn', 'Đổi phòng', 'Thêm dịch vụ', 'Trả phòng', 'Thu tiền'])
        assert.equal(await page.getByRole('button', { name, exact: true }).count(), 0, name + ' is not offered');
      await page.getByRole('button', { name: 'Hiển thị mã QR', exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'stay-detail-after-walk-in.png'), animations: 'disabled' });
      // The guest QR opens in a modal over the detail; a failed generation shows no stale credential and retries.
      const qrFailure = page.waitForResponse(
        (response) => response.url().endsWith('/reservations/native-stay/qr') && response.status() === 503,
      );
      await page.getByRole('button', { name: 'Hiển thị mã QR', exact: true }).click();
      const stayQr = page.getByRole('dialog', { name: 'Mã QR dịch vụ', exact: true });
      await qrFailure;
      assert.equal(
        await stayQr.getByRole('img', { name: 'Mã QR truy cập dịch vụ lưu trú', exact: true }).count(),
        0,
        'failed generation exposes no stale credential',
      );
      await stayQr.getByRole('button', { name: 'Tải lại QR', exact: true }).click();
      await stayQr.getByRole('img', { name: 'Mã QR truy cập dịch vụ lưu trú', exact: true }).first().waitFor();
      await stayQr.getByText(/^Phòng 101( · .+)?$/).waitFor();
      assert.equal(qrAttempts, 2, 'the QR retries only the credential request');
      await page.screenshot({ path: resolve(directory, 'stay-detail-qr-retry.png'), animations: 'disabled' });
      await stayQr.getByRole('button', { name: 'Đóng', exact: true }).click();
      // An external PMS hotel opens the same view-only detail of the same stay.
      pmsProfileId = 'EXTERNAL';
      await page.reload();
      await sidebar.getByRole('button', { name: 'Lưu trú', exact: true }).click();
      await page.getByRole('button', { name: 'Phòng 101', exact: true }).click();
      await page.getByText('NATIVE01', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Hiển thị mã QR', exact: true }).waitFor();
      pmsProfileId = 'StayFlow';
      await page.reload();
      assert.equal(paymentsPosted, 0);
      assert.equal(folio.balance, 500000, 'the native stay never reads or changes the legacy Booking account');
      assert.equal(nativeFolioReads.length, 0, 'the extension never reads the stay account');
      // The request originates outside Extension. Reception only reads its recorded progress from Dispatch.
      checkoutPending = true;
      await sidebar.getByRole('button', { name: 'Công việc', exact: true }).click();
      await page.getByRole('button', { name: 'Xem tiến trình trả phòng 101', exact: true }).click();
      const checkoutDetail = page.getByRole('dialog', { name: 'Tiến trình trả phòng', exact: true });
      await checkoutDetail.getByText('1/3', { exact: true }).waitFor();
      assert.equal(
        await checkoutDetail.getByRole('button', { name: /Bắt đầu trả phòng|Hủy trả phòng|Thu tiền/ }).count(),
        0,
      );
      assert.equal(nativeCheckoutPosted, undefined, 'Reading native milestones must never post checkout');
      assert.equal(
        requests.some((request) => request.includes('/bookings/native-stay')),
        false,
      );
      await page.screenshot({
        path: resolve(directory, 'native-checkout-actual-reservation.png'),
        animations: 'disabled',
      });
      await checkoutDetail.getByLabel('Đóng', { exact: true }).click();
      assert.equal(nativeFolio.payments.length, 0, 'Reading checkout records no payment');
      await sidebar.getByRole('button', { name: 'Lưu trú', exact: true }).click();
      await page.getByRole('button', { name: 'Kết ca', exact: true }).click();
      const endDialog = page.getByRole('dialog', { name: 'Kết thúc ca làm việc', exact: true });
      const shiftRing = endDialog.getByRole('timer');
      assert.match((await shiftRing.getAttribute('aria-label')) ?? '', /^Ca còn \d\d:\d\d$/);
      assert.match((await shiftRing.textContent()) ?? '', /^\d\d:\d\dcòn lại$/);
      await endDialog.getByText(/^Ca \d\d:\d\d – \d\d:\d\d$/).waitFor();
      // DAR-146: the countdown must not be clipped by the scrolling dialog body.
      const shiftDigits = await shiftRing.getByText(/^\d\d:\d\d$/).evaluate((element) => {
        const style = globalThis.getComputedStyle(element);
        const box = element.getBoundingClientRect();
        const body = element.closest('[data-dialog-body]').getBoundingClientRect();
        return {
          fontSize: parseFloat(style.fontSize),
          lineHeight: parseFloat(style.lineHeight),
          boxHeight: box.height,
          inside: box.top >= body.top && box.bottom <= body.bottom,
        };
      });
      assert.ok(shiftDigits.lineHeight >= shiftDigits.fontSize, 'countdown line height clears its glyphs');
      assert.ok(shiftDigits.boxHeight >= shiftDigits.fontSize, 'countdown box is as tall as its glyphs');
      assert.ok(shiftDigits.inside, 'countdown sits inside the dialog body');
      await page.screenshot({ path: resolve(directory, 'end-shift-dialog-390.png'), animations: 'disabled' });
      await endDialog.getByRole('button', { name: 'Tiếp tục làm việc', exact: true }).click();
      assert.equal(stopCount, 0, 'cancelling end-shift does not stop work');
      await page.getByRole('button', { name: 'Kết ca', exact: true }).click();
      await endDialog.getByRole('button', { name: 'Xác nhận kết thúc ca', exact: true }).click();
      await page.getByLabel('Tìm phòng, khách, mã lưu trú', { exact: true }).waitFor();
      assert.equal(
        await page.getByTestId('arrival-success').count(),
        0,
        'ending a shift does not restore an old arrival receipt',
      );
      const offDutyClock = sidebar.getByRole('button', { name: 'Bắt đầu ca làm việc', exact: true });
      await offDutyClock.waitFor();
      const ring = offDutyClock.locator('[data-remind]');
      expect(await ring.evaluate((element) => globalThis.getComputedStyle(element).animationDuration)).toBe('3s');
      expect(
        await ring.locator(':scope > span').evaluate((element) => globalThis.getComputedStyle(element).backgroundColor),
      ).toBe('rgb(220, 38, 38)');
      expect(await ring.locator('svg').evaluate((element) => globalThis.getComputedStyle(element).stroke)).toBe(
        'rgb(255, 255, 255)',
      );
      await page.emulateMedia({ reducedMotion: 'reduce' });
      expect(await ring.evaluate((element) => globalThis.getComputedStyle(element).animationName)).toBe('none');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      // Check the entire reminder cycle: rotated corners used to widen the scrollable account rail for a few frames.
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        const fits = await ring.evaluate(async (element) => {
          const animation = element.getAnimations()[0];
          animation.pause();
          let fits = true;
          try {
            for (let time = 0; time <= 3000; time += 50) {
              animation.currentTime = time;
              await new Promise(globalThis.requestAnimationFrame);
              const rail = element.closest('.operations-sidebar');
              fits &&= rail.scrollWidth <= rail.clientWidth;
              fits &&= globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth;
            }
          } finally {
            animation.play();
          }
          return fits;
        });
        expect(fits).toBe(true);
      }
      await page.setViewportSize({ width: 320, height: 844 });
      expect(await page.getByRole('heading', { name: 'Ca làm việc', exact: true }).count()).toBe(0);
      expect(await page.getByRole('button', { name: 'Nhận khách', exact: true }).count()).toBe(0);
      await page.screenshot({ path: resolve(directory, 'work-shift-off-duty.png'), animations: 'disabled' });
      await offDutyClock.click();
      const clockDialog = page.getByRole('dialog', { name: 'Bắt đầu ca', exact: true });
      await clockDialog.waitFor();
      expect(await ring.evaluate((element) => globalThis.getComputedStyle(element).animationName)).toBe('none');
      await page.screenshot({ path: resolve(directory, 'work-shift-start-modal.png'), animations: 'disabled' });
      await clockDialog.getByRole('button', { name: 'Đóng', exact: true }).click();
      await expect
        .poll(() => offDutyClock.evaluate((element) => element === globalThis.document.activeElement))
        .toBe(true);
      // The sidebar clock is the single entry to duty; off-duty reads remain available.
      await offDutyClock.click();
      const startDialog = page.getByRole('dialog', { name: 'Bắt đầu ca', exact: true });
      await startDialog.getByRole('radio', { name: '4 giờ', exact: true }).click();
      await startDialog.getByRole('button', { name: 'Bắt đầu ca', exact: true }).click();
      await startDialog.waitFor({ state: 'detached' });
      const resumedClock = sidebar.getByRole('button', { name: 'Kết ca', exact: true });
      await resumedClock.waitFor();
      expect(await resumedClock.textContent()).toBe('04:00');
      expect(await resumedClock.getAttribute('title')).toContain('Đang trong ca · 4 giờ');
      expect(
        await resumedClock
          .locator('[data-remind]')
          .evaluate((element) => globalThis.getComputedStyle(element).animationName),
      ).toBe('none');
      await expect
        .poll(() =>
          resumedClock.evaluate((button) => {
            const clock = button.getBoundingClientRect();
            const profile = globalThis.document.querySelector('[aria-label="Hồ sơ cá nhân"]').getBoundingClientRect();
            const clockGroup = button.parentElement.getBoundingClientRect();
            return (
              clock.right <= globalThis.innerWidth &&
              Math.abs(clock.x + clock.width / 2 - profile.x - profile.width / 2) <= 1 &&
              profile.top >= clockGroup.bottom &&
              profile.top - clockGroup.bottom <= 4
            );
          }),
        )
        .toBe(true);
      assert.equal(
        await page.getByText('Bắt đầu ca làm việc để thực hiện thao tác nghiệp vụ.', { exact: true }).count(),
        0,
      );
      assert.equal(paymentsPosted, 0, 'resuming the destination never posts a payment');
      assert.equal(startedDuration, 4);
      assert.equal(stopCount, 1);
      await page.screenshot({ path: resolve(directory, 'work-shift-status-320.png'), animations: 'disabled' });
      // A failed duty read preserves the room rack but cannot unlock a duty-only action.
      dutyFailure = true;
      await page.reload();
      await page.getByLabel('Tìm phòng, khách, mã lưu trú', { exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Kết ca', exact: true }).count(), 0);
      expect(await page.getByRole('button', { name: 'Nhận khách', exact: true }).count()).toBe(0);
      await offDutyClock.click();
      await clockDialog.getByRole('button', { name: 'Thử lại', exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'work-shift-error.png'), animations: 'disabled' });
      currentDuty = { ...currentDuty, shift: null };
      dutyFailure = false;
      await clockDialog.getByRole('button', { name: 'Thử lại', exact: true }).click();
      await clockDialog.getByRole('radio', { name: '4 giờ', exact: true }).waitFor();
      await clockDialog.getByRole('button', { name: 'Đóng', exact: true }).click();
      // Exempt access follows backend metadata, even without an active shift.
      dutyExempt = true;
      await page.reload();
      await page.getByLabel('Tìm phòng, khách, mã lưu trú', { exact: true }).waitFor();
      dutyExempt = false;
      currentDuty = staffDutyFixture(identity, new Date().toISOString(), new Date(Date.now() + 3600000).toISOString());
      rejectRoomReads = true;
      await page.reload();
      await page
        .getByRole('navigation', { name: 'Vận hành' })
        .getByRole('button', { name: 'Lưu trú', exact: true })
        .click();
      await offDutyClock.waitFor();
      assert.ok(dutyRejections > 0, 'backend duty rejection was exercised');
      rejectRoomReads = false;
      expect(await page.getByRole('button', { name: 'Nhận khách', exact: true }).count()).toBe(0);
      // Expiry locks duty-only actions at the deadline while keeping the room rack readable.
      currentDuty = staffDutyFixture(identity, new Date().toISOString(), new Date(Date.now() + 6000).toISOString());
      await page.reload();
      await page.getByLabel('Tìm phòng, khách, mã lưu trú', { exact: true }).waitFor();
      await offDutyClock.waitFor({ timeout: 15000 });
      assert.equal(await page.getByLabel('Tìm phòng, khách, mã lưu trú', { exact: true }).count(), 1);
      expect(await page.getByRole('button', { name: 'Nhận khách', exact: true }).count()).toBe(0);
      assert.deepEqual(errors, []);
      // The duty read and the first QR are refused with a 503 on purpose, the only failures the app counts.
      await expect.poll(() => [...new Set(reports)]).toEqual(['api_5xx']);
      console.log(
        JSON.stringify({
          passed: true,
          selectedPeople: walkInPosted.people.length,
          code: posted.checkinGroupCode,
          qrPrintedPreview: true,
          duplicateModalCount: 1,
        }),
      );
    } catch (error) {
      console.error(error);
      console.error(
        JSON.stringify({
          walkInAttempts,
          nativeAdmissions,
          receptionKeyCount: new Set(walkInKeys).size,
          paymentsPosted,
        }),
      );
      const panel = context?.pages().find((page) => page.url().endsWith('/sidepanel.html'));
      await panel?.screenshot({ path: resolve(directory, 'sidebar-failure.png') });
      throw error;
    } finally {
      await context?.close();
      for (const stream of streams) stream.end();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    await verifyPaymentLayouts();
  },
  180000,
);
