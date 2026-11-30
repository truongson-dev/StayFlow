import { listenExtensionFixture } from './socket-relay.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
const fixtureApiOrigin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;

/**
 * Operations-only stay detail, invoked after the registered reception fixture releases its server. A stay card opens
 * a view-only detail (stay, guests, guest QR); the account, money and stay changes live in Console, so even with every
 * billing and stay-change grant the Extension never reads an account and offers no money or stay-change action.
 */
export async function verifyPaymentLayouts() {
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
  const moneyActions = [
    'Thu tiền',
    'Hoàn tiền',
    'Điều chỉnh',
    'Chuyển công nợ',
    'Thao tác khác',
    'Phân bổ & tách thanh toán',
  ];
  const permissions = [
    'property.accommodation.read',
    'booking.booking.read',
    'reservation.reservation.read',
    'task.task.read',
    'booking.booking.create',
    'booking.stay.check_in',
    'guest.checkin_group.read',
    'guest.guest.update',
    'guest.identity.read',
    'billing.folio.read',
    'billing.payment.create',
    'billing.payment.refund',
    'billing.folio.adjust',
    'billing.folio.transfer_receivable',
    'reservation.reservation.update',
    'reservation.qr.generate',
    'inventory.service_order.create',
    'inventory.item.read',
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
  const room = {
    id: 'booking-room',
    roomTypeId: 'type',
    roomId: 'room',
    roomCode: '101',
    ratePlan: 'DAY',
    nights: 1,
    stayFrom: now.slice(0, 10),
    stayUntil: later.slice(0, 10),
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
    status: 'CHECKED_IN',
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
    folio: { folioId: 'folio', status: 'OPEN', total: 500000, vat: 0, paid: 0, balance: 500000 },
  };
  const streams = new Set();
  const writes = [];
  const folioReads = [];
  let qrPosts = 0;
  const shift = {
    id: 'cash-shift',
    businessDate: now.slice(0, 10),
    sequence: 1,
    modeAtOpen: 'DAILY',
    status: 'OPEN',
    openingCash: 500000,
    cashIn: 1200000,
    cashOut: 0,
    entryCount: 3,
    expectedCash: 1700000,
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
  };
  let cashReceipts = 0;
  const cashOrder = {
    id: 'order-1',
    code: 'SO26-000001',
    type: 'FNB',
    bookingId: 'booking',
    bookingCode: 'BK001',
    customerName: null,
    status: 'SERVED',
    total: 123456789,
    guestTotal: 123456789,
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
    reservationId: 'stay',
    taskId: 'cash-task',
    settlement: 'CASH',
    cash: { collectedBy: 'staff-2', amount: 123456789, collectedAt: now, paymentId: null, receivedAt: null },
  };
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, fixtureApiOrigin).pathname;
    const json = (value) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(value));
    };
    if (path.endsWith('/stream')) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(': connected\n\n');
      streams.add(res);
      req.on('close', () => streams.delete(res));
      return;
    }
    if (path.endsWith('/refresh')) return json(session());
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
    if (path.endsWith('/unread-count')) return json({ count: 0 });
    if (path.endsWith('/notifications')) return json({ items: [], nextCursor: null });
    if (path === '/api/booking/accommodations/hotel/reservations/context')
      return json({ nativePms: true, timeZone: 'Asia/Ho_Chi_Minh' });
    const stay = {
      id: 'stay',
      bookingId: 'booking',
      code: 'PAYSTAY1',
      status: 'IN_HOUSE',
      roomId: 'room',
      roomCode: '101',
      roomTypeId: 'type',
      roomTypeName: 'Deluxe hướng phố',
      ratePlan: 'DAY',
      checkIn: now,
      checkOut: later,
      checkedOutAt: null,
      overdue: false,
      occupants: [
        {
          identityId: 'identity',
          guestId: 'guest',
          ageGroup: 'ADULT',
          isPrimary: true,
          fullName: 'Nguyễn An',
          erased: false,
        },
        {
          identityId: 'companion',
          guestId: null,
          ageGroup: 'ADULT',
          isPrimary: false,
          fullName: 'Trần Bình',
          erased: false,
        },
      ],
      price: null,
    };
    if (path === '/api/booking/accommodations/hotel/reservations/managed')
      return json({
        items: [stay],
        offset: 0,
        limit: 500,
        hasNext: false,
        nativePms: true,
        timeZone: 'Asia/Ho_Chi_Minh',
      });
    if (path === '/api/booking/accommodations/hotel/reservations/stay/management') return json(stay);
    if (path === '/api/booking/accommodations/hotel/reservations/stay/qr' && req.method === 'POST') {
      qrPosts++;
      return json({
        accessToken: 'test',
        reservationId: 'stay',
        expiresAt: later,
        guestUrl: 'https://guest.example/#access_token=test',
      });
    }
    if (/\/folios?$/.test(path)) {
      folioReads.push(path);
      res.statusCode = 404;
      return json({ message: 'Fixture unavailable' });
    }
    if (path.endsWith('/cash-shifts/current')) return json({ mode: 'DAILY', businessDate: now.slice(0, 10), shift });
    if (path.endsWith('/service-orders')) return json({ items: [cashOrder], page: 0, size: 100, hasNext: false });
    if (path.endsWith('/service-orders/order-1/cash-received')) {
      cashReceipts++;
      cashOrder.cash.paymentId = 'cash-payment';
      cashOrder.cash.receivedAt = now;
      return json(cashOrder);
    }
    const cashTask = {
      id: 'cash-task',
      accommodationId: 'hotel',
      roomId: null,
      reservationId: 'stay',
      category: 'serving',
      content: 'Dịch vụ thu tiền mặt cần bàn giao',
      status: 'completed',
      createdByStaffId: null,
      origin: 'manual',
      ownerStaffId: 'staff-2',
      createdAt: now,
      updatedAt: now,
    };
    if (path.endsWith('/tasks/cash-task')) return json(cashTask);
    if (path.endsWith('/tasks')) {
      const params = new URL(req.url, 'http://localhost').searchParams;
      const statuses = params.get('statuses');
      const status = params.get('status');
      const matches = status !== 'open' && (!statuses || statuses.split(',').includes('completed'));
      return json({ items: matches ? [cashTask] : [], page: 0, size: 100, hasNext: false });
    }
    if (path.includes('/tasks/cash-task/activities'))
      return json({
        items: ['created', 'claim', 'complete'].map((action, i) => ({
          id: String(i),
          actorStaffId: null,
          actorReservationId: action === 'created' ? 'stay' : null,
          action,
          details: {},
          occurredAt: now,
        })),
        page: 0,
        size: 100,
        hasNext: false,
      });
    if (path.includes('/tasks/cash-task/attachments')) return json([]);
    if (path.includes('/tasks/cash-task/')) return json({ items: [], page: 0, size: 100, hasNext: false });
    if (path.endsWith('/service-orders/guest-cash') && cashReceipts) return json([]);
    if (path.endsWith('/service-orders/guest-cash'))
      return json([
        {
          orderId: 'order-1',
          orderCode: 'SO26-000001',
          bookingId: 'booking',
          bookingCode: 'BK001',
          roomId: null,
          staffId: 'staff-2',
          staffName: 'Nguyễn Thị Nhân Viên Phục Vụ Tầng Ba',
          amount: 123456789,
          collectedAt: now,
        },
      ]);
    if (path.endsWith('/rooms')) return json({ items: [], page: 0, size: 100, hasNext: false });

    if (path.endsWith('/bookings'))
      return json({
        items: [{ ...booking, bookerGuestId: 'guest', bookerName: 'Nguyễn An', roomCount: 1 }],
        page: 0,
        size: 20,
        hasNext: false,
      });
    if (path.endsWith('/bookings/booking')) return json(booking);
    if (req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      writes.push({ path, body: JSON.parse(body) });
      res.statusCode = 409;
      return json({ code: 'FINANCE_SHIFT_REQUIRED', message: 'Shift required' });
    }
    res.statusCode = 404;
    json({ message: 'Fixture unavailable' });
  });
  await listenExtensionFixture(server, fixtureApiOrigin);
  const directory = resolve('../artifacts/payment-layout-review');
  await mkdir(directory, { recursive: true });
  let context;
  try {
    const extension = resolve(process.env.FE_CHECKIN_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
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
      value: JSON.stringify({ version: 1, id: 'fixture-session', savedAt: Date.now(), session: session() }),
    });
    const shot = async (name) => {
      assert.ok(
        await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        name + ': no horizontal overflow',
      );
      await page.screenshot({ path: resolve(directory, name + '.png'), animations: 'disabled' });
    };
    const noMoneyAction = async () => {
      for (const name of moneyActions)
        assert.equal(await page.getByRole('button', { name, exact: true }).count(), 0, name + ' is not offered');
    };
    // An occupied room card opens the view-only stay detail: stay, guests and the guest QR, nothing else.
    await page.reload();
    const card = page.getByRole('button', { name: 'Phòng 101', exact: true });
    await card.click();
    const detail = page.locator('#operations-content');
    await detail.getByText('Phòng 101', { exact: true }).waitFor();
    await detail.getByText('Khách lưu trú (2)', { exact: true }).waitFor();
    await detail.getByText('Nguyễn An', { exact: true }).first().waitFor();
    await detail.getByText('Trần Bình', { exact: true }).waitFor();
    assert.equal(await detail.getByText('Đại diện', { exact: true }).count(), 1);
    await detail.getByText('1 đêm', { exact: true }).waitFor();
    for (const name of ['Chi phí', 'Dịch vụ', 'Gia hạn', 'Đổi phòng', 'Thêm dịch vụ', 'Trả phòng'])
      assert.equal(await detail.getByRole('button', { name, exact: true }).count(), 0, name + ' is not offered');
    await noMoneyAction();
    await page.setViewportSize({ width: 320, height: 700 });
    await detail.getByText('Khách lưu trú (2)', { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
      true,
      'the stay detail fits 320px',
    );
    await shot('stay-detail-320');
    await detail.getByRole('button', { name: 'Hiển thị mã QR', exact: true }).click();
    const qr = page.getByRole('dialog', { name: 'Mã QR dịch vụ', exact: true });
    const qrImage = qr.getByRole('img', { name: 'Mã QR truy cập dịch vụ lưu trú', exact: true }).first();
    await qrImage.waitFor();
    // The modal shows the room line, QR and validity only; the guest list stays on the detail behind it.
    const roomLine = qr.getByText('Phòng 101 · Deluxe', { exact: false });
    await roomLine.waitFor();
    // Title and room line each stay on one line at 320px; a long room type ellipsizes instead of wrapping.
    for (const line of [qr.getByText('Mã QR dịch vụ', { exact: true }), roomLine])
      assert.ok((await line.boundingBox()).height < 30, 'single line: ' + (await line.textContent()));
    assert.equal(await qr.getByText('Trần Bình', { exact: true }).count(), 0, 'the QR modal repeats no guest list');
    await qr.getByText(/^Hiệu lực đến /).waitFor();
    // At 320 x 700 nothing is clipped: QR, validity and both actions sit inside the viewport, actions under the body.
    const qrBox = await qrImage.boundingBox();
    const printBox = await qr.getByRole('button', { name: 'In mã QR', exact: true }).boundingBox();
    const closeBox = await qr.getByRole('button', { name: 'Đóng', exact: true }).first().boundingBox();
    assert.ok(qrBox.y >= 0 && qrBox.y + qrBox.height <= printBox.y, 'the QR sits fully above the actions');
    assert.ok(closeBox.y + closeBox.height <= 700, 'the close action stays visible');
    await shot('stay-detail-qr-320');
    await qr.getByRole('button', { name: 'Đóng', exact: true }).first().click();
    await qr.waitFor({ state: 'detached' });
    await detail.getByText('Khách lưu trú (2)', { exact: true }).waitFor();
    assert.equal(qrPosts, 1, 'only showing the guest QR issues a credential');

    identity.permissionCodes = [
      ...permissions,
      'finance.cash_shift.read',
      'finance.cash_shift.close',
      'inventory.service_order.read',
      'inventory.service_order.update',
    ];
    await page.reload();
    await page.getByRole('button', { name: 'Công việc', exact: true }).click();
    await page.getByText('Yêu cầu & công việc', { exact: true }).waitFor();
    // Work no longer hosts cashier duties, even for an actor with financial grants.
    assert.equal(await page.getByRole('button', { name: /^Thu tiền/ }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Đã nhận tiền', exact: true }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Quản lý ca', exact: true }).count(), 0);
    assert.equal(cashReceipts, 0, 'Viewing Work cannot receive service-order cash');
    await shot('work-without-cashier-controls-320');

    await noMoneyAction();
    assert.deepEqual(folioReads, [], 'the extension never reads a stay or booking account');
    assert.deepEqual(writes, [], 'viewing the stay detail and Work never writes');
    assert.deepEqual(errors, []);
  } catch (error) {
    await context
      ?.pages()
      .find((p) => p.url().endsWith('sidepanel.html'))
      ?.screenshot({ path: resolve(directory, 'failure.png') });
    throw error;
  } finally {
    await context?.close();
    for (const stream of streams) stream.end();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
