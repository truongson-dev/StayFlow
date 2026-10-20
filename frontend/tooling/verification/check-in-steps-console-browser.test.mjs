import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { chooseCalendarYear } from './calendar-year-wheel-controls.mjs';
import { answerClientReport } from './client-reports.mjs';
import { cleanupAll } from './cleanup.mjs';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { staffAccessFixture, staffDutyFixture } from './staff-duty-fixture.mjs';

const directory = resolve(process.env.CHECK_IN_STEPS_OUTPUT ?? 'test-results/check-in-steps-console-browser');
const video = process.env.CHECK_IN_STEPS_VIDEO === '1';
const now = new Date().toISOString();
const later = new Date(Date.now() + 2 * 86400000).toISOString();
const basePermissions = [
  'property.accommodation.read',
  'property.room_type.read',
  'property.room.read',
  'booking.booking.read',
  'booking.booking.update',
  'booking.stay.check_in',
  'billing.folio.read',
  'guest.guest.read',
];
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
  standardChildren: 1,
  maxAdult: 2,
  maxChildren: 1,
  createdAt: now,
  updatedAt: now,
});
const bookedRoom = (id, over = {}) => ({
  id,
  roomTypeId: 'deluxe',
  roomId: null,
  roomCode: null,
  ratePlan: 'DAY',
  baseAmount: 1000000,
  roomTotal: 2000000,
  nights: 2,
  status: 'PENDING',
  reservationId: null,
  checkedInAt: null,
  checkedOutAt: null,
  occupants: [],
  ...over,
});
const readyRoom = (roomId, roomCode, over = {}) => ({
  roomId,
  roomCode,
  roomTypeId: 'deluxe',
  statusCode: 'READY',
  available: true,
  reasons: [],
  businessStates: [],
  ...over,
});
const folioFixture = {
  id: 'folio',
  bookingId: 'booking',
  status: 'OPEN',
  closedAt: null,
  subtotal: 2000000,
  vat: 200000,
  total: 2200000,
  paid: 500000,
  balance: 1700000,
  charges: [
    {
      id: 'charge',
      type: 'ROOM',
      description: 'Tiền phòng',
      quantity: 2,
      unitAmount: 1000000,
      amount: 2000000,
      vatPercent: 10,
      vatAmount: 200000,
      refType: null,
      refId: null,
      originReservationId: 'reservation-1',
      createdBy: null,
      createdAt: now,
      updatedAt: now,
    },
  ],
  payments: [],
  transfers: [],
  createdAt: now,
  updatedAt: now,
};
const adult = {
  'Số giấy tờ': '001190123456',
  'Địa chỉ': '12 Trần Phú, Đà Nẵng',
};

let origin, stop, browser;

/** One page of the Console over mocked REST, with every read and write recorded. */
async function scenario(options = {}) {
  const {
    rooms = [bookedRoom('room-a')],
    ready = [readyRoom('r-101', '101'), readyRoom('r-102', '102'), readyRoom('r-103', '103')],
    booking: bookingOver = {},
    permissions = basePermissions,
    pmsProfileId = 'StayFlow',
    folio = () => ({ status: 200, json: folioFixture }),
    early = { tier: 'NONE', amount: 0 },
    checkIn = () => null,
    guestUrl = 'https://guest.example/#q=fixture',
    qr = () => ({ status: 200 }),
    viewport = { width: 1280, height: 800 },
    contextOptions = {},
  } = options;
  const context = await browser.newContext({
    viewport,
    locale: 'vi-VN',
    ...contextOptions,
    ...(video ? { recordVideo: { dir: resolve(directory, 'video'), size: viewport } } : {}),
  });
  // A real print dialog would freeze the paper's window in a headless browser; the request itself is what is proved.
  await context.addInitScript(() => {
    const open = globalThis.open;
    globalThis.open = (...args) => {
      const target = open.apply(globalThis, args);
      if (target) {
        target.print = () => {
          target.printRequested = true;
        };
        // Saving the paper as a PDF below counts as printing it, which closes the window.
        target.close = () => undefined;
      }
      return target;
    };
  });
  const page = await context.newPage();
  const record = { errors: [], posts: [], reads: [], unanswered: [], reports: [], qrAsked: 0, context, page };
  page.on('pageerror', (error) => record.errors.push(error.message));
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
  const booking = {
    id: 'booking',
    accommodationId: 'hotel',
    code: 'BK-STEPS',
    status: 'CONFIRMED',
    source: 'DIRECT',
    booker: { guestId: 'guest-booker', fullName: 'Nguyễn An', phone: '0901111111', erased: false },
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
    rooms,
    folio: null,
    ...bookingOver,
  };
  record.booking = booking;
  const answer = async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const json = (data, status = 200) => route.fulfill({ status, json: data });
    if (await answerClientReport(route, record.reports)) return;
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
        name: 'Khách sạn Sông Hàn',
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
        items: [type('deluxe', 'Phòng Đơn'), type('suite', 'Phòng Đôi')],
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
          { ...booking, bookerGuestId: 'guest-booker', bookerName: 'Nguyễn An', roomCount: booking.rooms.length },
        ],
        page: 0,
        size: 20,
        hasNext: false,
      });
    if (path.endsWith('/bookings/booking')) return json(booking);
    if (path.endsWith('/bookings/booking/confirm')) {
      record.posts.push({ path, body: null });
      booking.status = 'CONFIRMED';
      booking.confirmedAt = now;
      return json(booking);
    }
    if (path.endsWith('/booking/folio')) {
      record.reads.push('folio');
      const answer = folio();
      return route.fulfill(answer);
    }
    if (path.endsWith('/booking/folios')) {
      const chosen = record.posts.find(({ body }) => body?.paymentMode)?.body.paymentMode;
      return json({ mode: chosen ?? 'SHARED_ALL', folios: [] });
    }
    if (/\/guests\/[^/]+$/.test(path)) {
      record.reads.push(path.slice(path.lastIndexOf('/') + 1));
      return json({
        id: path.slice(path.lastIndexOf('/') + 1),
        code: 'G-1',
        fullName: 'Hồ sơ',
        phone: null,
        email: null,
        nationality: 'KR',
        source: 'DIRECT',
        tags: [],
        isActive: true,
        erased: false,
        anonymised: false,
        note: null,
        createdAt: now,
        updatedAt: now,
      });
    }
    if (path.endsWith('/availability')) return json({ items: ready });
    if (path.endsWith('/early-check-in')) {
      record.reads.push('early');
      return json({
        applicable: true,
        tier: early.tier,
        scheduledCheckIn: now,
        earlyMinutes: 90,
        amount: early.amount,
        autoApplyToFolio: false,
      });
    }
    if (path.endsWith('/qr')) {
      record.qrAsked += 1;
      const answer = qr(record.qrAsked);
      if (answer.status !== 200) return json({ code: 'INTERNAL_ERROR', message: 'Down' }, answer.status);
      return json({
        accessToken: 'fresh',
        expiresAt: later,
        guestUrl: 'https://guest.example/#q=fresh',
        reservationId: 'reservation-a',
      });
    }
    if (path.endsWith('/check-in')) {
      const body = req.postDataJSON();
      const bookingRoomId = path.split('/').at(-2);
      record.posts.push({ path, body, bookingRoomId });
      const refused = checkIn(body, record);
      if (refused) return json(refused.body, refused.status);
      const room = booking.rooms.find(({ id }) => id === bookingRoomId);
      const seated = ready.find(({ roomId }) => roomId === (body.roomId ?? room.roomId));
      Object.assign(room, {
        roomId: seated?.roomId ?? room.roomId,
        roomCode: seated?.roomCode ?? room.roomCode,
        status: 'IN_HOUSE',
        reservationId: `reservation-${bookingRoomId}`,
        checkedInAt: now,
        occupants: body.people.map((person, index) => ({
          id: `person-${index}`,
          guestId: `guest-${bookingRoomId}-${index}`,
          fullName: person.fullName,
          ageGroup: person.ageGroup,
          isPrimary: index === 0,
          erased: false,
        })),
      });
      if (booking.folio) booking.folioLockedAt = now;
      if (booking.rooms.every(({ status }) => status !== 'PENDING')) booking.status = 'CHECKED_IN';
      return json(
        {
          booking,
          guestCredential: {
            accessToken: 'fixture',
            expiresAt: later,
            guestUrl,
            reservationId: `reservation-${bookingRoomId}`,
          },
        },
        201,
      );
    }
    record.unanswered.push(path);
    return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
  };
  await page.route('**/api/**', answer);
  // While requests are intercepted a new window's own requests never leave, so its fonts would wait forever.
  record.stopAnswering = () => page.unroute('**/api/**', answer);
  record.answerAgain = () => page.route('**/api/**', answer);
  await rememberConsoleSession(page, origin, session);
  await page.goto(`${origin}/hotel/bookings`);
  await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
  await page.getByRole('button', { name: 'BK-STEPS', exact: true }).click();
  await page.getByRole('button', { name: 'Nhận phòng thủ công', exact: true }).click();
  const popup = page.getByRole('dialog', { name: 'Nhận phòng cho khách', exact: true });
  await popup.waitFor();
  return { ...record, popup, record };
}

const button = (popup, name) => popup.getByRole('button', { name, exact: true });
const heading = (popup, name) => popup.getByRole('heading', { name, exact: true }).waitFor();
const field = (popup, name) => popup.getByRole('textbox', { name, exact: true });
// Entering motion starts on the frame after a screen mounts, so one that just appeared has none to wait for yet.
const settled = (page) =>
  page.evaluate(async () => {
    await new Promise((done) => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(done)));
    await Promise.all(globalThis.document.getAnimations().map((motion) => motion.finished));
  });
const shot = async (page, name) => {
  await settled(page).catch(() => undefined);
  await page.screenshot({ path: resolve(directory, `${name}.png`) });
};
/** `reports` are the kinds the app counted of the failures the scenario provoked; none unless it provoked one. */
async function finish({ context, record }, reports = []) {
  expect(record.errors).toEqual([]);
  expect(record.unanswered).toEqual([]);
  await expect.poll(() => record.reports).toEqual(reports);
  await context.close();
}
/** Whatever else a block needs once the booking's guest opened it. */
async function completePerson(page, popup, documentNumber = adult['Số giấy tờ']) {
  await button(popup, 'Ngày sinh').click();
  await chooseCalendarYear(page, 1990);
  await popup.getByRole('button', { name: /, 15 tháng \d+, 1990$/ }).click();
  await popup.getByRole('combobox', { name: 'Giới tính', exact: true }).click();
  await page.getByRole('option', { name: 'Nữ', exact: true }).click();
  await popup.getByRole('combobox', { name: 'Lý do lưu trú', exact: true }).click();
  await page.getByRole('option', { name: 'Du lịch', exact: true }).click();
  await field(popup, 'Số giấy tờ').fill(documentNumber);
  await field(popup, 'Địa chỉ').fill(adult['Địa chỉ']);
}
/** The popup never scrolls sideways and its action stays on screen. */
/** A step's name wrapped or broken inside a word no longer reads as one. */
async function stepNamesOnOneLine(popup) {
  for (const name of ['Chọn phòng', 'Người ở', 'Tiền']) {
    const box = await popup.getByText(name, { exact: true }).first().boundingBox();
    expect(box.height, name).toBeLessThanOrEqual(24);
  }
}
async function fits(page, popup, action) {
  const sideways = await popup.evaluate(
    (dialog) =>
      [...dialog.querySelectorAll('*')].filter(
        (element) =>
          ['auto', 'scroll'].includes(globalThis.getComputedStyle(element).overflowX) &&
          element.scrollWidth > element.clientWidth + 1,
      ).length,
  );
  expect(sideways, 'sideways scrolling').toBe(0);
  const box = await button(popup, action).boundingBox();
  expect(box.y + box.height, 'action on screen').toBeLessThanOrEqual(page.viewportSize().height);
  expect(box.x + box.width, 'action inside the width').toBeLessThanOrEqual(page.viewportSize().width);
}

describe.runIf(process.env.FE_CHECK_IN_STEPS_CONSOLE_BROWSER_TEST === '1')('Console check-in in steps', () => {
  beforeAll(async () => {
    await mkdir(directory, { recursive: true });
    ({ origin, stop } = await startConsoleHost());
    browser = await chromium.launch(browserOptions());
  }, 180000);
  afterAll(async () => {
    await cleanupAll(() => browser?.close(), stop);
  });

  it('walks room, people and money for a guest booked by someone else, and hands over the room', async () => {
    const run = await scenario({
      booking: {
        bookingForOther: true,
        stayingGuest: { guestId: 'guest-stay', fullName: 'Trần Bình', phone: '0902222222', erased: false },
      },
      early: { tier: 'EARLY', amount: 150000 },
    });
    const { page, popup } = run;
    // Step 1: who arrives, which step, and the ready rooms as cards instead of dropdowns.
    await heading(popup, 'Khách sẽ ở phòng nào?');
    await popup.getByText('Các phòng dưới đây đã dọn sạch và đang trống.', { exact: true }).waitFor();
    await popup.getByText('Trần Bình', { exact: true }).waitFor();
    await popup.getByText('Phòng Đơn · 1 phòng · 2 đêm', { exact: true }).waitFor();
    expect(await popup.getByRole('combobox').count()).toBe(0);
    expect(await popup.getByRole('radio').count()).toBe(3);
    await fits(page, popup, 'Tiếp tục');
    await stepNamesOnOneLine(popup);
    await shot(page, '01-step-room');
    // Nothing chosen: the question is answered in place, nothing is locked.
    await button(popup, 'Tiếp tục').click();
    await popup.getByText('Chọn một phòng đang sẵn sàng để tiếp tục.', { exact: true }).waitFor();
    // The refusal moves focus to the question a frame after it paints; the keys below belong after that.
    await settled(page);
    const focused = (attribute) =>
      page.evaluate((name) => globalThis.document.activeElement?.getAttribute(name), attribute);
    expect(await focused('aria-label')).toBe('Phòng sẵn sàng');
    // Keyboard: one tab stop, the arrows choose.
    const first = popup.getByRole('radio', { name: '101', exact: true });
    await page.keyboard.press('Tab');
    expect(await focused('aria-label')).toBe('101');
    await page.keyboard.press('ArrowRight');
    const chosen = popup.getByRole('radio', { name: '102', exact: true });
    expect(await chosen.getAttribute('aria-checked')).toBe('true');
    expect(await chosen.evaluate((radio) => radio === globalThis.document.activeElement)).toBe(true);
    expect(await first.getAttribute('tabindex')).toBe('-1');
    expect(await chosen.evaluate((card) => globalThis.getComputedStyle(card).cursor)).toBe('pointer');
    await shot(page, '02-step-room-chosen');
    await button(popup, 'Tiếp tục').click();
    // Step 2: the staying guest, never the booker, opens the form with what may be read.
    await heading(popup, 'Những ai sẽ ở phòng này?');
    expect(await field(popup, 'Họ và tên').inputValue()).toBe('Trần Bình');
    expect(await field(popup, 'Số điện thoại').inputValue()).toBe('0902222222');
    await popup.getByRole('combobox', { name: 'Quốc tịch', exact: true }).getByText('Hàn Quốc').waitFor();
    expect(run.record.reads).toContain('guest-stay');
    expect(run.record.reads).not.toContain('guest-booker');
    await popup.getByText('Phòng 102', { exact: true }).waitFor();
    await shot(page, '03-step-people-prefilled');
    // The filled-in name is still the receptionist's to change, and a missing field keeps the step.
    await field(popup, 'Họ và tên').fill('Trần Bình An');
    await button(popup, 'Tiếp tục').click();
    await popup.getByText('Địa chỉ từ 5 đến 300 ký tự.', { exact: true }).waitFor();
    await heading(popup, 'Những ai sẽ ở phòng này?');
    await completePerson(page, popup);
    await button(popup, 'Tiếp tục').click();
    // Step 3: what the guest really owes, read from the folio, and the surcharge choice.
    await heading(popup, 'Tiền của khách');
    await popup.getByText('Tiền phòng và VAT', { exact: true }).waitFor();
    await popup.getByText('2.200.000 ₫', { exact: true }).waitFor();
    await popup.getByText('Khách đã cọc', { exact: true }).waitFor();
    await popup.getByText('500.000 ₫', { exact: true }).waitFor();
    await popup.getByText('1.700.000 ₫', { exact: true }).waitFor();
    await popup.getByText('Khách trả phần còn lại khi trả phòng.', { exact: true }).waitFor();
    expect(await popup.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('23');
    expect(await popup.getByText('Số tiền thu').count()).toBe(0);
    await popup.getByText('1 người ở', { exact: true }).waitFor();
    await button(popup, 'Giao phòng 102').click();
    await popup.getByText('Chọn tính hoặc miễn phụ thu nhận phòng sớm.', { exact: true }).waitFor();
    expect(run.record.posts).toEqual([]);
    await popup.getByText('Miễn phụ thu', { exact: true }).click();
    await fits(page, popup, 'Giao phòng 102');
    await shot(page, '04-step-money');
    // Going back keeps everything.
    await button(popup, 'Sửa người ở').click();
    expect(await field(popup, 'Họ và tên').inputValue()).toBe('Trần Bình An');
    await button(popup, 'Tiếp tục').click();
    await button(popup, 'Giao phòng 102').click();
    await page.getByText('Đã giao phòng 102', { exact: true }).waitFor();
    const { body } = run.record.posts[0];
    expect(body).toMatchObject({ roomId: 'r-102', applyEarlySurcharge: false });
    expect(body.people).toMatchObject([
      {
        fullName: 'Trần Bình An',
        phone: '0902222222',
        nationality: 'KR',
        documentNumber: adult['Số giấy tờ'],
        gender: 'female',
        ageGroup: 'ADULT',
      },
    ]);
    // The name was changed, so this is no longer the booking's guest profile.
    expect(body.people[0]).not.toHaveProperty('guestId');
    expect(body).not.toHaveProperty('checkinGroupCode');
    // The success screen.
    await popup.getByText('Trần Bình An đã nhận phòng', { exact: true }).waitFor();
    await popup.getByText('Đang có khách', { exact: true }).waitFor();
    await popup.getByText('Dự kiến trả', { exact: true }).waitFor();
    await popup.getByText('Đại diện', { exact: true }).waitFor();
    await popup.getByText('QR dịch vụ phòng', { exact: true }).waitFor();
    await popup.getByText('Mời khách quét để sử dụng dịch vụ', { exact: true }).waitFor();
    await popup.getByText(/^Hiệu lực đến /).waitFor();
    await popup.getByRole('img', { name: 'Mã QR truy cập dịch vụ lưu trú', exact: true }).first().waitFor();
    expect(await popup.getByText(/Mã lưu trú/).count()).toBe(0);
    expect(await button(popup, 'Nhận phòng tiếp').count()).toBe(0);
    await button(popup, 'Đóng').last().waitFor();
    await shot(page, '05-success');
    await popup.evaluate((dialog) => dialog.querySelector('[role="status"]')?.scrollIntoView());
    await page.mouse.wheel(0, 600);
    await shot(page, '05-success-bottom');
    // In mã QR really prints: the paper opens with its styles and its QR drawn.
    await run.record.stopAnswering();
    const printed = page.waitForEvent('popup');
    await button(popup, 'In mã QR').click();
    const paper = await printed;
    await paper.getByText('PHÒNG 102', { exact: true }).waitFor();
    await paper.getByText('Khách sạn Sông Hàn', { exact: true }).waitFor();
    await paper.getByText('Dịch vụ trong tầm tay', { exact: true }).waitFor();
    await paper.waitForFunction(() => globalThis.printRequested === true);
    const qr = paper.getByRole('img', { name: 'Mã QR truy cập dịch vụ lưu trú', exact: true });
    expect(await qr.evaluate((image) => image.tagName === 'IMG' && image.complete && image.naturalWidth > 0)).toBe(
      true,
    );
    const printedStyle = await paper
      .getByText('PHÒNG 102', { exact: true })
      .evaluate((node) => globalThis.getComputedStyle(node).fontWeight);
    expect(Number(printedStyle)).toBeGreaterThanOrEqual(600);
    await paper.screenshot({ path: resolve(directory, '06-print-paper.png') });
    await paper.pdf({ path: resolve(directory, '06-print-paper.pdf'), preferCSSPageSize: true });
    await paper.close();
    await run.record.answerAgain();
    // A blocked print window is said plainly and the screen stays usable.
    await page.evaluate(() => {
      globalThis.open = () => null;
    });
    await button(popup, 'In mã QR').click();
    const blocked = popup.getByRole('status').filter({ hasText: 'Không mở được cửa sổ in. Vui lòng thử lại.' });
    await blocked.waitFor();
    // In the page but still transparent is not yet said to anyone.
    await expect.poll(() => blocked.evaluate((notice) => globalThis.getComputedStyle(notice).opacity)).toBe('1');
    await shot(page, '07-print-failed');
    await button(popup, 'Đóng').last().click();
    await blocked.waitFor({ state: 'hidden' });
    await button(popup, 'Đóng').last().click();
    await popup.waitFor({ state: 'hidden' });
    await finish(run);
  }, 180000);

  it('passes step 1 by itself when the booking already holds a ready room', async () => {
    const run = await scenario({
      rooms: [bookedRoom('room-a', { roomId: 'r-104', roomCode: '104' })],
      // The booking's own hold reads as booked.
      ready: [readyRoom('r-104', '104', { available: false, reasons: ['BOOKED'] }), readyRoom('r-101', '101')],
    });
    const { page, popup } = run;
    await heading(popup, 'Những ai sẽ ở phòng này?');
    expect(await field(popup, 'Họ và tên').inputValue()).toBe('Nguyễn An');
    await popup.getByText('Phòng 104', { exact: true }).waitFor();
    await shot(page, '08-one-room-auto');
    await button(popup, 'Sửa phòng').click();
    await heading(popup, 'Khách sẽ ở phòng nào?');
    expect(await popup.getByRole('radio', { name: '104', exact: true }).getAttribute('aria-checked')).toBe('true');
    await button(popup, 'Tiếp tục').click();
    await heading(popup, 'Những ai sẽ ở phòng này?');
    await completePerson(page, popup);
    await button(popup, 'Tiếp tục').click();
    await button(popup, 'Giao phòng 104').click();
    await page.getByText('Đã giao phòng 104', { exact: true }).waitFor();
    expect(run.record.posts[0].body).not.toHaveProperty('roomId');
    // The name stayed as booked, so the stay keeps the booking's guest profile.
    expect(run.record.posts[0].body.people[0]).toMatchObject({ fullName: 'Nguyễn An', guestId: 'guest-booker' });
    await finish(run);
  }, 120000);

  it('asks for another room when the room the booking holds is not clean', async () => {
    const run = await scenario({
      rooms: [bookedRoom('room-a', { roomId: 'r-104', roomCode: '104' })],
      ready: [readyRoom('r-104', '104', { statusCode: 'DIRTY' }), readyRoom('r-101', '101')],
    });
    const { popup } = run;
    await popup.getByText('Phòng 104 đã xếp cho khách chưa sẵn sàng.', { exact: true }).waitFor();
    await button(popup, 'Tiếp tục').click();
    await popup.getByText('Chọn một phòng đang sẵn sàng để tiếp tục.', { exact: true }).waitFor();
    await popup.getByRole('radio', { name: '101', exact: true }).click();
    await button(popup, 'Tiếp tục').click();
    await heading(popup, 'Những ai sẽ ở phòng này?');
    await finish(run);
  }, 60000);

  it('receives a group room by room without carrying the first person over', async () => {
    const run = await scenario({
      rooms: [bookedRoom('room-a'), bookedRoom('room-b', { roomTypeId: 'suite' })],
      ready: [readyRoom('r-101', '101'), readyRoom('r-201', '201', { roomTypeId: 'suite' })],
    });
    const { page, popup } = run;
    await heading(popup, 'Nhận phòng nào trong đặt phòng?');
    await popup.getByText('Đặt phòng còn 2 phòng chờ nhận.', { exact: true }).waitFor();
    expect(await popup.getByText(/Phòng chưa xếp/).count()).toBe(0);
    await button(popup, 'Tiếp tục').click();
    await popup.getByText('Chọn phòng nhận khách.', { exact: true }).waitFor();
    await popup.getByRole('radio', { name: 'Phòng Đơn', exact: true }).click();
    await heading(popup, 'Khách sẽ ở phòng nào?');
    await popup.getByRole('radio', { name: '101', exact: true }).click();
    await shot(page, '09-group-pick-room');
    await button(popup, 'Tiếp tục').click();
    expect(await field(popup, 'Họ và tên').inputValue()).toBe('Nguyễn An');
    await completePerson(page, popup);
    await button(popup, 'Tiếp tục').click();
    await popup.getByText('Số tiền tính cho cả 2 phòng của đặt phòng.', { exact: true }).waitFor();
    await button(popup, 'Giao phòng 101').click();
    await page.getByText('Đã giao phòng 101', { exact: true }).waitFor();
    await shot(page, '10-group-success');
    await button(popup, 'Nhận phòng tiếp').click();
    // The next room asks again and never reuses the person just seated.
    await heading(popup, 'Khách sẽ ở phòng nào?');
    await popup.getByRole('radio', { name: '201', exact: true }).click();
    await button(popup, 'Tiếp tục').click();
    await heading(popup, 'Những ai sẽ ở phòng này?');
    expect(await field(popup, 'Họ và tên').inputValue()).toBe('');
    await shot(page, '11-group-next-room-empty');
    await field(popup, 'Họ và tên').fill('Lê Văn Cường');
    await completePerson(page, popup, '001190654321');
    await button(popup, 'Tiếp tục').click();
    await button(popup, 'Giao phòng 201').click();
    await page.getByText('Đã giao phòng 201', { exact: true }).waitFor();
    expect(await button(popup, 'Nhận phòng tiếp').count()).toBe(0);
    expect(run.record.posts.map(({ bookingRoomId }) => bookingRoomId)).toEqual(['room-a', 'room-b']);
    expect(run.record.posts[0].body.people[0].guestId).toBe('guest-booker');
    expect(run.record.posts[1].body.people[0].fullName).toBe('Lê Văn Cường');
    expect(run.record.posts[1].body.people[0]).not.toHaveProperty('guestId');
    await finish(run);
  }, 180000);

  it('asks a group once how it pays, on the money step, and only reads it back afterwards', async () => {
    const run = await scenario({
      rooms: [bookedRoom('room-a'), bookedRoom('room-b', { roomTypeId: 'suite' })],
      ready: [readyRoom('r-101', '101'), readyRoom('r-201', '201', { roomTypeId: 'suite' })],
      booking: { folio: { folioId: 'folio', status: 'OPEN', total: 2000000, vat: 0, paid: 0, balance: 2000000 } },
    });
    const { page, popup } = run;
    await popup.getByRole('radio', { name: 'Phòng Đơn', exact: true }).click();
    await popup.getByRole('radio', { name: '101', exact: true }).click();
    await button(popup, 'Tiếp tục').click();
    await completePerson(page, popup);
    await button(popup, 'Tiếp tục').click();
    await heading(popup, 'Tiền của khách');
    const way = popup.getByRole('combobox', { name: 'Cách thanh toán của đoàn', exact: true });
    await way.waitFor();
    expect(await way.innerText(), 'nothing is preselected').toContain('Chọn cách thanh toán');
    await button(popup, 'Giao phòng 101').click();
    await popup.getByText('Vui lòng chọn một mục.', { exact: true }).waitFor();
    expect(run.record.posts).toHaveLength(0);
    await way.click();
    await page.getByRole('option', { name: /^Trả riêng/ }).click();
    await popup.getByText('Mỗi phòng tự trả tiền phòng và dịch vụ của phòng mình.', { exact: true }).waitFor();
    await button(popup, 'Giao phòng 101').click();
    await page.getByText('Đã giao phòng 101', { exact: true }).waitFor();
    expect(run.record.posts[0].body.paymentMode).toBe('SEPARATE');
    await button(popup, 'Nhận phòng tiếp').click();
    await popup.getByRole('radio', { name: '201', exact: true }).click();
    await button(popup, 'Tiếp tục').click();
    await field(popup, 'Họ và tên').fill('Lê Văn Cường');
    await completePerson(page, popup, '001190654321');
    await button(popup, 'Tiếp tục').click();
    // The first room locked the way of paying: it reads back, and the second room sends no choice of its own.
    await popup.getByText('Muốn đổi: hủy nhận phòng đó khi chưa có phòng khác đang ở, rồi tạo mã QR mới.').waitFor();
    await popup.getByText('Trả riêng', { exact: true }).waitFor();
    expect(await way.count(), 'no choice left').toBe(0);
    await button(popup, 'Giao phòng 201').click();
    await page.getByText('Đã giao phòng 201', { exact: true }).waitFor();
    expect(run.record.posts[1].body).not.toHaveProperty('paymentMode');
    await finish(run);
  }, 180000);

  it('opens the next room empty when the popup is reopened for it', async () => {
    const seated = {
      id: 'person-0',
      guestId: 'guest-booker',
      fullName: 'Nguyễn An',
      ageGroup: 'ADULT',
      isPrimary: true,
      erased: false,
    };
    const run = await scenario({
      rooms: [
        bookedRoom('room-a', {
          roomId: 'r-101',
          roomCode: '101',
          status: 'IN_HOUSE',
          reservationId: 'reservation-room-a',
          occupants: [seated],
        }),
        bookedRoom('room-b', { roomTypeId: 'suite' }),
      ],
      ready: [readyRoom('r-201', '201', { roomTypeId: 'suite' })],
      booking: { status: 'CHECKED_IN' },
    });
    const { popup } = run;
    await popup.getByRole('radio', { name: '201', exact: true }).click();
    await button(popup, 'Tiếp tục').click();
    await heading(popup, 'Những ai sẽ ở phòng này?');
    expect(await field(popup, 'Họ và tên').inputValue()).toBe('');
    expect(await field(popup, 'Số điện thoại').inputValue()).toBe('');
    expect(run.record.reads).not.toContain('guest-booker');
    await finish(run);
  }, 120000);

  // A booking left from before the hotel moved to its external PMS. The mock answers what BookingAccess answers: every
  // booking write of such a hotel is refused, so the check-in stops here and the popup says why.
  it('shows an external PMS hotel no money, and says so when the backend refuses the room', async () => {
    const run = await scenario({
      pmsProfileId: 'EXTERNAL',
      checkIn: () => ({
        status: 409,
        body: { code: 'BOOKING_PMS_MODE_EXTERNAL', message: 'Booking writes run only when StayFlow is the PMS' },
      }),
    });
    const { page, popup } = run;
    await popup.getByRole('radio', { name: '101', exact: true }).click();
    expect(await popup.getByText('Tiền', { exact: true }).count()).toBe(0);
    await shot(page, '12-external-room');
    await button(popup, 'Tiếp tục').click();
    await heading(popup, 'Những ai sẽ ở phòng này?');
    await completePerson(page, popup);
    await fits(page, popup, 'Giao phòng 101');
    await shot(page, '13-external-people');
    await button(popup, 'Giao phòng 101').click();
    const refusal = popup.getByRole('status').filter({
      hasText: 'Khách sạn đang dùng PMS bên ngoài nên không thể ghi dữ liệu này.',
    });
    await refusal.waitFor();
    await heading(popup, 'Những ai sẽ ở phòng này?');
    await shot(page, '13b-external-refused');
    expect(await page.getByText('Đã giao phòng 101', { exact: true }).count()).toBe(0);
    expect(run.record.reads).not.toContain('folio');
    expect(run.record.reads).not.toContain('early');
    expect(run.record.posts[0].body).not.toHaveProperty('applyEarlySurcharge');
    await finish(run);
  }, 120000);

  it('takes the receptionist to the step a refusal is about', async () => {
    const answers = [
      { status: 409, body: { code: 'BOOKING_ROOM_NOT_READY', message: 'Not ready' } },
      {
        status: 400,
        body: { code: 'VALIDATION_FAILED', message: 'Bad name', params: { field: 'people[0].address' } },
      },
      {
        status: 409,
        body: {
          code: 'BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED',
          message: 'Decide',
          params: { amount: 150000, earlyMinutes: 60 },
        },
      },
    ];
    const run = await scenario({ checkIn: () => answers.shift() ?? null });
    const { page, popup } = run;
    await popup.getByRole('radio', { name: '101', exact: true }).click();
    await button(popup, 'Tiếp tục').click();
    await completePerson(page, popup);
    await button(popup, 'Tiếp tục').click();
    await button(popup, 'Giao phòng 101').click();
    // The room stopped being ready: back on step 1, its error on the cards.
    await heading(popup, 'Khách sẽ ở phòng nào?');
    await popup.getByText('Phòng chưa sẵn sàng đón khách.', { exact: true }).waitFor();
    await shot(page, '14-error-back-to-room');
    await popup.getByRole('radio', { name: '102', exact: true }).click();
    await button(popup, 'Tiếp tục').click();
    await button(popup, 'Tiếp tục').click();
    await button(popup, 'Giao phòng 102').click();
    // A field of a hidden step: back on step 2, the message under that field.
    await heading(popup, 'Những ai sẽ ở phòng này?');
    await popup.getByText('Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.', { exact: true }).waitFor();
    await shot(page, '15-error-back-to-people');
    await field(popup, 'Địa chỉ').fill('15 Trần Phú, Đà Nẵng');
    await button(popup, 'Tiếp tục').click();
    await button(popup, 'Giao phòng 102').click();
    // The server asks for a surcharge decision nobody was shown.
    await popup.getByText('Nhận phòng sớm: phụ thu 150.000 ₫.', { exact: true }).waitFor();
    await popup.getByText('Tính phụ thu', { exact: true }).click();
    await button(popup, 'Giao phòng 102').click();
    await page.getByText('Đã giao phòng 102', { exact: true }).waitFor();
    expect(run.record.posts.at(-1).body.applyEarlySurcharge).toBe(true);
    await finish(run);
  }, 180000);

  it('still hands over the room when the money cannot be read or may not be seen', async () => {
    let healthy = false;
    const failing = await scenario({
      folio: () =>
        healthy ? { status: 200, json: folioFixture } : { status: 500, json: { code: 'INTERNAL', message: 'Down' } },
    });
    await failing.popup.getByRole('radio', { name: '101', exact: true }).click();
    await button(failing.popup, 'Tiếp tục').click();
    await completePerson(failing.page, failing.popup);
    await button(failing.popup, 'Tiếp tục').click();
    await failing.popup
      .getByText('Chưa tải được tiền của khách. Vẫn giao phòng được bình thường.', { exact: true })
      .waitFor();
    await shot(failing.page, '16-money-read-failed');
    healthy = true;
    await button(failing.popup, 'Thử lại').click();
    await failing.popup.getByText('1.700.000 ₫', { exact: true }).waitFor();
    healthy = false;
    await button(failing.popup, 'Giao phòng 101').click();
    await failing.page.getByText('Đã giao phòng 101', { exact: true }).waitFor();
    // The failed money read is the only failure the app counts, once, however often the read failed.
    await finish(failing, ['api_5xx']);

    const blind = await scenario({ permissions: basePermissions.filter((code) => code !== 'billing.folio.read') });
    await blind.popup.getByRole('radio', { name: '101', exact: true }).click();
    await button(blind.popup, 'Tiếp tục').click();
    await completePerson(blind.page, blind.popup);
    await button(blind.popup, 'Tiếp tục').click();
    await blind.popup
      .getByText('Bạn chưa có quyền xem tiền của đặt phòng. Vẫn giao phòng được bình thường.', { exact: true })
      .waitFor();
    await shot(blind.page, '17-money-no-permission');
    expect(blind.record.reads).not.toContain('folio');
    await button(blind.popup, 'Giao phòng 101').click();
    await blind.page.getByText('Đã giao phòng 101', { exact: true }).waitFor();
    await finish(blind);
  }, 180000);

  it('says so when the QR cannot be issued, the check-in having succeeded, and fetches it again', async () => {
    const run = await scenario({ guestUrl: '', qr: (attempt) => ({ status: attempt === 1 ? 500 : 200 }) });
    const { page, popup } = run;
    await popup.getByRole('radio', { name: '101', exact: true }).click();
    await button(popup, 'Tiếp tục').click();
    await completePerson(page, popup);
    await button(popup, 'Tiếp tục').click();
    await button(popup, 'Giao phòng 101').click();
    await page.getByText('Đã giao phòng 101', { exact: true }).waitFor();
    await popup.getByText('Phòng đã nhận khách. Chưa tải được QR, vui lòng thử lại.', { exact: true }).waitFor();
    expect(await button(popup, 'In mã QR').count()).toBe(0);
    await shot(page, '18-qr-fallback');
    await button(popup, 'Tải lại QR').click();
    await button(popup, 'In mã QR').waitFor();
    expect(run.record.qrAsked).toBe(2);
    // The refused QR is a server failure the app counts.
    await finish(run, ['api_5xx']);
  }, 120000);

  it('confirms a held booking from the popup first', async () => {
    const run = await scenario({
      booking: { status: 'HOLD', holdExpiresAt: later, confirmedAt: null },
    });
    const { page, popup } = run;
    await button(popup, 'Xác nhận đặt phòng').click();
    await page.waitForFunction(() => globalThis.document.body.innerText.includes('Xác nhận đặt phòng') === false);
    expect(run.record.posts.map(({ path }) => path.split('/').at(-1))).toEqual(['confirm']);
    await heading(popup, 'Khách sẽ ở phòng nào?');
    await finish(run);
  }, 60000);

  it('fits a phone-width popup and moves without motion when the reader asks for none', async () => {
    const run = await scenario({
      viewport: { width: 390, height: 844 },
      contextOptions: { reducedMotion: 'reduce' },
    });
    const { page, popup } = run;
    await popup.getByRole('radio', { name: '101', exact: true }).click();
    await fits(page, popup, 'Tiếp tục');
    await stepNamesOnOneLine(popup);
    await shot(page, '19-narrow-room');
    await button(popup, 'Tiếp tục').click();
    await heading(popup, 'Những ai sẽ ở phòng này?');
    await fits(page, popup, 'Tiếp tục');
    await shot(page, '20-narrow-people');
    await finish(run);
  }, 60000);
});
