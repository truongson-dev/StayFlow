import { listenExtensionFixture } from './socket-relay.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { browserOptions } from './browser-fixture';

const fixtureApiOrigin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;

it.runIf(process.env.FE_BOOKING_EDIT_EXTENSION_BROWSER_TEST === '1')(
  'Extension only searches and views bookings inside the receive-guest dialog, even with booking-update grants',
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
      roleCodes: ['manager'],
      permissionCodes: [
        'property.accommodation.read',
        'property.room_type.read',
        'booking.stay.check_in',
        'guest.checkin_group.read',
        'booking.booking.read',
        'booking.booking.update',
        'billing.folio.read',
        'guest.guest.read',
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
    const type = (id, name) => ({
      id,
      accommodationId: 'hotel',
      code: id,
      name,
      isActive: true,
      standardAdult: 2,
      standardChildren: 0,
      maxAdult: 3,
      maxChildren: 1,
      createdAt: now,
      updatedAt: now,
    });
    const booking = {
      id: 'booking',
      accommodationId: 'hotel',
      code: 'BK-EDIT',
      status: 'CONFIRMED',
      source: 'DIRECT',
      booker: { guestId: 'guest', fullName: 'Nguyễn An', phone: '0901111122', erased: false },
      bookingForOther: false,
      stayingGuest: { guestId: 'guest', fullName: 'Nguyễn An', phone: '0901111122', erased: false },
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
      rooms: [
        {
          id: 'booking-room',
          roomTypeId: 'standard',
          roomId: 'room101',
          roomCode: '101',
          ratePlan: 'DAY',
          baseAmount: 2000000,
          roomTotal: 2000000,
          status: 'PENDING',
          reservationId: null,
          checkedInAt: null,
          checkedOutAt: null,
          occupants: [],
        },
      ],
      folio: { folioId: 'folio', status: 'OPEN', total: 2000000, vat: 0, paid: 2000000, balance: 0 },
    };
    const previews = [],
      patches = [],
      unexpected = [],
      streams = new Set();
    const server = createServer(async (req, res) => {
      const path = new URL(req.url, fixtureApiOrigin).pathname;
      const json = (value) => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(value));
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
          pmsProfileId: 'StayFlow',
          createdAt: now,
          updatedAt: now,
        });
      if (path.endsWith('/room-types'))
        return json({
          items: [type('standard', 'Tiêu chuẩn'), type('suite', 'Thượng hạng'), type('economy', 'Tiết kiệm')],
          page: 0,
          size: 100,
          hasNext: false,
        });
      if (path.endsWith('/bookings'))
        return json({
          items: [{ ...booking, bookerGuestId: 'guest', bookerName: 'Nguyễn An', roomCodes: ['101'], roomCount: 1 }],
          page: 0,
          size: 20,
          hasNext: false,
        });
      if (path.endsWith('/preview-update') || (path.endsWith('/bookings/booking') && req.method !== 'GET')) {
        (path.endsWith('/preview-update') ? previews : patches).push(req.method);
        res.statusCode = 405;
        return json({ code: 'METHOD_NOT_ALLOWED' });
      }
      if (path.endsWith('/bookings/booking')) return json(booking);
      if (path.endsWith('/folio'))
        return json({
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
      if (path.endsWith('/notifications')) return json({ items: [], nextCursor: null, unreadCount: 0 });
      if (path.endsWith('/activities')) return json({ items: [], nextCursor: null });
      if (path.endsWith('/staff/roster') || path.endsWith('/tasks') || path.endsWith('/guests'))
        return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path.includes('/configuration/')) return json({ values: [] });
      unexpected.push(req.method + ' ' + path);
      res.statusCode = 404;
      json({ code: 'NOT_FOUND' });
    });
    await listenExtensionFixture(server, fixtureApiOrigin);
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/booking-edit-extension-browser');
    await mkdir(directory, { recursive: true });
    const extension = resolve(process.env.FE_CHECKIN_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
    let context;
    try {
      context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        ...browserOptions(),
        viewport: { width: 460, height: 920 },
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
      await page.reload();
      expect(await page.getByRole('button', { name: 'Danh sách đặt phòng', exact: true }).count()).toBe(0);
      await page.getByRole('button', { name: 'Nhận khách', exact: true }).click();
      const arrival = page.getByRole('dialog');
      // The booking list sits beside the two ways to enter guests, on the choice step.
      await arrival.getByRole('button', { name: 'Nhập tay', exact: true }).waitFor();
      await arrival.getByRole('button', { name: 'Danh sách đặt phòng', exact: true }).click();
      await arrival.getByLabel('SĐT, tên người đặt hoặc mã booking', { exact: true }).fill('BK-EDIT');
      await arrival.getByRole('button', { name: 'Tìm', exact: true }).click();
      await arrival.getByRole('button').filter({ hasText: 'BK-EDIT' }).click();
      await arrival.getByText('BK-EDIT', { exact: true }).waitFor();
      await arrival.getByText('Nguyễn An', { exact: true }).first().waitFor();
      for (const name of ['Sửa', 'Hủy đặt phòng', 'Khôi phục', 'Thu tiền', 'Xác nhận lưu', 'Dùng đặt phòng này']) {
        expect(await arrival.getByRole('button', { name, exact: true }).count()).toBe(0);
      }
      await page.screenshot({ path: resolve(directory, 'booking-readonly-detail.png') });
      await arrival.getByRole('button', { name: 'Quay lại kết quả tìm kiếm', exact: true }).click();
      await arrival.getByLabel('SĐT, tên người đặt hoặc mã booking', { exact: true }).waitFor();
      await arrival.getByRole('button', { name: 'Quay lại nhận khách', exact: true }).click();
      await arrival.getByRole('button', { name: 'Nhập tay', exact: true }).waitFor();
      expect(previews).toEqual([]);
      expect(patches).toEqual([]);
      expect(errors).toEqual([]);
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
  90000,
);
