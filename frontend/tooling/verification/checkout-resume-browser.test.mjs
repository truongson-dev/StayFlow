import { listenExtensionFixture } from './socket-relay.mjs';
import { chromium } from 'playwright';
import { it } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { browserOptions } from './browser-fixture';
import { staffAccessFixture, staffDutyFixture } from './staff-duty-fixture.mjs';

const fixtureApiOrigin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;

it.runIf(process.env.FE_CHECKOUT_RESUME_BROWSER_TEST === '1')(
  'reads checkout milestones in Work, refreshes on reopen and never exposes financial mutations',
  async () => {
    const now = new Date().toISOString();
    const later = new Date(Date.now() + 86400000).toISOString();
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
      email: 'desk@example.test',
      name: 'Lễ tân',
      accommodationName: null,
      roomCode: null,
      roleCodes: ['receptionist'],
      permissionCodes: [
        'property.accommodation.read',
        'booking.booking.read',
        'booking.stay.check_out',
        'staff.account.read',
        'task.task.read',
        'task.task.complete',
      ],
    };
    const booking = {
      id: 'booking',
      accommodationId: 'hotel',
      code: 'BK-RESUME',
      status: 'CHECKED_IN',
      source: 'DIRECT',
      booker: { guestId: 'guest', fullName: 'Khách demo', erased: false },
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
      roomsTotal: null,
      rooms: [
        {
          id: 'booking-room',
          roomTypeId: 'type',
          roomId: 'room',
          roomCode: '104',
          ratePlan: 'DAY',
          nights: 1,
          stayFrom: now.slice(0, 10),
          stayUntil: later.slice(0, 10),
          baseAmount: null,
          roomTotal: null,
          status: 'IN_HOUSE',
          reservationId: null,
          checkedInAt: now,
          checkedOutAt: null,
          occupants: [],
        },
      ],
      folio: null,
    };
    let workflow = {
      id: 'attempt-1',
      triggerSource: 'GUEST',
      initiatedAt: now,
      inspectionRequired: false,
      inspectionTaskIds: [],
      chargesRecordedAt: now,
    };
    const folio = {
      id: 'folio',
      bookingId: 'booking',
      status: 'OPEN',
      closedAt: null,
      subtotal: 825000,
      vat: 50000,
      total: 875000,
      paid: 0,
      balance: 875000,
      payments: [],
      transfers: [],
      createdAt: now,
      updatedAt: now,
      charges: [
        {
          id: 'room-charge',
          type: 'ROOM',
          description: 'Deluxe hướng phố',
          quantity: 1,
          unitAmount: 625000,
          amount: 625000,
          vatPercent: 8,
          vatAmount: 50000,
          refType: null,
          refId: null,
          originReservationId: 'room-1',
          createdBy: null,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'extra-charge',
          type: 'EXTRA',
          description: 'Bồi thường vật dụng không chịu thuế',
          quantity: 2,
          unitAmount: 100000,
          amount: 200000,
          vatPercent: null,
          vatAmount: 0,
          refType: 'CHECKOUT_EXTRA',
          refId: 'booking:0',
          originReservationId: 'room-1',
          createdBy: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
    };
    const posts = [];
    const bookingPosts = [];
    let settled = true;
    let failRead = false;
    let failCharges = false;
    let holdFolio = null;
    let cashBlocked = false;
    let cashReceived = false;
    let checkoutReads = 0;
    let pendingReads = 0;
    const streams = new Set();
    let updateChargeFixture = false;
    const server = createServer(async (req, res) => {
      const url = new URL(req.url, fixtureApiOrigin);
      const path = url.pathname;
      if (req.method === 'POST' && path.startsWith('/api/booking/')) bookingPosts.push(path);
      const json = (value) => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(value));
      };
      if (path.endsWith('/stream')) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write('event: ready\ndata: {"accommodationId":"hotel"}\n\n');
        streams.add(res);
        req.on('close', () => streams.delete(res));
        return;
      }
      if (req.method === 'POST' && path.endsWith('/checkout/charges')) {
        posts.push(path);
        if (failCharges) {
          res.statusCode = 503;
          return json({ code: 'SERVICE_UNAVAILABLE', message: 'Unable to save charges' });
        }
        if (updateChargeFixture) {
          let body = '';
          for await (const chunk of req) body += chunk;
          const input = JSON.parse(body);
          folio.charges = [
            folio.charges[0],
            ...input.lines.map((line, index) => ({
              id: 'added-' + index,
              type: 'EXTRA',
              description: line.description,
              quantity: line.quantity,
              unitAmount: line.unitAmount,
              amount: line.quantity * line.unitAmount,
              vatPercent: line.vat === 'NONE' ? null : line.vat === 'FULL_RATE' ? 10 : 8,
              vatAmount:
                line.quantity * line.unitAmount * (line.vat === 'NONE' ? 0 : line.vat === 'FULL_RATE' ? 0.1 : 0.08),
              refType: 'CHECKOUT_EXTRA',
              refId: 'booking:' + index,
              originReservationId: 'room-1',
              createdBy: null,
              createdAt: now,
              updatedAt: now,
            })),
          ];
        }
        workflow.chargesRecordedAt = now;
        return json({
          bookingId: booking.id,
          bookingStatus: booking.status,
          checkout: { triggerSource: 'RECEPTION', ...workflow },
          settled,
        });
      }
      if (req.method === 'POST' && path.endsWith('/checkout/key-returned') && !cashBlocked) {
        posts.push(path);
        workflow.keyReturnedAt = now;
        return json({
          bookingId: booking.id,
          bookingStatus: booking.status,
          checkout: { triggerSource: 'RECEPTION', ...workflow },
          settled,
        });
      }
      if (req.method === 'POST' && path.endsWith('/checkout/finalize') && !cashBlocked) {
        posts.push(path);
        workflow.finalizedAt = now;
        booking.status = 'CHECKED_OUT';
        return json({
          bookingId: booking.id,
          bookingStatus: booking.status,
          checkout: { triggerSource: 'RECEPTION', ...workflow },
          settled,
        });
      }
      if (req.method === 'POST' && path.includes('/checkout/')) {
        posts.push(path);
        res.statusCode = 409;
        return json({
          code: cashBlocked ? 'BOOKING_CHECKOUT_CASH_PENDING' : 'FIXTURE_WRITE',
          message: 'Controlled fixture',
          details: { staffNames: 'Buồng phòng', amount: '30000' },
        });
      }
      if (req.method === 'POST' && path.endsWith('/cash-received')) {
        posts.push(path);
        cashReceived = true;
        cashBlocked = false;
        folio.paid = folio.total;
        folio.balance = 0;
        folio.payments.push({
          id: 'cash-payment',
          kind: 'PAYMENT',
          amount: 30000,
          method: 'CASH',
          folioId: folio.id,
          reference: 'SO-CASH',
          cashEntryId: 'cash-entry',
          cashShiftId: 'cash-shift',
          debtId: null,
          receivedBy: { type: 'STAFF', id: 'staff' },
          paidAt: now,
          note: null,
          createdAt: now,
          createdBy: null,
        });
        return json({
          id: 'cash-order',
          code: 'SO-CASH',
          type: 'FNB',
          bookingId: booking.id,
          customerName: null,
          status: 'SERVED',
          total: 30000,
          guestTotal: 30000,
          paymentMethod: null,
          cashEntryId: 'cash-entry',
          note: null,
          items: [],
          version: 2,
          createdBy: { type: 'GUEST', id: 'guest' },
          servedAt: now,
          cancelledAt: null,
          cancelReason: null,
          createdAt: now,
          updatedAt: now,
          reservationId: 'reservation',
          taskId: 'inspection',
          settlement: 'CASH',
          cash: {
            collectedBy: 'Buồng phòng',
            amount: 30000,
            collectedAt: now,
            paymentId: 'cash-payment',
            receivedAt: now,
          },
          bookingCode: booking.code,
          guestName: 'Khách demo',
        });
      }
      if (path.endsWith('/cash-shifts/current'))
        return json({
          mode: 'DAILY',
          businessDate: now.slice(0, 10),
          shift: {
            id: 'cash-shift',
            businessDate: now.slice(0, 10),
            sequence: 1,
            modeAtOpen: 'DAILY',
            status: 'OPEN',
            openingCash: 0,
            cashIn: 0,
            cashOut: 0,
            entryCount: 0,
            expectedCash: 0,
            countedCash: null,
            variance: null,
            countedDenominations: null,
            closeMethod: null,
            openNote: null,
            handoverNote: null,
            openedBy: { type: 'STAFF', id: 'staff' },
            closedBy: null,
            openedAt: now,
            closedAt: null,
            overdue: false,
          },
        });
      if (path.endsWith('/service-orders'))
        return json({
          items: cashBlocked
            ? [
                {
                  id: 'cash-order',
                  code: 'SO-CASH',
                  type: 'FNB',
                  bookingId: 'booking',
                  customerName: null,
                  status: 'SERVED',
                  total: 30000,
                  guestTotal: 30000,
                  paymentMethod: null,
                  cashEntryId: null,
                  note: null,
                  items: [],
                  version: 1,
                  createdBy: { type: 'GUEST', id: 'guest' },
                  servedAt: now,
                  cancelledAt: null,
                  cancelReason: null,
                  createdAt: now,
                  updatedAt: now,
                  taskId: 'inspection',
                  settlement: 'CASH',
                  cash: {
                    collectedBy: 'housekeeper',
                    amount: 30000,
                    collectedAt: now,
                    paymentId: cashReceived ? 'cash-payment' : null,
                    receivedAt: cashReceived ? now : null,
                  },
                },
              ]
            : [],
          page: 0,
          size: 100,
          hasNext: false,
        });
      if (path.endsWith('/folio') || path.endsWith('/folios')) {
        const accounts = {
          mode: 'SHARED_ALL',
          folios: [{ folio, rooms: [{ reservationId: 'stay', kinds: ['STAY', 'SERVICE'] }] }],
        };
        if (holdFolio) return holdFolio(() => json(accounts));
        return json(accounts);
      }
      if (path.endsWith('/tasks/inspection/activities'))
        return json({
          items: [
            {
              id: 'activity',
              actorStaffId: 'staff',
              actorReservationId: null,
              action: 'complete',
              details: { note: 'Đã kiểm tra minibar, ghi nhận hai vật dụng cần bồi thường.' },
              occurredAt: now,
            },
          ],
          page: 0,
          size: 20,
          hasNext: false,
        });
      if (path.endsWith('/tasks/inspection/attachments')) return json([]);
      if (path.endsWith('/tasks/inspection'))
        return json({
          id: 'inspection',
          accommodationId: 'hotel',
          roomId: 'room',
          reservationId: null,
          category: 'house-keeping',
          content: 'Kiểm tra phòng 104',
          status: 'completed',
          createdByStaffId: 'staff',
          ownerStaffId: 'staff',
          origin: 'manual',
          canClaim: false,
          createdAt: now,
          updatedAt: now,
        });

      if (path.endsWith('/refresh')) return json(session);
      if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
      if (path === '/api/authentication/me') return json(identity);
      if (path.endsWith('/staff/roster')) return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path.endsWith('/staff')) return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path.endsWith('/work-shifts/current')) return json(staffDutyFixture(identity, now, later));
      if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
      if (path === '/api/property/accommodations/hotel')
        return json({
          id: 'hotel',
          ownerId: 'owner',
          name: 'Khách sạn demo',
          code: 'DEMO',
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
      if (path.endsWith('/checkout-chat'))
        return json({
          channelId: '11111111-1111-4111-8111-111111111111',
          receptionist: { id: identity.id, name: identity.name },
          readOnly: false,
        });
      if (path.includes('/channels/') && path.endsWith('/messages')) return json([]);
      if (path.endsWith('/bookings/booking/checkout')) {
        checkoutReads++;
        if (failRead) {
          res.statusCode = 503;
          return json({ code: 'UNAVAILABLE', message: 'Temporary interruption' });
        }
        return json({
          bookingId: booking.id,
          bookingStatus: booking.status,
          checkout: workflow
            ? { triggerSource: 'RECEPTION', initiatedAt: now, inspectionRequired: false, ...workflow }
            : null,
          settled,
        });
      }
      if (path.endsWith('/bookings/booking')) return json(booking);
      if (path.endsWith('/bookings')) {
        const pending = url.searchParams.get('checkoutPending') === 'true';
        if (pending) pendingReads++;
        return json({
          items: pending
            ? [
                {
                  ...booking,
                  bookerGuestId: 'guest',
                  bookerName: 'Khách demo',
                  roomCodes: ['101'],
                  roomCount: 1,
                },
              ]
            : [],
          page: 0,
          size: 10,
          hasNext: false,
        });
      }
      if (path.endsWith('/tasks') || path.endsWith('/requests'))
        return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path.endsWith('/unread-count')) return json({ count: 0 });
      if (path.endsWith('/notifications')) return json({ items: [], nextCursor: null });
      res.statusCode = 404;
      return json({ code: 'NOT_FOUND', message: 'Fixture unavailable' });
    });
    await listenExtensionFixture(server, fixtureApiOrigin);
    const extension = resolve(process.env.FE_CHECKOUT_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/checkout-resume-browser');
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
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto('chrome-extension://' + new URL(worker.url()).host + '/sidepanel.html');
      const key =
        'stayflow.session.v1.' +
        Array.from(JSON.stringify([fixtureApiOrigin, 'global']))
          .map((c) => c.charCodeAt(0).toString(16).padStart(4, '0'))
          .join('');
      await page.evaluate(
        async ({ key, session }) =>
          globalThis.chrome.storage.local.set({
            [key]: JSON.stringify({ version: 1, id: 'checkout-session', savedAt: Date.now(), session }),
          }),
        { key, session },
      );
      await page.reload();
      const dispatch = () => page.getByRole('button', { name: 'Công việc', exact: true }).click();
      const reopen = () =>
        page.getByRole('button', { name: 'Xem tiến trình trả phòng BK-RESUME', exact: true }).click();
      const close = () =>
        page
          .getByRole('dialog', { name: 'Tiến trình trả phòng', exact: true })
          .getByLabel('Đóng', { exact: true })
          .click();
      await dispatch();
      assert.equal(await page.getByRole('button', { name: /^Trả phòng [\d…]/ }).count(), 0);
      assert.equal(await page.getByRole('button', { name: /^Thu tiền/ }).count(), 0);
      await reopen();
      const detail = page.getByRole('dialog', { name: 'Tiến trình trả phòng', exact: true });
      await detail.getByText('1/3', { exact: true }).waitFor();
      assert.ok(pendingReads > 0 && checkoutReads > 0);
      for (const name of [
        'Tiếp tục thanh toán',
        'Thêm phí',
        'Đã in hóa đơn',
        'Khách đã trả chìa khóa',
        'Hoàn tất trả phòng',
        'Hủy trả phòng',
      ])
        assert.equal(await detail.getByRole('button', { name, exact: true }).count(), 0, name + ' belongs to PMS');
      const firstReads = checkoutReads;
      await close();
      workflow = { ...workflow, inspectionRequired: true, inspectionCompletedAt: now, keyReturnedAt: now };
      await reopen();
      await detail.getByText('3/4', { exact: true }).waitFor();
      assert.ok(checkoutReads > firstReads, 'Reopen obtains server milestones');
      await close();
      workflow = { id: 'new-attempt', initiatedAt: now, inspectionRequired: false, inspectionTaskIds: [] };
      await reopen();
      await detail.getByText('1/3', { exact: true }).waitFor();
      assert.equal(await detail.getByText('Kiểm phòng', { exact: true }).count(), 0, 'No fabricated inspection');
      await page.setViewportSize({ width: 320, height: 700 });
      assert.equal(await detail.evaluate((el) => el.scrollWidth <= el.clientWidth), true);
      await page.screenshot({ path: resolve(directory, 'readonly-checkout-320.png') });
      await close();
      failRead = true;
      await reopen();
      await detail.getByRole('button', { name: /Thử lại/ }).waitFor();
      assert.equal(
        await detail.getByText('1/3', { exact: true }).count(),
        0,
        'Failed read must not show stale milestones',
      );
      failRead = false;
      await detail.getByRole('button', { name: /Thử lại/ }).click();
      await detail.getByText('1/3', { exact: true }).waitFor();
      assert.equal(bookingPosts.length, 0, 'Checklist cannot mutate checkout or money');
      assert.deepEqual(errors, []);
    } finally {
      await context?.close();
      for (const stream of streams) stream.end();
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  },
  180_000,
);
