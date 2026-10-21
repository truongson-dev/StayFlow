import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { cleanupAll } from './cleanup.mjs';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { staffAccessFixture, staffDutyFixture } from './staff-duty-fixture.mjs';

const directory = resolve('test-results/booking-deposit-browser');
const prices = { deluxe: 4000000, standard: 2000000 };
const staffPermissions = [
  'property.accommodation.read',
  'property.room_type.read',
  'property.room.read',
  'booking.booking.read',
  'booking.booking.create',
  'booking.booking.update',
  'billing.payment.create',
  'configuration.business_policy.read',
];
const without = (...codes) => staffPermissions.filter((code) => !codes.includes(code));
const vnd = (amount) => new RegExp(`${amount.replaceAll('.', '\\.')}\\s*₫`);
const entry = (key, value) => ({
  id: null,
  accommodationId: 'hotel',
  key,
  stored: false,
  source: 'DEFAULT',
  enabled: null,
  value,
  createdAt: null,
  updatedAt: null,
});

describe.runIf(process.env.FE_BOOKING_DEPOSIT_BROWSER_TEST === '1')('Console booking deposit', () => {
  let origin;
  let stop;
  let browser;
  beforeAll(async () => {
    await mkdir(directory, { recursive: true });
    ({ origin, stop } = await startConsoleHost());
    browser = await chromium.launch(browserOptions());
  }, 60000);
  afterAll(async () => {
    await cleanupAll(
      () => browser?.close(),
      () => stop?.(),
    );
  });

  /** A hotel with this deposit policy, up to the open new-booking drawer. */
  async function bookingDrawer({
    policy = { enabled: true, percent: 25 },
    permissions = staffPermissions,
    ...failures
  }) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1400 }, locale: 'vi-VN' });
    const now = new Date().toISOString();
    const later = new Date(Date.now() + 172800000).toISOString();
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
      permissionCodes: permissions,
    };
    const state = {
      ...failures,
      bookings: [],
      payments: [],
      policyReads: 0,
      errors: [],
      unanswered: [],
    };
    const booking = {
      id: 'booking',
      accommodationId: 'hotel',
      code: 'BK-DEPOSIT',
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
      rooms: [],
      folio: null,
    };
    page.on('pageerror', (error) => state.errors.push(error.message));
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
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
            ['deluxe', 'Deluxe hướng biển'],
            ['standard', 'Standard'],
          ].map(([id, name]) => ({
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
          })),
          page: 0,
          size: 100,
          hasNext: false,
        });
      if (path.endsWith('/unassigned-rooms')) return json({ total: 0, items: [] });
      if (path.endsWith('/tape-chart'))
        return json({ from: now.slice(0, 10), to: later.slice(0, 10), rooms: [], unassigned: [] });
      if (path.endsWith('/business-policies/stay.check_in_out'))
        return json(entry('stay.check_in_out', { checkIn: '14:00', checkOut: '12:00' }));
      if (path.endsWith('/business-policies/booking.deposit')) {
        state.policyReads += 1;
        if (state.policyDown) return json({ code: 'INTERNAL_ERROR', message: 'Down' }, 500);
        return json(entry('booking.deposit', policy));
      }
      if (path.endsWith('/quotes')) {
        const rooms = request.postDataJSON().rooms.map((room) => ({
          ...room,
          nights: 1,
          hours: 0,
          baseAmount: prices[room.roomTypeId],
          seasonPct: 0,
          roomTotal: prices[room.roomTypeId],
          dates: [],
        }));
        const subtotal = rooms.reduce((sum, room) => sum + room.roomTotal, 0);
        return json({
          rooms,
          nights: 1,
          hours: 0,
          subtotal,
          discount: 0,
          total: subtotal,
          vatPercent: 8,
          vat: subtotal * 0.08,
          totalWithVat: subtotal * 1.08,
          voucherCode: null,
        });
      }
      if (path.endsWith('/bookings') && request.method() === 'POST') {
        const body = request.postDataJSON();
        state.bookings.push({ key: request.headers()['idempotency-key'], body });
        Object.assign(booking, { checkIn: body.checkIn, checkOut: body.checkOut });
        booking.rooms = body.rooms.map((room, index) => ({
          id: `booked-${index}`,
          roomTypeId: room.roomTypeId,
          roomId: null,
          roomCode: null,
          ratePlan: room.ratePlan,
          baseAmount: prices[room.roomTypeId],
          roomTotal: prices[room.roomTypeId],
          status: 'PENDING',
          reservationId: null,
          checkedInAt: null,
          checkedOutAt: null,
          occupants: [],
        }));
        return json(booking, 201);
      }
      if (path.endsWith('/bookings'))
        return json({
          items: state.bookings.length
            ? [{ ...booking, bookerGuestId: 'guest', bookerName: 'Nguyễn An', roomCount: booking.rooms.length }]
            : [],
          page: 0,
          size: 20,
          hasNext: false,
        });
      if (path.endsWith('/bookings/booking/payments')) {
        const body = request.postDataJSON();
        state.payments.push({ key: request.headers()['idempotency-key'], query: url.search, body });
        if (state.paymentDown > 0) {
          state.paymentDown -= 1;
          return json({ code: 'FINANCE_SHIFT_REQUIRED', message: 'Open a shift' }, 409);
        }
        return json(
          {
            payment: {
              id: 'payment',
              folioId: 'folio',
              kind: 'PAYMENT',
              method: body.method,
              amount: body.amount,
              reference: null,
              note: null,
              cashEntryId: 'cash',
              cashShiftId: 'shift',
              debtId: null,
              receivedBy: { type: 'STAFF', id: 'staff' },
              paidAt: now,
            },
            balance: 0,
            idempotent: false,
          },
          201,
        );
      }
      if (path.endsWith('/bookings/booking')) return json(booking);
      if (path.endsWith('/availability')) return json({ items: [] });
      state.unanswered.push(path);
      return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
    });
    await rememberConsoleSession(page, origin, session);
    await page.goto(`${origin}/hotel/bookings`);
    await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
    await page.getByRole('button', { name: 'Tạo đặt phòng', exact: true }).click();
    const drawer = page.getByRole('dialog').first();
    await drawer.getByRole('textbox', { name: 'Họ tên người đặt', exact: true }).fill('Nguyễn An');
    await drawer.getByRole('textbox', { name: 'Số điện thoại', exact: true }).fill('0900000052');
    return { page, drawer, state };
  }

  async function chooseRooms(drawer, ...names) {
    for (const [index, name] of names.entries()) {
      if (index > 0) await drawer.getByRole('button', { name: 'Thêm phòng', exact: true }).click();
      await drawer.getByRole('combobox', { name: 'Hạng phòng', exact: true }).nth(index).click();
      await drawer.getByRole('option', { name, exact: true }).click();
    }
    await drawer.getByText('Tổng thanh toán', { exact: true }).waitFor();
  }

  const depositHeading = (drawer) => drawer.getByRole('heading', { name: 'Tiền cọc', exact: true });
  const createButton = (drawer) => drawer.getByRole('button', { name: 'Tạo đặt phòng', exact: true });
  const optionalLine = 'Không bắt buộc. Để trống nếu khách chưa cọc, có thể thu sau.';
  /** The detail drawer of the new booking took the form's place. */
  const detailOpened = (page) => page.getByRole('dialog', { name: 'Đặt phòng BK-DEPOSIT', exact: true }).waitFor();

  async function expectFits(page, drawer, name) {
    for (const viewport of [
      { width: 1440, height: 1400 },
      { width: 390, height: 1400 },
    ]) {
      await page.setViewportSize(viewport);
      await drawer.getByText(optionalLine, { exact: true }).scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      const sideways = await drawer.evaluate((dialog) => {
        const frame = dialog.getBoundingClientRect();
        return [...dialog.querySelectorAll('*')].filter((element) => {
          const box = element.getBoundingClientRect();
          return box.width > 0 && (box.right > frame.right + 1 || box.left < frame.left - 1);
        }).length;
      });
      expect(sideways, `content outside the drawer at ${viewport.width}`).toBe(0);
      await page.screenshot({ path: resolve(directory, `deposit-${name}-${viewport.width}.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 1400 });
  }

  it('suggests the policy percent for one room and takes the deposit right after the booking', async () => {
    const { page, drawer, state } = await bookingDrawer({});
    await chooseRooms(drawer, 'Deluxe hướng biển');
    const section = drawer.getByRole('group', { name: 'Tiền cọc', exact: true });
    await section.getByText(/^Gợi ý: 25% tiền phòng = 1\.000\.000\s*₫$/).waitFor();
    // One room needs no list: the suggestion is that room.
    expect(await section.getByText(/tiền phòng$/).count()).toBe(0);
    await section.getByRole('button', { name: 'Dùng số này', exact: true }).click();
    const amount = section.getByRole('textbox', { name: 'Số tiền cọc', exact: true });
    expect(await amount.inputValue()).toBe('1.000.000');
    await section.getByText('Cọc hôm nay', { exact: true }).waitFor();
    await section.getByText(vnd('1.000.000')).last().waitFor();
    await section.getByText(vnd('3.320.000')).waitFor();
    await section.getByText(optionalLine, { exact: true }).waitFor();
    await expectFits(page, drawer, 'one-room');
    await section.getByRole('radio', { name: 'Chuyển khoản', exact: true }).click();
    await createButton(drawer).click();
    await detailOpened(page);
    expect(state.bookings).toHaveLength(1);
    expect(state.payments).toHaveLength(1);
    const [payment] = state.payments;
    expect(payment.key).toBeTruthy();
    // No room label: reservations exist only from check-in, the money stays on the booking.
    expect(payment.query).toBe('');
    expect(payment.body).toEqual({ amount: 1000000, method: 'BANK_TRANSFER' });
    expect(state.errors).toEqual([]);
    expect(state.unanswered).toEqual([]);
  }, 60000);

  it('works a group out room by room and labels the deposit for the whole booking', async () => {
    const { page, drawer, state } = await bookingDrawer({});
    await chooseRooms(drawer, 'Deluxe hướng biển', 'Deluxe hướng biển', 'Standard');
    const section = drawer.getByRole('group', { name: 'Tiền cọc', exact: true });
    await section.getByText(/^Gợi ý: 25% tiền phòng = 2\.500\.000\s*₫$/).waitFor();
    expect(await section.getByText('Deluxe hướng biển', { exact: true }).count()).toBe(2);
    expect(await section.getByText('Standard', { exact: true }).count()).toBe(1);
    expect(await section.getByText(/^4\.000\.000\s*₫ tiền phòng$/).count()).toBe(2);
    expect(await section.getByText(/^cọc 1\.000\.000\s*₫$/).count()).toBe(2);
    await section.getByText(/^cọc 500\.000\s*₫$/).waitFor();
    await section.getByRole('button', { name: 'Dùng số này', exact: true }).click();
    await section.getByText(vnd('8.300.000')).waitFor();
    await expectFits(page, drawer, 'group');
    await createButton(drawer).click();
    await detailOpened(page);
    expect(state.payments).toHaveLength(1);
    expect(state.payments[0].query).toBe('');
    expect(state.payments[0].body).toEqual({ amount: 2500000, method: 'CASH' });
    expect(state.errors).toEqual([]);
  }, 60000);

  it('reads the percent from the policy, and a hotel with the deposit off sees no section', async () => {
    const thirty = await bookingDrawer({ policy: { enabled: true, percent: 30 } });
    await chooseRooms(thirty.drawer, 'Deluxe hướng biển');
    await thirty.drawer.getByText(/^Gợi ý: 30% tiền phòng = 1\.200\.000\s*₫$/).waitFor();

    const off = await bookingDrawer({ policy: { enabled: false, percent: 25 } });
    await chooseRooms(off.drawer, 'Deluxe hướng biển');
    await expect.poll(() => off.state.policyReads).toBeGreaterThan(0);
    expect(await depositHeading(off.drawer).count()).toBe(0);
    expect(await off.drawer.getByText(/^Gợi ý:/).count()).toBe(0);
    await createButton(off.drawer).click();
    await detailOpened(off.page);
    expect(off.state.bookings).toHaveLength(1);
    expect(off.state.payments).toHaveLength(0);
    expect(off.state.errors).toEqual([]);
  }, 60000);

  it('keeps the form working for a desk that may not read the policy or take money', async () => {
    for (const permissions of [without('configuration.business_policy.read'), without('billing.payment.create')]) {
      const { page, drawer, state } = await bookingDrawer({ permissions });
      await chooseRooms(drawer, 'Standard');
      expect(state.policyReads).toBe(0);
      expect(await depositHeading(drawer).count()).toBe(0);
      await createButton(drawer).click();
      await detailOpened(page);
      expect(state.bookings).toHaveLength(1);
      expect(state.payments).toHaveLength(0);
      expect(state.errors).toEqual([]);
    }
  }, 60000);

  it('shows a failed policy read with a retry and never stops the booking', async () => {
    const { page, drawer, state } = await bookingDrawer({ policyDown: true });
    await chooseRooms(drawer, 'Standard');
    const section = drawer.getByRole('group', { name: 'Tiền cọc', exact: true });
    await section.getByText('Chưa tải được chính sách tiền cọc.', { exact: true }).waitFor();
    state.policyDown = false;
    await section.getByRole('button', { name: 'Thử lại', exact: true }).click();
    await section.getByText(/^Gợi ý: 25% tiền phòng = 500\.000\s*₫$/).waitFor();
    state.policyDown = true;
    await createButton(drawer).click();
    await detailOpened(page);
    expect(state.payments).toHaveLength(0);
  }, 60000);

  it('treats blank as no deposit and shows a refused amount on its field', async () => {
    const { page, drawer, state } = await bookingDrawer({});
    await chooseRooms(drawer, 'Standard');
    const section = drawer.getByRole('group', { name: 'Tiền cọc', exact: true });
    const amount = section.getByRole('textbox', { name: 'Số tiền cọc', exact: true });
    await amount.fill('0');
    expect(await createButton(drawer).isEnabled()).toBe(true);
    await createButton(drawer).click();
    await section.getByText('Nhập số tiền nguyên lớn hơn 0 (VND).', { exact: true }).waitFor();
    await expect.poll(() => amount.evaluate((input) => input === globalThis.document.activeElement)).toBe(true);
    expect(state.bookings).toHaveLength(0);
    await amount.fill('');
    await createButton(drawer).click();
    await detailOpened(page);
    expect(state.bookings).toHaveLength(1);
    expect(state.payments).toHaveLength(0);
  }, 60000);

  it('keeps the booking when the deposit fails and retries with the same key', async () => {
    const { page, drawer, state } = await bookingDrawer({ paymentDown: 2 });
    await chooseRooms(drawer, 'Deluxe hướng biển');
    await drawer.getByRole('button', { name: 'Dùng số này', exact: true }).click();
    await createButton(drawer).click();
    const dialog = page.getByRole('dialog', { name: 'Đã tạo đặt phòng, chưa thu được cọc', exact: true });
    await dialog.getByText(/Đặt phòng BK-DEPOSIT đã tạo và được giữ nguyên/).waitFor();
    const shiftClosed = 'Cần mở ca thu ngân tại quầy lễ tân trước khi thu chi tiền mặt.';
    await dialog.getByText(shiftClosed, { exact: true }).waitFor();
    await page.screenshot({ path: resolve(directory, 'deposit-failed-1440.png') });
    await dialog.getByRole('button', { name: 'Thử lại', exact: true }).click();
    await expect.poll(() => state.payments.length).toBe(2);
    await dialog.getByText(shiftClosed, { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Thử lại', exact: true }).click();
    await detailOpened(page);
    expect(state.bookings).toHaveLength(1);
    expect(state.payments).toHaveLength(3);
    expect(new Set(state.payments.map((payment) => payment.key)).size).toBe(1);
    expect(new Set(state.payments.map((payment) => JSON.stringify(payment.body))).size).toBe(1);
    expect(state.errors).toEqual([]);
  }, 60000);

  it('leaves a failed deposit for later without losing the booking', async () => {
    const { page, drawer, state } = await bookingDrawer({ paymentDown: 1 });
    await chooseRooms(drawer, 'Standard');
    await drawer.getByRole('textbox', { name: 'Số tiền cọc', exact: true }).fill('300000');
    await createButton(drawer).click();
    const dialog = page.getByRole('dialog', { name: 'Đã tạo đặt phòng, chưa thu được cọc', exact: true });
    await dialog.getByRole('button', { name: 'Để sau', exact: true }).click();
    await detailOpened(page);
    expect(state.bookings).toHaveLength(1);
    expect(state.payments).toHaveLength(1);
    expect(state.payments[0].body).toEqual({ amount: 300000, method: 'CASH' });
  }, 60000);

  it('has no deposit section when editing a booking', async () => {
    const { page, drawer } = await bookingDrawer({});
    await chooseRooms(drawer, 'Standard');
    await createButton(drawer).click();
    await detailOpened(page);
    await page.getByRole('button', { name: 'Sửa đặt phòng', exact: true }).click();
    const edit = page.getByRole('dialog', { name: 'Sửa đặt phòng', exact: true });
    await edit.getByRole('heading', { name: 'Thông tin giá', exact: true }).waitFor();
    expect(await depositHeading(edit).count()).toBe(0);
  }, 60000);
});
