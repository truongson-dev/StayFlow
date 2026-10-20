import { cleanupAll } from './cleanup.mjs';
import { Buffer } from 'node:buffer';
import { chooseCalendarYear } from './calendar-year-wheel-controls.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { groupBookingDetail, nativeReservationConsoleFixture } from './native-reservation-console-fixture.mjs';
import { isProcessStepRequest } from './process-step-fixture.mjs';

const enabled = process.env.FE_NATIVE_RESERVATION_CONSOLE_BROWSER_TEST === '1';
const output = resolve('test-results/native-reservation-console');

/** Component-browser boundary: production Console + real shared features, synthetic API, no claim of DB/provider/device proof. */
async function withConsoleFixture(run) {
  const { origin, stop } = await startConsoleHost();
  let browser;
  try {
    browser = await chromium.launch(browserOptions());
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
    const fixture = nativeReservationConsoleFixture();
    await fixture.install(page);
    await rememberConsoleSession(page, origin, fixture.session);
    await mkdir(output, { recursive: true });
    const reads = [];
    const managementRead = (url) => /\/reservations\/(managed|[^/]+\/management)$/.test(new URL(url).pathname);
    page.on('request', (request) => {
      if (managementRead(request.url())) reads.push({ event: 'request', path: new URL(request.url()).pathname });
    });
    page.on('response', (response) => {
      if (managementRead(response.url()))
        reads.push({ event: 'response', path: new URL(response.url()).pathname, status: response.status() });
    });
    try {
      await run({ page, fixture, origin });
    } catch (error) {
      await page.screenshot({ path: resolve(output, 'failure-latest.png') }).catch(() => undefined);
      await writeFile(resolve(output, 'failure-latest.json'), JSON.stringify({ reads }, null, 2));
      throw error;
    }
    expect(fixture.errors, 'Unexpected browser exceptions').toEqual([]);
    expect(fixture.unexpected, 'Unimplemented fixture requests').toEqual([]);
    // A run that provokes a failure says which kinds the app must have counted of it; any other run counts none.
    await expect
      .poll(() => [...new Set(fixture.reports)], { message: 'Failures the app counted' })
      .toEqual(fixture.expectedReports ?? []);
  } finally {
    await cleanupAll(() => browser?.close(), stop);
  }
}

async function expectNoHorizontalOverflow(page, surface = page.getByRole('main')) {
  await expect
    .poll(() => page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth + 1))
    .toBe(true);
  // The shell's media-query state settles separately from the document after a viewport change.
  await expect.poll(() => surface.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
}

async function choose(page, surface, label, value) {
  await surface.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: value, exact: true }).click();
}

async function openStay(page, roomCode = '101') {
  await page
    .getByRole('main')
    .getByRole('button', { name: new RegExp(`^Phòng ${roomCode},`) })
    .click();
  const detail = page.getByRole('region', { name: 'Chi tiết lưu trú', exact: true });
  await detail.getByRole('heading', { name: `Phòng ${roomCode}`, exact: true }).waitFor();
  return detail;
}

/** Lets a surface finish opening, so a screenshot shows it as the desk sees it. */
const settled = (surface) =>
  surface.evaluate((node) => Promise.all(node.getAnimations({ subtree: true }).map((run) => run.finished)));

const accountDialog = (page, roomCode = '101') =>
  page.getByRole('dialog', { name: `Khách trải nghiệm ${Number(roomCode) - 100}`, exact: true });

async function openAccount(page, roomCode = '101') {
  const detail = await openStay(page, roomCode);
  await detail.getByRole('tab', { name: 'Chi phí', exact: true }).click();
  const account = accountDialog(page, roomCode);
  await account.getByText('Các khoản tiền', { exact: true }).first().waitFor();
  return { detail, account };
}

/** The money shows, is not cut off by its own dialog, and nothing sits over it. A viewport change remounts the dialog. */
async function expectMoneyShown(account) {
  await expect
    .poll(() =>
      account
        .evaluate((dialog) => {
          const box = dialog.getBoundingClientRect();
          const middle = dialog.ownerDocument.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return dialog.contains(middle) && box.height > 360;
        })
        .catch(() => false),
    )
    .toBe(true);
}

async function openAccountAt(page, origin, roomCode = '101') {
  const id = `stay-${Number(roomCode) - 100}`;
  await page.goto(`${origin}/hotel/reservations/${id}?accommodationId=hotel&tab=account`);
  const account = accountDialog(page, roomCode);
  await account.getByRole('button', { name: `Phòng ${roomCode}`, exact: true }).waitFor();
  return { account };
}

/** The money reads of a stay, whichever of the booking or reservation routes serves them. */
const folioReads = (fixture) => fixture.requests.filter((request) => /\/folios?$/.test(request.path));

it.runIf(enabled)(
  'renders a 100-room rack with one bounded scroll surface, switches view, and respects hidden names and prices',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      await page.goto(`${origin}/hotel/reservations`);
      const main = page.getByRole('main');
      const rack = main.getByRole('region', { name: 'Sơ đồ phòng', exact: true });
      await rack.getByRole('listitem').nth(99).waitFor();
      expect(await rack.getByRole('listitem').count()).toBe(100);
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 390, height: 844 },
        { width: 320, height: 700 },
      ]) {
        await page.setViewportSize(viewport);
        if (viewport.width < 1024) {
          const sidebar = page.locator('aside[aria-label="Thanh điều hướng"]');
          await expect.poll(() => sidebar.getAttribute('aria-hidden')).toBe('true');
          const geometry = await sidebar.evaluate(async (element) => {
            await Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
            const style = globalThis.getComputedStyle(element),
              box = element.getBoundingClientRect();
            return {
              left: box.left,
              right: box.right,
              width: box.width,
              transform: style.transform,
              cssWidth: style.width,
              minWidth: style.minWidth,
              position: style.position,
              className: element.className,
              mobile: globalThis.matchMedia('(max-width: 1023px)').matches,
            };
          });
          await writeFile(resolve(output, `sidebar-${viewport.width}.json`), JSON.stringify(geometry, null, 2));
          expect(geometry.right, `Closed navigation must not cover content at ${viewport.width}`).toBeLessThanOrEqual(
            1,
          );
        }
        await expectNoHorizontalOverflow(page);
        const searchBox = await main
          .getByRole('textbox', { name: 'Tìm phòng, khách, mã lưu trú', exact: true })
          .locator('xpath=ancestor::label[1]')
          .boundingBox();
        const filterBox = await main.getByRole('button', { name: 'Lọc', exact: true }).boundingBox();
        expect(filterBox.width).toBe(filterBox.height);
        expect(filterBox.height).toBe(searchBox.height);
        expect(Math.abs(filterBox.y + filterBox.height / 2 - searchBox.y - searchBox.height / 2)).toBeLessThan(2);
        await main.getByRole('button', { name: 'Lọc', exact: true }).click();
        const criteria = page.getByRole('dialog', { name: 'Lọc', exact: true });
        await criteria.getByText('Tầng', { exact: true }).waitFor();
        await criteria.getByText('Lọc trạng thái phòng', { exact: true }).waitFor();
        await criteria.getByText('Hạng phòng', { exact: true }).waitFor();
        expect(await criteria.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        await page.screenshot({ animations: 'disabled', path: resolve(output, `search-filter-${viewport.width}.png`) });
        await criteria.getByRole('button', { name: 'Đóng', exact: true }).click();
        // Prove the actual card arrangement: two useful columns on phones, unchanged five-column desktop rack.
        const cardGeometry = await rack.evaluate((element) =>
          ['101', '102', '103', '104', '105', '106'].map((code) => {
            const card = element.querySelector(`button[aria-label^="Phòng ${code},"]`);
            const box = card.getBoundingClientRect();
            return { code, left: box.left, right: box.right, top: box.top, bottom: box.bottom };
          }),
        );
        const first = cardGeometry[0],
          second = cardGeometry[1];
        const lastColumn = cardGeometry[viewport.width < 1024 ? 1 : 4];
        const nextRow = cardGeometry[viewport.width < 1024 ? 2 : 5];
        expect(Math.abs(second.top - first.top), `101/102 share a row at ${viewport.width}`).toBeLessThanOrEqual(1);
        expect(second.left, `101/102 have separate columns at ${viewport.width}`).toBeGreaterThanOrEqual(first.right);
        expect(Math.abs(lastColumn.top - first.top), `last column shares row at ${viewport.width}`).toBeLessThanOrEqual(
          1,
        );
        expect(nextRow.top, `next room starts a new row at ${viewport.width}`).toBeGreaterThanOrEqual(first.bottom);
        expect(first.left, `first card is not clipped at ${viewport.width}`).toBeGreaterThanOrEqual(0);
        expect(lastColumn.right, `last card fits the viewport at ${viewport.width}`).toBeLessThanOrEqual(
          viewport.width + 1,
        );
        await writeFile(resolve(output, `room-geometry-${viewport.width}.json`), JSON.stringify(cardGeometry, null, 2));
        const scroll = await rack.evaluate((element) => {
          const scrolls = (node) =>
            ['auto', 'scroll'].includes(globalThis.getComputedStyle(node).overflowY) &&
            node.scrollHeight > node.clientHeight + 1;
          let nestedParents = 0;
          for (let parent = element.parentElement; parent; parent = parent.parentElement)
            if (scrolls(parent)) nestedParents++;
          return {
            bounded: element.getBoundingClientRect().bottom <= globalThis.innerHeight + 1,
            scrolls: scrolls(element),
            nestedParents,
            nestedChildren: [...element.querySelectorAll('*')].filter(scrolls).length,
          };
        });
        expect(scroll, `100-room scroll at ${viewport.width}`).toEqual({
          bounded: true,
          scrolls: true,
          nestedParents: 0,
          nestedChildren: 0,
        });
        await page.screenshot({ path: resolve(output, `room-rack-${viewport.width}.png`) });
      }
      await main.getByRole('button', { name: 'Xem danh sách', exact: true }).click();
      await main.getByRole('table').waitFor();
      await expectNoHorizontalOverflow(page);
      expect(await main.getByText('STAY0005', { exact: true }).count()).toBe(1);
      await main.getByRole('button', { name: 'Xem dạng lưới', exact: true }).click();
      await expect.poll(() => rack.getByRole('listitem').count()).toBe(100);
      // A fresh authorization failure must remove a previously rendered private snapshot, not retain it as stale data.
      const warm = await openStay(page, '105');
      await warm.getByText('Khách trải nghiệm 5', { exact: true }).waitFor();
      const dateLines = await warm.locator('time').evaluateAll((dates) =>
        dates.map((date) => {
          const range = globalThis.document.createRange();
          range.selectNodeContents(date);
          return { lines: range.getClientRects().length, text: date.textContent };
        }),
      );
      expect(dateLines).toHaveLength(2);
      for (const date of dateLines) {
        expect(date.lines, `Date must remain on one line: ${date.text}`).toBe(1);
        expect(date.text).toMatch(/\d{4}/);
      }
      await expectNoHorizontalOverflow(page, warm);
      await warm.getByRole('button', { name: 'Đóng chi tiết lưu trú', exact: true }).click();
      await warm.waitFor({ state: 'detached' });
      const detailPath = '/api/booking/accommodations/hotel/reservations/stay-5/management';
      const deniedDetail = (url) => url.pathname === detailPath;
      const deny = (route) => route.fulfill({ status: 403, json: { code: 'PERMISSION_DENIED' } });
      await page.route(deniedDetail, deny);
      const detailDenied = page.waitForResponse(
        (response) => new URL(response.url()).pathname === detailPath && response.status() === 403,
      );
      // Register the response listener before moving the clock; cache state remains warmed and timers are not advanced.
      await page.clock.setSystemTime(new Date(Date.now() + 31_000));
      await main.getByRole('button', { name: /^Phòng 105,/ }).click();
      await detailDenied;
      const protectedDetail = page.getByRole('region', { name: 'Chi tiết lưu trú', exact: true });
      await expect.poll(() => protectedDetail.getByText(/Khách trải nghiệm|₫/).count()).toBe(0);
      expect(await protectedDetail.getByRole('button', { name: 'Trả phòng', exact: true }).count()).toBe(0);
      // Dismiss the visible error notice before using the header beneath it on a narrow screen.
      await page
        .getByRole('region', { name: 'Thông báo', exact: true })
        .getByRole('button', { name: 'Đóng', exact: true })
        .click();
      await protectedDetail.getByRole('button', { name: 'Đóng chi tiết lưu trú', exact: true }).click();
      await page.unroute(deniedDetail, deny);
      const listPath = '/api/booking/accommodations/hotel/reservations/managed';
      const deniedList = (url) => url.pathname === listPath;
      await page.route(deniedList, deny);
      const listDenied = page.waitForResponse(
        (response) => new URL(response.url()).pathname === listPath && response.status() === 403,
      );
      await main.getByRole('button', { name: 'Làm mới', exact: true }).click();
      await listDenied;
      await expect.poll(() => main.getByText(/Khách trải nghiệm/).count()).toBe(0);
      expect(await rack.count(), 'Denied cached stays must not turn occupied rooms into vacancies').toBe(0);
      await main.getByText('Chưa tải được danh sách lưu trú.', { exact: true }).waitFor();
      await page.screenshot({ path: resolve(output, 'warm-cache-denied-320.png') });
      await page.unroute(deniedList, deny);
      fixture.hidden = true;
      fixture.identity.permissionCodes = fixture.identity.permissionCodes.filter(
        (code) => !code.startsWith('billing.') && code !== 'guest.identity.read',
      );
      const before = folioReads(fixture).length;
      await page.reload();
      await rack.waitFor();
      expect(await main.getByText(/Khách trải nghiệm/).count()).toBe(0);
      expect(await main.getByText(/₫/).count()).toBe(0);
      const detail = await openStay(page, '105');
      await detail.getByText('STAY0005', { exact: true }).waitFor();
      expect(await detail.getByText(/Khách trải nghiệm|₫/).count()).toBe(0);
      expect(folioReads(fixture)).toHaveLength(before);
      await expectNoHorizontalOverflow(page, detail);
      await page.screenshot({ path: resolve(output, 'redacted-native-stay-320.png') });
    });
  },
  90000,
);

it.runIf(enabled)(
  'shows applied filters and resets one criterion or the whole set',
  async () => {
    await withConsoleFixture(async ({ page, origin }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${origin}/hotel/reservations`);
      const main = page.getByRole('main');
      const filterButton = main.getByRole('button', { name: 'Lọc', exact: true });
      await filterButton.click();
      const criteria = page.getByRole('dialog', { name: 'Lọc', exact: true });
      await criteria.getByRole('combobox', { name: 'Tầng', exact: true }).selectOption({ label: 'Tầng 1' });
      await criteria
        .getByRole('combobox', { name: 'Lọc trạng thái phòng', exact: true })
        .selectOption({ label: 'Đang ở · 6' });
      await criteria
        .getByRole('combobox', { name: 'Hạng phòng', exact: true })
        .selectOption({ label: 'Deluxe hướng phố' });
      await criteria.getByRole('button', { name: 'Đóng', exact: true }).click();

      const active = main.getByRole('group', { name: 'Đang áp dụng bộ lọc', exact: true });
      await active.getByRole('button', { name: 'Bỏ bộ lọc Tầng: Tầng 1', exact: true }).waitFor();
      await active.getByRole('button', { name: 'Bỏ bộ lọc Trạng thái: Đang ở', exact: true }).waitFor();
      await active.getByRole('button', { name: 'Bỏ bộ lọc Hạng phòng: Deluxe hướng phố', exact: true }).waitFor();
      await expect.poll(() => filterButton.getByText('3', { exact: true }).count()).toBe(1);
      await page.evaluate(() => globalThis.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({ animations: 'disabled', path: resolve(output, 'filter-active-390.png') });

      await active.getByRole('button', { name: 'Bỏ bộ lọc Trạng thái: Đang ở', exact: true }).click();
      await expect.poll(() => filterButton.getByText('2', { exact: true }).count()).toBe(1);
      expect(await active.getByRole('button', { name: 'Bỏ bộ lọc Trạng thái: Đang ở', exact: true }).count()).toBe(0);

      await active.getByRole('button', { name: 'Đặt lại bộ lọc', exact: true }).click();
      await expect.poll(() => main.getByRole('group', { name: 'Đang áp dụng bộ lọc', exact: true }).count()).toBe(0);
      expect(await filterButton.getByText('2', { exact: true }).count()).toBe(0);
      await page.evaluate(() => globalThis.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({ animations: 'disabled', path: resolve(output, 'filter-reset-390.png') });

      await filterButton.click();
      await expect.poll(() => criteria.getByRole('combobox', { name: 'Tầng', exact: true }).inputValue()).toBe('');
      await expect
        .poll(() => criteria.getByRole('combobox', { name: 'Lọc trạng thái phòng', exact: true }).inputValue())
        .toBe('all');
      await expect
        .poll(() => criteria.getByRole('combobox', { name: 'Hạng phòng', exact: true }).inputValue())
        .toBe('');
      await criteria.getByRole('button', { name: 'Đóng', exact: true }).click();

      let releaseRefresh;
      const refreshReleased = new Promise((resolve) => {
        releaseRefresh = resolve;
      });
      const listPath = '/api/booking/accommodations/hotel/reservations/managed';
      const isListRead = (url) => url.pathname === listPath;
      let delayNextListRead = true;
      const delayListRead = async (route) => {
        if (!delayNextListRead) {
          await route.fallback();
          return;
        }
        delayNextListRead = false;
        await refreshReleased;
        await route.fallback();
      };
      await page.route(isListRead, delayListRead);
      await main.getByRole('button', { name: 'Làm mới', exact: true }).click();
      const refreshing = main.getByRole('button', { name: 'Đang làm mới', exact: true });
      await refreshing.waitFor();
      expect(await refreshing.getAttribute('aria-busy')).toBe('true');
      expect(await refreshing.isDisabled()).toBe(true);
      expect(
        await refreshing
          .locator('svg')
          .evaluate((icon) => globalThis.getComputedStyle(icon.parentElement).animationName),
      ).not.toBe('none');
      await page.screenshot({ path: resolve(output, 'refresh-loading-390.png') });
      releaseRefresh();
      await main.getByRole('button', { name: 'Làm mới', exact: true }).waitFor();
      await page.unroute(isListRead, delayListRead);
    });
  },
  60000,
);

it.runIf(enabled)(
  'retries a received walk-in after a lost response with the same intent and reveals its guest QR deliberately',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      fixture.identity.permissionCodes.push('guest.checkin_group.read');
      // The response of the first walk-in is lost on the way.
      fixture.expectedReports = ['network'];
      const received = [];
      let created;
      fixture.handle = async ({ route, request, path, method, json }) => {
        if (path === '/api/booking/accommodations/hotel/availability') {
          await json({
            items: fixture.rooms
              .filter((room) => room.roomStatusId === 'ready')
              .map((room) => ({
                roomId: room.id,
                roomCode: room.code,
                roomTypeId: room.roomTypeId,
                statusCode: 'READY',
                available: true,
                reasons: [],
                businessStates: [],
              })),
          });
          return true;
        }
        if (path !== '/api/booking/accommodations/hotel/reservations/walk-in' || method !== 'POST') return false;
        const body = request.postDataJSON();
        received.push({ body, key: request.headers()['idempotency-key'] });
        if (received.length === 1) {
          await json({ code: 'BOOKING_CONFLICT', message: 'Room just taken' }, 409);
          return true;
        }
        if (body.applyEarlySurcharge === undefined) {
          await json(
            {
              code: 'BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED',
              message: 'Confirm surcharge',
              params: { amount: 200000, scheduledCheckIn: fixture.later, earlyMinutes: 60 },
            },
            409,
          );
          return true;
        }
        if (!created) {
          const room = fixture.rooms.find((entry) => entry.id === body.roomId);
          created = {
            ...fixture.stays[4],
            id: 'new-walk-in',
            code: 'WALK0007',
            roomId: room.id,
            roomCode: room.code,
            checkIn: fixture.now,
            checkOut: body.checkOut,
            occupants: [
              {
                identityId: 'new-person',
                guestId: null,
                fullName: body.people[0].fullName,
                ageGroup: 'ADULT',
                isPrimary: true,
                erased: false,
              },
            ],
          };
          fixture.stays.push(created);
          room.roomStatusId = 'occupied';
          await route.abort('failed');
          return true;
        }
        await json({
          reservation: {
            id: created.id,
            code: created.code,
            roomId: created.roomId,
            startsAt: created.checkIn,
            expiresAt: created.checkOut,
          },
          folioId: 'new-native-folio',
          guestCredential: {
            accessToken: 'fixture-guest-access',
            expiresAt: created.checkOut,
            reservationId: created.id,
            guestUrl: 'http://fixture.invalid/#token=fixture-guest-access',
          },
          idempotent: true,
        });
        return true;
      };
      await page.goto(`${origin}/hotel/reservations`);
      await page.getByRole('main').getByRole('button', { name: 'Nhận khách', exact: true }).click();
      const receive = page.getByRole('dialog', { name: 'Nhận khách trực tiếp', exact: true });
      expect(
        await receive.getByText('Khai báo trước', { exact: true }).count(),
        'Console walk-in stays manual even with declaration read permission',
      ).toBe(0);
      await choose(page, receive, 'Phòng sẵn sàng', '107 · Deluxe hướng phố');
      await receive.getByRole('textbox', { name: 'Họ và tên', exact: true }).fill('Khách trực tiếp độc lập');
      await receive.getByRole('button', { name: 'Ngày sinh', exact: true }).click();
      await chooseCalendarYear(page, 1990);
      await receive.getByRole('button', { name: /, 15 tháng \d+, 1990$/ }).click();
      await choose(page, receive, 'Giới tính', 'Nữ');
      await receive.getByRole('textbox', { name: 'Số giấy tờ', exact: true }).fill('001190123456');
      await receive.getByRole('textbox', { name: 'Địa chỉ', exact: true }).fill('12 Trần Phú, Đà Nẵng');
      await choose(page, receive, 'Lý do lưu trú', 'Công tác');
      const confirm = receive.getByRole('button', { name: 'Xác nhận nhận khách', exact: true });
      await confirm.click();
      await expect.poll(() => received.length).toBe(1);
      expect(created).toBeUndefined();
      // The typed occupant is a block of the form, so it stays on screen as typed.
      expect(await receive.getByRole('textbox', { name: 'Họ và tên', exact: true }).inputValue()).toBe(
        'Khách trực tiếp độc lập',
      );
      await expect.poll(() => confirm.getAttribute('aria-disabled')).not.toBe('true');
      await confirm.click();
      await receive.getByText(/^Phụ thu nhận sớm:/).waitFor();
      expect(received).toHaveLength(2);
      expect(created).toBeUndefined();
      // D1: the open surcharge question no longer locks Confirm; a press asks for the decision and sends nothing.
      expect(await confirm.isEnabled()).toBe(true);
      await confirm.click();
      await receive.getByText('Chọn tính hoặc miễn phụ thu nhận phòng sớm.', { exact: true }).waitFor();
      expect(received).toHaveLength(2);
      await receive.getByRole('radio', { name: 'Tính phụ thu', exact: true }).click();
      await confirm.click();
      await expect.poll(() => received.length).toBe(3);
      await expect.poll(() => confirm.getAttribute('aria-disabled')).not.toBe('true');
      await confirm.click();
      const receipt = page.getByRole('dialog', { name: 'Đã nhận khách', exact: true });
      await receipt.getByText('WALK0007', { exact: true }).waitFor();
      expect(received).toHaveLength(4);
      expect(received[0].key).toBeTruthy();
      expect(received[1]).toEqual(received[0]);
      expect(received[2].key).not.toBe(received[1].key);
      expect(received[2].body.applyEarlySurcharge).toBe(true);
      expect(received[3]).toEqual(received[2]);
      expect(fixture.stays.filter((stay) => stay.id === 'new-walk-in')).toHaveLength(1);
      expect(received[0].body).not.toHaveProperty('bookingId');
      expect(received[0].body).not.toHaveProperty('checkinGroupCode');
      expect(
        fixture.requests.filter((request) => request.method === 'POST' && request.path.endsWith('/bookings')),
      ).toEqual([]);
      expect(await receipt.getByRole('img', { name: 'Mã QR truy cập dịch vụ lưu trú', exact: true }).count()).toBe(0);
      await receipt.getByRole('button', { name: 'Hiện mã QR của khách', exact: true }).click();
      await receipt.getByRole('img', { name: 'Mã QR truy cập dịch vụ lưu trú', exact: true }).waitFor();
      expect(
        await page.evaluate(() =>
          JSON.stringify({ local: { ...globalThis.localStorage }, session: { ...globalThis.sessionStorage } }).includes(
            'fixture-guest-access',
          ),
        ),
      ).toBe(false);
      await page.setViewportSize({ width: 390, height: 844 });
      await expectNoHorizontalOverflow(page, receipt);
      await page.screenshot({ path: resolve(output, 'native-walk-in-receipt-390.png') });
      await receipt.getByRole('button', { name: 'Hoàn tất', exact: true }).click();
    });
  },
  90000,
);

it.runIf(enabled)(
  'keeps the original group receipt once, takes money for a named room, and follows server checkout milestones',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      const payments = [],
        checkouts = [],
        choices = [];
      fixture.identity.permissionCodes.push('task.task.complete', 'task.task.read');
      let inspectionAssigned = false;
      fixture.handle = async ({ request, url, path, method, json }) => {
        if (path === '/api/task/accommodations/hotel/tasks/inspection') {
          await json({
            id: 'inspection',
            accommodationId: 'hotel',
            roomId: 'room-1',
            reservationId: 'stay-1',
            category: 'house-keeping',
            content: 'Inspect checkout room',
            origin: 'checkout_inspection',
            status: inspectionAssigned ? 'claimed' : 'broadcasted',
            ownerStaffId: inspectionAssigned ? 'reception' : null,
            createdByStaffId: null,
            canClaim: false,
            createdAt: fixture.now,
            updatedAt: fixture.now,
          });
          return true;
        }
        if (path === '/api/billing/accommodations/hotel/folios/group-folio/payments' && method === 'POST') {
          const body = request.postDataJSON();
          payments.push({
            body,
            reservationId: url.searchParams.get('reservationId'),
            key: request.headers()['idempotency-key'],
          });
          const payment = {
            ...fixture.originalReceipt,
            id: 'named-room-payment',
            method: body.method,
            amount: body.amount,
            reference: null,
            folioId: 'group-folio',
            reservationId: url.searchParams.get('reservationId'),
            cashEntryId: 'named-room-cash',
          };
          fixture.groupFolio.payments.push(payment);
          fixture.groupFolio.paid += body.amount;
          fixture.groupFolio.balance -= body.amount;
          await json({ payment, balance: fixture.groupFolio.balance, idempotent: false });
          return true;
        }
        // The desk's inspection choice starts the checkout itself, with no body; no task exists until it sends.
        if (/\/reservations\/stay-1\/checkout\/inspection-(requested|skipped)$/.test(path) && method === 'POST') {
          expect(request.postData()).toBeNull();
          choices.push(path.split('/').at(-1));
          const sent = path.endsWith('-requested');
          fixture.preview = {
            ...fixture.preview,
            state: sent ? 'INSPECTION_PENDING' : 'REVIEW_REQUIRED',
            inspectionRequired: sent,
            inspectionTaskId: sent ? 'inspection' : null,
            inspectionCompletedAt: null,
          };
          fixture.checkout = {
            initiatedAt: fixture.now,
            triggerSource: 'RECEPTION',
            chat: null,
            progress: {
              scope: 'ROOM',
              inspectionRequired: sent,
              inspectionCompletedAt: null,
              chargesRecordedAt: null,
              invoicePrintedAt: null,
              keyReturnedAt: null,
              finalizedAt: null,
            },
          };
          await json({
            reservationId: 'stay-1',
            state: fixture.preview.state,
            folioId: 'group-folio',
            balance: 0,
            inspectionTaskId: fixture.preview.inspectionTaskId,
          });
          return true;
        }
        if (path === '/api/booking/accommodations/hotel/reservations/stay-1/checkout' && method === 'POST') {
          const body = request.postDataJSON();
          checkouts.push(body);
          const state = body.keyReturned ? 'CHECKED_OUT' : body.reviewNote ? 'KEY_RETURN_REQUIRED' : 'REVIEW_REQUIRED';
          fixture.preview = {
            ...fixture.preview,
            state,
            inspectionTaskId: null,
            inspectionCompletedAt: fixture.now,
            ...(body.reviewNote ? { reviewNote: body.reviewNote, reviewedAt: fixture.now, reviewVersion: 1 } : {}),
          };
          fixture.checkout = {
            initiatedAt: fixture.now,
            triggerSource: 'RECEPTION',
            chat: null,
            progress: {
              scope: 'ROOM',
              inspectionRequired: true,
              inspectionCompletedAt: fixture.now,
              chargesRecordedAt: fixture.now,
              invoicePrintedAt: null,
              keyReturnedAt: body.keyReturned ? fixture.now : null,
              finalizedAt: state === 'CHECKED_OUT' ? fixture.now : null,
            },
          };
          if (state === 'CHECKED_OUT') {
            fixture.stays[0].status = 'CHECKED_OUT';
            fixture.stays[0].checkedOutAt = fixture.now;
            fixture.rooms[0].roomStatusId = 'dirty';
          }
          await json({
            reservationId: 'stay-1',
            state,
            folioId: 'group-folio',
            balance: 0,
            inspectionTaskId: 'inspection',
          });
          return true;
        }
        return false;
      };
      await page.goto(`${origin}/hotel/reservations`);
      const { detail, account } = await openAccount(page);
      const receipt = () => account.getByText(/GROUP-DEPOSIT-ONCE/).count();
      expect(await receipt()).toBe(1);
      await account.getByText('Trả chung - toàn phần', { exact: true }).waitFor();
      for (const room of ['101', '102', '103', '104'])
        await account.getByRole('button', { name: `Phòng ${room}`, exact: true }).waitFor();
      await account.getByRole('button', { name: 'Thu tiền', exact: true }).click();
      const money = page.getByRole('dialog', { name: 'Thu tiền', exact: true });
      await money.getByText('Chi phí cả đoàn', { exact: true }).waitFor();
      await money.getByRole('textbox', { name: 'Số tiền (VND)', exact: true }).fill('580000');
      await choose(page, money, 'Thu cho', 'Phòng 101');
      await choose(page, money, 'Phương thức', 'Thẻ');
      await money.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await money.waitFor({ state: 'detached' });
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({ body: { amount: 580000, method: 'CARD' }, reservationId: 'stay-1' });
      expect(payments[0].key).toBeTruthy();
      await account.getByText('1.740.000', { exact: false }).first().waitFor();
      expect(await receipt()).toBe(1);
      await expectMoneyShown(account);
      await page.screenshot({ path: resolve(output, 'group-account.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await expectNoHorizontalOverflow(page, account);
      await expectMoneyShown(account);
      await page.screenshot({ path: resolve(output, 'group-account-390.png') });
      await page.setViewportSize({ width: 1440, height: 900 });
      await account.getByRole('button', { name: 'Đóng', exact: true }).last().click();
      await account.waitFor({ state: 'detached' });
      await detail.getByRole('button', { name: 'Trả phòng', exact: true }).click();
      const checkout = page.getByRole('dialog', { name: 'Trả phòng · 101', exact: true });
      await checkout.getByText('Kiểm phòng (không bắt buộc)', { exact: true }).waitFor();
      await checkout.getByRole('button', { name: 'Gửi kiểm phòng', exact: true }).click();
      await checkout.getByText('Đang chờ nhận kiểm phòng', { exact: true }).waitFor();
      await checkout.getByText('Chờ nhân viên nhận việc', { exact: true }).waitFor();
      await checkout.getByText('Buồng phòng hoặc lễ tân trong ca sẽ nhận yêu cầu.', { exact: true }).waitFor();
      inspectionAssigned = true;
      await checkout.getByText('Đang kiểm tra phòng', { exact: true }).waitFor();
      await checkout.getByText('Đã có người nhận việc', { exact: true }).waitFor();
      // Sending is the only write so far; the inspection never locks the dialog, so skipping stays on offer.
      expect(choices).toEqual(['inspection-requested']);
      expect(checkouts).toEqual([]);
      expect(await checkout.getByRole('button', { name: 'Bỏ qua', exact: true }).isDisabled()).toBe(false);
      await checkout.screenshot({ path: resolve(output, 'checkout-waiting.png') });
      fixture.preview = {
        ...fixture.preview,
        state: 'REVIEW_REQUIRED',
        inspectionTaskId: null,
        inspectionCompletedAt: fixture.now,
      };
      await checkout.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await checkout.getByRole('radio', { name: 'Không có phí', exact: true }).click();
      await checkout.getByRole('textbox', { name: /Ghi chú \(tùy chọn\)/ }).fill('Không có phát sinh');
      await checkout.getByRole('button', { name: 'Xác nhận và tiếp tục', exact: true }).click();
      await checkout.getByText('Nhận lại chìa khóa để hoàn tất trả phòng.', { exact: true }).waitFor();
      expect(fixture.stays[0].status).toBe('IN_HOUSE');
      // D1: Finish is enabled before the key is back; a press explains it under the checkbox and ends nothing.
      await checkout.getByRole('button', { name: 'Hoàn tất', exact: true }).click();
      await checkout.getByText('Xác nhận đã nhận lại chìa khóa để hoàn tất.', { exact: true }).waitFor();
      expect(fixture.stays[0].status).toBe('IN_HOUSE');
      await checkout.getByRole('checkbox', { name: 'Đã nhận lại chìa khóa', exact: true }).check();
      await checkout.screenshot({ path: resolve(output, 'checkout-ready.png') });
      await checkout.getByRole('button', { name: 'Hoàn tất', exact: true }).click();
      const ended = page.getByRole('dialog', { name: 'Đã trả phòng · 101', exact: true });
      await ended
        .getByText('Lưu trú đã kết thúc. Quyền truy cập của khách đã được đóng và phòng được chuyển sang chờ dọn.', {
          exact: true,
        })
        .waitFor();
      expect(checkouts).toEqual([
        { keyReturned: false, extras: [], reviewNote: 'Không có phát sinh', expectedReviewVersion: 0 },
        { keyReturned: true },
      ]);
      expect(fixture.checkout.progress.invoicePrintedAt).toBeNull();
      expect(fixture.requests.filter((request) => request.path.startsWith('/api/einvoice/'))).toEqual([]);
      expect(fixture.groupFolio.balance).toBe(1740000);
      await page.setViewportSize({ width: 390, height: 844 });
      await expectNoHorizontalOverflow(page, ended);
      await page.screenshot({ path: resolve(output, 'group-room-checkout-390.png') });
      await ended.getByRole('button', { name: 'Đóng', exact: true }).last().click();
      await ended.waitFor({ state: 'detached' });
    });
  },
  120000,
);

it.runIf(enabled)(
  'collects what the group still owes when its last room leaves without randomUUID',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      await page.addInitScript(() => {
        Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
      });
      fixture.stays.slice(1, 4).forEach((stay, index) => {
        stay.status = 'CHECKED_OUT';
        stay.checkedOutAt = fixture.now;
        fixture.rooms[index + 1].roomStatusId = 'dirty';
      });
      fixture.preview = {
        ...fixture.preview,
        state: 'PAYMENT_REQUIRED',
        inspectionRequired: false,
        reviewNote: 'Không phát sinh',
        reviewedAt: fixture.now,
        reviewVersion: 1,
        balance: 2320000,
      };
      const payments = [],
        checkoutBodies = [];
      fixture.handle = async ({ request, url, path, method, json }) => {
        if (method === 'POST' && path === '/api/booking/accommodations/hotel/reservations/stay-1/checkout') {
          checkoutBodies.push(request.postDataJSON());
          await json({
            reservationId: 'stay-1',
            state: fixture.groupFolio.balance > 0 ? 'PAYMENT_REQUIRED' : 'KEY_RETURN_REQUIRED',
            folioId: 'group-folio',
            balance: fixture.groupFolio.balance,
            inspectionTaskId: null,
          });
          return true;
        }
        if (method === 'POST' && path === '/api/billing/accommodations/hotel/folios/group-folio/payments') {
          const body = request.postDataJSON();
          expect(request.headers()['idempotency-key']).toMatch(
            /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
          );
          payments.push({ body, reservationId: url.searchParams.get('reservationId') });
          const payment = {
            ...fixture.originalReceipt,
            id: 'group-remainder-payment',
            amount: body.amount,
            method: body.method,
            reference: 'GROUP-REMAINDER',
            cashEntryId: 'group-remainder-cash',
          };
          fixture.groupFolio.payments.push(payment);
          fixture.groupFolio.paid += body.amount;
          fixture.groupFolio.balance -= body.amount;
          fixture.preview = { ...fixture.preview, state: 'KEY_RETURN_REQUIRED', balance: 0 };
          await json({ payment, balance: fixture.groupFolio.balance, idempotent: false });
          return true;
        }
        return false;
      };
      await page.goto(`${origin}/hotel/reservations`);
      expect(await page.evaluate(() => typeof globalThis.crypto.randomUUID)).toBe('undefined');
      const detail = await openStay(page);
      await detail.getByRole('button', { name: 'Trả phòng', exact: true }).click();
      const checkout = page.getByRole('dialog', { name: 'Trả phòng · 101', exact: true });
      await checkout.getByText('Khách còn phải trả', { exact: true }).waitFor();
      expect(await checkout.getByRole('button', { name: 'Áp dụng & đối soát', exact: true }).count()).toBe(0);
      expect(folioReads(fixture).at(-1)?.path).toBe('/api/billing/accommodations/hotel/bookings/group-booking/folios');
      await checkout.screenshot({ path: resolve(output, 'checkout-group-payment.png') });
      await checkout.getByRole('button', { name: /^Thu / }).click();
      const money = page.getByRole('dialog', { name: 'Thu tiền', exact: true });
      await money.getByRole('textbox', { name: 'Số tiền (VND)', exact: true }).fill('2320000');
      await choose(page, money, 'Phương thức', 'Thẻ');
      await money.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await money.waitFor({ state: 'detached' });
      expect(payments).toEqual([{ body: { amount: 2320000, method: 'CARD' }, reservationId: null }]);
      await checkout.getByText('Nhận lại chìa khóa để hoàn tất trả phòng.', { exact: true }).waitFor();
      expect(checkoutBodies, 'Opening and payment refresh must not write checkout').toEqual([]);
      expect(fixture.groupFolio.balance).toBe(0);
      await checkout.getByRole('button', { name: 'Đóng', exact: true }).click();
      await detail.getByRole('tab', { name: 'Chi phí', exact: true }).click();
      const account = accountDialog(page);
      await account.getByText('Các khoản tiền', { exact: true }).first().waitFor();
      expect(await account.getByText(/GROUP-DEPOSIT-ONCE/).count()).toBe(1);
      expect(await account.getByText(/GROUP-REMAINDER/).count()).toBe(1);
      await page.setViewportSize({ width: 390, height: 844 });
      await expectNoHorizontalOverflow(page, account);
      await page.screenshot({ path: resolve(output, 'group-checkout-target-390.png') });
    });
  },
  90000,
);

it.runIf(enabled)(
  'persists manual navigation size and omits the entire pricing action column for read-only staff',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      fixture.identity.permissionCodes.push('pricing.rate.read');
      fixture.handle = async ({ path, json }) => {
        if (path === '/api/pricing/accommodations/hotel/room-type-rates') {
          await json({
            items: [
              {
                roomTypeId: 'type',
                roomTypeCode: 'DLX',
                roomTypeName: 'Deluxe hướng phố',
                roomTypeActive: true,
                rate: {
                  priceDay: 625000,
                  priceFirstHour: 125000,
                  priceExtraHour: 50000,
                  priceOvernight: 375000,
                  updatedAt: fixture.now,
                },
              },
            ],
          });
          return true;
        }
        if (path.endsWith('/seasons') || path.endsWith('/vouchers')) {
          await json({ items: [], page: 0, size: 20, hasNext: false });
          return true;
        }
        return false;
      };
      await page.goto(`${origin}/hotel/pricing`);
      const table = page.getByRole('table', { name: 'Giá phòng theo hạng phòng', exact: true });
      await table.getByText('Deluxe hướng phố', { exact: true }).waitFor();
      expect(await page.getByRole('heading', { name: 'Giá phòng theo hạng phòng', exact: true }).count()).toBe(0);
      expect(await table.getByRole('columnheader', { name: 'Thao tác', exact: true }).count()).toBe(0);
      const sidebar = page.getByRole('complementary', { name: 'Thanh điều hướng', exact: true });
      await page.getByRole('button', { name: 'Thu gọn thanh điều hướng', exact: true }).click();
      await expect.poll(() => sidebar.evaluate((node) => node.getBoundingClientRect().width)).toBe(76);
      const pricing = sidebar.getByRole('button', { name: 'Giá & khuyến mãi', exact: true });
      const tooltip = page.getByRole('tooltip').getByText('Giá & khuyến mãi', { exact: true });
      await pricing.hover();
      await tooltip.waitFor();
      await page.mouse.move(1000, 100);
      await tooltip.waitFor({ state: 'hidden' });
      await page.keyboard.press('Tab');
      await pricing.focus();
      await page.getByRole('tooltip').getByText('Giá & khuyến mãi', { exact: true }).waitFor();
      await page.keyboard.press('Escape');
      await tooltip.waitFor({ state: 'hidden' });
      expect(await pricing.evaluate((button) => button === globalThis.document.activeElement)).toBe(true);
      await page.reload();
      await table.getByText('Deluxe hướng phố', { exact: true }).waitFor();
      await expect.poll(() => sidebar.evaluate((node) => node.getBoundingClientRect().width)).toBe(76);
      await page.setViewportSize({ width: 1100, height: 800 });
      await page.getByRole('button', { name: 'Mở rộng thanh điều hướng', exact: true }).click();
      await expect.poll(() => sidebar.evaluate((node) => node.getBoundingClientRect().width)).toBe(220);
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect.poll(() => sidebar.evaluate((node) => node.getBoundingClientRect().width)).toBe(220);
      // The sidebar is resized by dragging its edge, or by keys; the choice survives a reload.
      const divider = page.getByRole('separator', { name: 'Điều chỉnh độ rộng thanh điều hướng', exact: true });
      const sidebarWidth = () => sidebar.evaluate((node) => node.getBoundingClientRect().width);
      const noPageScroll = () =>
        page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth);
      expect(await divider.evaluate((node) => globalThis.getComputedStyle(node).cursor)).toBe('col-resize');
      const edge = await divider.boundingBox();
      const grip = { x: edge.x + edge.width / 2, y: edge.y + 200 };
      await page.mouse.move(grip.x, grip.y);
      await page.mouse.down();
      await page.mouse.move(grip.x + 80, grip.y, { steps: 5 });
      await expect.poll(sidebarWidth).toBe(300);
      await page.mouse.up();
      expect(await divider.getAttribute('aria-valuenow')).toBe('300');
      expect(await noPageScroll()).toBe(true);
      await page.reload();
      await table.getByText('Deluxe hướng phố', { exact: true }).waitFor();
      await expect.poll(sidebarWidth).toBe(300);
      await divider.focus();
      await page.keyboard.press('ArrowLeft');
      await expect.poll(sidebarWidth).toBe(296);
      await page.keyboard.press('Shift+ArrowLeft');
      await expect.poll(sidebarWidth).toBe(280);
      await page.keyboard.press('ArrowRight');
      await expect.poll(sidebarWidth).toBe(284);
      await page.keyboard.press('End');
      await expect.poll(sidebarWidth).toBe(320);
      expect(await noPageScroll()).toBe(true);
      // Narrow enough that labels no longer fit, the sidebar shows icons only, like the collapse button does.
      await page.keyboard.press('Home');
      await expect.poll(sidebarWidth).toBe(76);
      await page.getByRole('button', { name: 'Mở rộng thanh điều hướng', exact: true }).waitFor();
      expect(await noPageScroll()).toBe(true);
      // The narrowest width that still lists the labels: they shorten with an ellipsis and never widen the sidebar.
      for (let step = 0; step < 6; step += 1) await page.keyboard.press('Shift+ArrowRight');
      await page.keyboard.press('ArrowLeft');
      await expect.poll(sidebarWidth).toBe(168);
      expect(await sidebar.getByRole('button', { name: 'Giá & khuyến mãi', exact: true }).innerText()).toContain('Giá');
      const navigation = sidebar.getByRole('navigation', { name: 'Điều hướng chính', exact: true });
      expect(await navigation.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      await page.evaluate(() => globalThis.localStorage.removeItem('di-console-navigation'));
      fixture.identity.permissionCodes.push('pricing.rate.update');
      await page.reload();
      await table.getByRole('columnheader', { name: 'Thao tác', exact: true }).waitFor();
      await table.getByRole('button', { name: 'Sửa giá', exact: true }).click();
      await page.getByRole('dialog').waitFor();
      await page.getByRole('dialog').getByRole('button', { name: 'Hủy', exact: true }).click();
      fixture.identity.permissionCodes.push('pricing.season.read', 'pricing.voucher.read');
      await page.reload();
      const ratesTab = page.getByRole('tab', { name: 'Giá phòng', exact: true });
      await ratesTab.focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
      const seasonsTab = page.getByRole('tab', { name: 'Giá mùa', exact: true });
      await expect.poll(() => seasonsTab.evaluate((node) => node === globalThis.document.activeElement)).toBe(true);
      expect(await seasonsTab.getAttribute('aria-selected')).toBe('true');
      for (const label of ['Giá mùa', 'Voucher']) {
        await page.getByRole('tab', { name: label, exact: true }).click();
        expect(await page.getByRole('heading', { name: label, exact: true }).count()).toBe(0);
        expect(
          await page
            .getByRole('button', { name: label === 'Giá mùa' ? 'Thêm giá mùa' : 'Thêm voucher', exact: true })
            .count(),
        ).toBe(0);
      }
      fixture.identity.permissionCodes.push('pricing.season.create', 'pricing.voucher.create');
      await page.reload();
      for (const [tab, action] of [
        ['Giá mùa', 'Thêm giá mùa'],
        ['Voucher', 'Thêm voucher'],
      ]) {
        await page.getByRole('tab', { name: tab, exact: true }).click();
        const create = page.getByRole('button', { name: action, exact: true });
        const tabsBox = await page.getByRole('tablist').boundingBox();
        const actionBox = await create.boundingBox();
        expect(Math.abs(tabsBox.y + tabsBox.height / 2 - actionBox.y - actionBox.height / 2)).toBeLessThanOrEqual(1);
        await create.click();
        const editor = page.getByRole('dialog', { name: action, exact: true });
        await editor.waitFor();
        await editor.getByRole('button', { name: 'Hủy', exact: true }).click();
        await editor.waitFor({ state: 'detached' });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await expectNoHorizontalOverflow(page);
    });
  },
  90000,
);

it.runIf(enabled)(
  'shows one room account at a time when a group pays apart, and names a departed room after a reload',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      for (const stay of fixture.stays.slice(0, 2)) {
        stay.status = 'CHECKED_OUT';
        stay.checkedOutAt = fixture.now;
      }
      fixture.groupAccount.mode = 'SEPARATE';
      fixture.groupAccount.folios = fixture.stays.slice(0, 4).map((stay) => ({
        folio: { ...fixture.groupFolio, id: `folio-${stay.id}`, payments: [] },
        rooms: [{ reservationId: stay.id, kinds: ['STAY', 'SERVICE'] }],
      }));
      await page.goto(`${origin}/hotel/reservations/stay-1?accommodationId=hotel&tab=account`);
      const account = accountDialog(page);
      await account.getByText('Trả riêng', { exact: true }).waitFor();
      const heading = account.getByRole('button', { name: 'Chi phí phòng 101', exact: true });
      await heading.waitFor();
      expect(await account.getByText('Phòng stay-2', { exact: true }).count()).toBe(0);
      expect(
        fixture.requests.filter((request) => request.path.endsWith('/reservations/stay-2/management')),
      ).toHaveLength(1);
      await expectMoneyShown(account);
      await page.screenshot({ path: resolve(output, 'separate-account.png') });
      await page.reload();
      await heading.click();
      await page.getByRole('menuitemradio', { name: 'Phòng 102', exact: true }).click();
      await account.getByRole('button', { name: 'Chi phí phòng 102', exact: true }).waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      await expectNoHorizontalOverflow(page, account);
      await expectMoneyShown(account);
      await page.screenshot({ path: resolve(output, 'separate-account-390.png') });
    });
  },
  90000,
);

it.runIf(enabled)(
  'puts the stay of the group beside the services of a room, and shows money moved off the group deposit',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      const [first, second] = fixture.stays;
      const line = (id, description, amount, reservationId, type = 'ROOM') => ({
        ...fixture.groupFolio.charges[0],
        id,
        type,
        description,
        quantity: 1,
        unitAmount: amount,
        amount,
        vatPercent: 0,
        vatAmount: 0,
        originReservationId: reservationId,
      });
      const moved = {
        id: 'moved',
        paymentId: fixture.originalReceipt.id,
        method: fixture.originalReceipt.method,
        fromFolioId: 'group-folio',
        toFolioId: 'service-stay-2',
        amount: 20000,
        createdAt: fixture.later,
      };
      const service = (stay, charges, transfers, paid) => {
        const total = charges.reduce((sum, charge) => sum + charge.amount, 0);
        return {
          folio: {
            ...fixture.groupFolio,
            id: `service-${stay.id}`,
            subtotal: total,
            vat: 0,
            total,
            paid,
            balance: total - paid,
            charges,
            payments: [],
            transfers,
          },
          rooms: [{ reservationId: stay.id, kinds: ['SERVICE'] }],
        };
      };
      fixture.originalReceipt.amount = 1400000;
      Object.assign(fixture.groupFolio, {
        subtotal: 5600000,
        vat: 0,
        total: 5600000,
        paid: 1380000,
        balance: 4220000,
        charges: [
          line('room-1', 'Tiền phòng 101', 2400000, first.id),
          line('room-2', 'Tiền phòng 102', 3200000, second.id),
        ],
        transfers: [moved],
      });
      fixture.groupAccount.mode = 'SHARED_STAY';
      fixture.groupAccount.folios = [
        {
          folio: fixture.groupFolio,
          rooms: [first, second].map((stay) => ({ reservationId: stay.id, kinds: ['STAY'] })),
        },
        service(first, [line('water', 'Nước suối', 20000, first.id, 'SERVICE')], [], 0),
        service(second, [line('coffee', 'Cà phê', 20000, second.id, 'SERVICE')], [moved], 20000),
      ];
      const adjustments = [];
      fixture.handle = async ({ request, path, method, json }) => {
        if (method === 'POST' && path.endsWith('/folios/service-stay-1/adjustments')) {
          adjustments.push(request.postDataJSON());
          await json({ code: 'BILLING_ADJUSTMENT_NOT_ALLOWED', params: { status: 'IN_HOUSE', maxReduction: 0 } }, 409);
          return true;
        }
        return false;
      };
      const { account } = await openAccountAt(page, origin);
      await account.getByText('Trả chung - lưu trú', { exact: true }).waitFor();
      await account.getByText('Tiền lưu trú của đoàn', { exact: true }).waitFor();
      expect(await account.getByRole('button', { name: 'Thu tiền', exact: true }).count()).toBe(2);
      expect(await account.getByText('Chuyển sang Dịch vụ phòng 102', { exact: true }).count()).toBe(1);
      await page.screenshot({ path: resolve(output, 'shared-stay-account.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await expectNoHorizontalOverflow(page, account);
      await expectMoneyShown(account);
      await page.screenshot({ path: resolve(output, 'shared-stay-account-390.png') });
      await page.setViewportSize({ width: 1440, height: 900 });

      await account.getByRole('button', { name: 'Giảm trừ', exact: true }).nth(1).click();
      const reduction = page.getByRole('dialog', { name: 'Giảm trừ', exact: true });
      await reduction.getByRole('textbox', { name: 'Số tiền (VND)', exact: true }).fill('5000');
      await reduction.getByRole('textbox', { name: /Nội dung/ }).fill('Giảm cho khách');
      await reduction.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await reduction.getByText('Không còn tiền phòng để giảm trong chi phí này.', { exact: true }).waitFor();
      expect(adjustments).toMatchObject([{ amount: -5000, reason: 'Giảm cho khách' }]);
      await reduction.getByRole('button', { name: 'Hủy', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Bỏ thông tin chưa lưu và đóng?', exact: true })
        .getByRole('button', { name: 'Bỏ bản nháp', exact: true })
        .click();
      await reduction.waitFor({ state: 'detached' });

      await account.getByRole('button', { name: 'Dịch vụ phòng 101', exact: true }).click();
      await page.getByRole('menuitemradio', { name: 'Phòng 102', exact: true }).click();
      await account.getByRole('button', { name: 'Dịch vụ phòng 102', exact: true }).waitFor();
      await account.getByText('Chuyển từ cọc đoàn', { exact: true }).waitFor();
      await page.screenshot({ path: resolve(output, 'shared-stay-moved-money.png') });
    });
  },
  90000,
);

it.runIf(enabled)(
  'keeps management handoffs scoped to the session hotel and gates direct account tabs',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      const target = `${origin}/hotel/reservations/stay-1?accommodationId=hotel&tab=account`;
      await page.goto(`${origin}/hotel/reservations/stay-1?accommodationId=foreign&tab=account`);
      await page.getByText('Bạn không có quyền thực hiện thao tác này.', { exact: true }).waitFor();
      expect(fixture.requests.filter((request) => request.path.includes('/reservations/'))).toEqual([]);
      await page.goto(target);
      const detail = page.getByRole('region', { name: 'Chi tiết lưu trú', exact: true });
      await accountDialog(page).getByText('Các khoản tiền', { exact: true }).first().waitFor();
      expect(folioReads(fixture).at(-1)?.path).toBe('/api/billing/accommodations/hotel/bookings/group-booking/folios');
      fixture.identity.permissionCodes = fixture.identity.permissionCodes.filter(
        (code) => code !== 'billing.folio.read',
      );
      const requestCount = fixture.requests.length;
      await page.reload();
      await detail.getByRole('heading', { name: 'Phòng 101', exact: true }).waitFor();
      expect(await detail.getByRole('tab', { name: 'Chi phí', exact: true }).count()).toBe(0);
      expect(fixture.requests.slice(requestCount).filter((request) => /\/folios?$/.test(request.path))).toEqual([]);

      fixture.identity.permissionCodes = fixture.identity.permissionCodes.filter(
        (code) => code !== 'reservation.reservation.read',
      );
      const deniedReadStart = fixture.requests.length;
      await page.goto(target);
      // Effective navigation removes the revoked section, including direct record URLs.
      await page.waitForURL((url) => url.pathname === '/owner/rooms');
      expect(await page.getByRole('region', { name: 'Chi tiết lưu trú', exact: true }).count()).toBe(0);
      expect(
        fixture.requests.slice(deniedReadStart).filter((request) => request.path.includes('/reservations/')),
      ).toEqual([]);
      fixture.identity.type = 'OWNER';
      // Owner access is also explicit: restore stay-read for the authorized handoff below.
      fixture.identity.permissionCodes.push('reservation.reservation.read');
      fixture.handle = async ({ path, json }) => {
        if (path === '/api/property/accommodations') {
          await json({
            items: [{ ...fixture.hotel, id: 'other-hotel', name: 'Other hotel' }, fixture.hotel],
            page: 0,
            size: 100,
            hasNext: false,
          });
          return true;
        }
        return false;
      };
      await page.goto(target);
      await detail.getByRole('heading', { name: 'Phòng 101', exact: true }).waitFor();
      expect(fixture.requests.filter((request) => request.path.includes('/accommodations/other-hotel/'))).toEqual([]);
      await detail.getByRole('button', { name: 'Đóng chi tiết lưu trú', exact: true }).click();
      await expect.poll(() => new URL(page.url()).pathname).toBe('/hotel/reservations');
      await page.getByRole('region', { name: 'Sơ đồ phòng', exact: true }).waitFor();
      expect(fixture.requests.filter((request) => request.path.includes('/accommodations/other-hotel/'))).toEqual([]);

      // Authentication renders at the requested URL; restoring an authorized session resumes that same record.
      const context = await page.context().browser().newContext({ locale: 'vi-VN' });
      try {
        const entry = await context.newPage();
        await fixture.install(entry);
        await entry.goto(target);
        await entry.getByRole('form', { name: 'Đăng nhập Console', exact: true }).waitFor();
        expect(entry.url()).toBe(target);
        await rememberConsoleSession(entry, origin, fixture.session);
        await entry.reload();
        await entry
          .getByRole('region', { name: 'Chi tiết lưu trú', exact: true })
          .getByRole('heading', { name: 'Phòng 101', exact: true })
          .waitFor();
        expect(entry.url()).toBe(target);
      } finally {
        await context.close();
      }
    });
  },
  90000,
);

it.runIf(enabled)(
  'keeps early-departure consent in a compact modal and applies it before final confirmation',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      fixture.preview = {
        ...fixture.preview,
        state: 'REVIEW_REQUIRED',
        inspectionRequired: false,
        policyCode: 'BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED',
        policyParams: { roomTotal: 1000000, adjustedRoomTotal: 625000 },
      };
      const commands = [];
      fixture.handle = async ({ request, path, method, json }) => {
        if (path !== '/api/booking/accommodations/hotel/reservations/stay-1/checkout' || method !== 'POST')
          return false;
        const body = request.postDataJSON();
        commands.push(body);
        if (!body.confirmEarlyDeparture) {
          await json(
            {
              code: 'BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED',
              params: {
                departureDate: '2026-10-24',
                nights: 1,
                roomTotal: 1000000,
                adjustedRoomTotal: 625000,
              },
            },
            409,
          );
        } else {
          fixture.preview = {
            ...fixture.preview,
            state: 'KEY_RETURN_REQUIRED',
            policyCode: null,
            reviewedAt: fixture.now,
            reviewVersion: 1,
            reviewNote: body.reviewNote,
          };
          await json({
            reservationId: 'stay-1',
            state: 'KEY_RETURN_REQUIRED',
            folioId: 'group-folio',
            balance: 0,
            inspectionTaskId: null,
          });
        }
        return true;
      };
      await page.goto(`${origin}/hotel/reservations`);
      const detail = await openStay(page);
      await detail.getByRole('button', { name: 'Trả phòng', exact: true }).click();
      const checkout = page.getByRole('dialog', { name: 'Trả phòng · 101', exact: true });
      await checkout.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await checkout.getByRole('radio', { name: 'Không có phí', exact: true }).click();
      await checkout.getByRole('textbox', { name: /Ghi chú \(tùy chọn\)/ }).fill('Không có phát sinh');
      const apply = checkout.getByRole('button', { name: 'Xác nhận chi phí trả phòng', exact: true });
      await checkout.getByText('Điều chỉnh trả sớm', { exact: true }).waitFor();
      await checkout.getByText('Giá dự kiến · chưa áp dụng', { exact: true }).waitFor();
      await checkout.getByText('Tiền phòng hiện tại (trước VAT)', { exact: true }).waitFor();
      expect(await apply.isEnabled()).toBe(true);
      expect(commands).toEqual([]);
      expect(await checkout.getByRole('button', { name: 'Quay lại', exact: true }).count()).toBe(1);
      await checkout.screenshot({ path: resolve(output, 'checkout-early-adjustment.png') });
      await page.setViewportSize({ width: 390, height: 500 });
      await expectNoHorizontalOverflow(page, checkout);
      const actionBox = await apply.boundingBox();
      expect(actionBox.y + actionBox.height).toBeLessThanOrEqual(500);
      expect(await apply.isVisible()).toBe(true);
      await apply.click();
      await checkout.getByText('Nhận lại chìa khóa để hoàn tất trả phòng.', { exact: true }).waitFor();
      expect(commands).toEqual([
        {
          keyReturned: false,
          confirmEarlyDeparture: true,
          extras: [],
          reviewNote: 'Không có phát sinh',
          expectedReviewVersion: 0,
        },
      ]);
      expect(fixture.stays[0].status).toBe('IN_HOUSE');
    });
  },
  90000,
);

it.runIf(enabled)(
  'reviews housekeeping damage inline, persists the decision on reopen and pays before returning keys',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      fixture.identity.permissionCodes.push('task.task.read');
      fixture.stays.slice(1, 4).forEach((stay) => {
        stay.status = 'CHECKED_OUT';
        stay.checkedOutAt = fixture.now;
      });
      fixture.stays[0].price = { baseAmount: 500000, roomTotal: 500000, nights: [] };
      fixture.groupFolio.charges = [
        { ...fixture.groupFolio.charges[0], unitAmount: 500000, amount: 500000, vatAmount: 40000 },
      ];
      fixture.groupFolio.subtotal = 500000;
      fixture.groupFolio.vat = 40000;
      fixture.groupFolio.total = 540000;
      fixture.groupAccount.folios[0].rooms = [{ reservationId: 'stay-1', kinds: ['STAY', 'SERVICE'] }];
      fixture.groupFolio.paid = fixture.groupFolio.total;
      fixture.groupFolio.balance = 0;
      fixture.originalReceipt.amount = fixture.groupFolio.total;
      fixture.preview = {
        ...fixture.preview,
        state: 'REVIEW_REQUIRED',
        inspectionTaskId: 'damage-inspection',
        inspectionCompletedAt: fixture.now,
      };
      const writes = [];
      fixture.handle = async ({ route, request, path, method, json }) => {
        if (path.endsWith('/tasks/damage-inspection/activities')) {
          await json({
            items: [
              {
                id: 'completed',
                action: 'complete',
                actorStaffId: 'housekeeper',
                actorReservationId: null,
                details: { note: 'Kiểm phòng: 1 ly thủy tinh bị nứt. Đề nghị lễ tân xác nhận phí.' },
                occurredAt: fixture.now,
              },
            ],
            page: 0,
            size: 100,
            hasNext: false,
          });
          return true;
        }
        if (path.endsWith('/tasks/damage-inspection/attachments')) {
          await json([
            {
              id: 'damage-photo',
              purpose: 'evidence',
              filename: 'cracked-glass.png',
              mediaType: 'image/png',
              sizeBytes: 68,
              uploadedAt: fixture.now,
            },
          ]);
          return true;
        }
        if (path.endsWith('/tasks/damage-inspection/attachments/damage-photo/content')) {
          await route.fulfill({
            contentType: 'image/png',
            body: Buffer.from(
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
              'base64',
            ),
          });
          return true;
        }
        if (method === 'POST' && path.endsWith('/stay-1/checkout')) {
          const body = request.postDataJSON();
          writes.push(body);
          if (body.reviewNote) {
            expect(body.expectedReviewVersion).toBe(0);
            expect(body.extras).toEqual([
              { description: 'Ly thủy tinh bị nứt', quantity: 1, unitAmount: 50000, vat: 'NONE' },
            ]);
            const charge = {
              ...fixture.groupFolio.charges[0],
              id: 'damage-fee',
              type: 'EXTRA',
              description: 'Ly thủy tinh bị nứt',
              quantity: 1,
              unitAmount: 50000,
              amount: 50000,
              vatPercent: null,
              vatAmount: 0,
              refType: 'ROOM_CHECKOUT_EXTRA',
              refId: 'stay-1:0',
              originReservationId: 'room-1',
            };
            fixture.groupFolio.charges.push(charge);
            fixture.groupFolio.subtotal += 50000;
            fixture.groupFolio.total += 50000;
            fixture.groupFolio.balance = 50000;
            fixture.preview = {
              ...fixture.preview,
              state: 'PAYMENT_REQUIRED',
              balance: 50000,
              reviewNote: body.reviewNote,
              reviewVersion: 1,
              reviewedAt: fixture.now,
            };
          } else if (body.keyReturned) {
            fixture.preview.state = 'CHECKED_OUT';
            fixture.stays[0].status = 'CHECKED_OUT';
          }
          await json(fixture.preview);
          return true;
        }
        if (method === 'POST' && path.endsWith('/folios/group-folio/payments')) {
          const body = request.postDataJSON();
          expect(body.amount).toBe(50000);
          const payment = {
            ...fixture.originalReceipt,
            id: 'damage-receipt',
            amount: body.amount,
            method: body.method,
            reference: null,
          };
          fixture.groupFolio.payments.push(payment);
          fixture.groupFolio.paid += body.amount;
          fixture.groupFolio.balance = 0;
          fixture.preview = { ...fixture.preview, state: 'KEY_RETURN_REQUIRED', balance: 0 };
          await json({ payment, balance: 0, idempotent: false });
          return true;
        }
        return false;
      };
      await page.goto(`${origin}/hotel/reservations`);
      let detail = await openStay(page);
      await detail.getByRole('button', { name: 'Trả phòng', exact: true }).click();
      let checkout = page.getByRole('dialog', { name: 'Trả phòng · 101', exact: true });
      await checkout
        .getByText('Kiểm phòng: 1 ly thủy tinh bị nứt. Đề nghị lễ tân xác nhận phí.', { exact: true })
        .waitFor();
      await checkout.getByRole('button', { name: 'Xem tệp: cracked-glass.png', exact: true }).click();
      const media = page.getByRole('dialog', { name: 'cracked-glass.png', exact: true });
      await media.waitFor();
      await expect
        .poll(() => media.getByRole('img').evaluate((image) => image.complete && image.naturalWidth > 0))
        .toBe(true);
      await page.keyboard.press('Escape');
      await media.waitFor({ state: 'detached' });
      await expect.poll(() => checkout.isVisible()).toBe(true);
      expect(writes).toEqual([]);
      await checkout.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await checkout.getByRole('radio', { name: 'Có phí phát sinh', exact: true }).click();
      await checkout.getByRole('textbox', { name: /Tên khoản phí/ }).fill('Ly thủy tinh bị nứt');
      await checkout.getByRole('textbox', { name: /Đơn giá \(đ\) · chưa VAT/ }).fill('50000');
      const quantity = checkout.getByRole('textbox', { name: /Số lượng/ });
      await quantity.fill('0');
      await quantity.blur();
      const saveFees = checkout.getByRole('button', { name: 'Lưu phí và tiếp tục', exact: true });
      await checkout.getByText('Số lượng phải là số nguyên từ 1 đến 10.000.', { exact: true }).waitFor();
      expect(await quantity.getAttribute('aria-invalid')).toBe('true');
      // D1: Save stays enabled; a press with the invalid quantity keeps the problem in place and writes nothing.
      expect(await saveFees.isEnabled()).toBe(true);
      await saveFees.click();
      expect(writes).toEqual([]);
      await quantity.fill('1');
      await quantity.blur();
      await expect
        .poll(() => checkout.getByText('Số lượng phải là số nguyên từ 1 đến 10.000.', { exact: true }).count())
        .toBe(0);
      await expect.poll(() => saveFees.isEnabled()).toBe(true);
      await checkout.getByRole('button', { name: /^VAT:/ }).click();
      await choose(page, checkout, 'Thuế VAT', 'Không VAT');
      await checkout.getByRole('textbox', { name: /Ghi chú \(tùy chọn\)/ }).fill('Đã thống nhất phí ly hỏng với khách');
      await checkout.screenshot({ path: resolve(output, 'v4-inspection-fee-review.png') });
      await checkout.getByRole('button', { name: 'Lưu phí và tiếp tục', exact: true }).click();
      await checkout.getByText('Tổng hợp chi phí', { exact: true }).waitFor();
      await checkout.getByLabel('Đóng', { exact: true }).click();
      await detail.getByRole('button', { name: 'Trả phòng', exact: true }).click();
      checkout = page.getByRole('dialog', { name: 'Trả phòng · 101', exact: true });
      await checkout.getByRole('button', { name: 'Quay lại', exact: true }).click();
      expect(await checkout.getByRole('textbox', { name: /Ghi chú \(tùy chọn\)/ }).inputValue()).toBe(
        'Đã thống nhất phí ly hỏng với khách',
      );
      await checkout.getByLabel('Đóng', { exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Bỏ thông tin chưa lưu và đóng?', exact: true })
        .getByRole('button', { name: 'Bỏ bản nháp', exact: true })
        .click();
      await detail.getByRole('button', { name: 'Trả phòng', exact: true }).click();
      await checkout.getByText('Tổng hợp chi phí', { exact: true }).waitFor();
      expect(writes).toHaveLength(1);
      await checkout.screenshot({ path: resolve(output, 'v4-fee-awaiting-payment.png') });
      await checkout.getByRole('button', { name: /^Thu / }).click();
      const money = page.getByRole('dialog', { name: 'Thu tiền', exact: true });
      const paymentAmount = money.getByRole('textbox', { name: /Số tiền \(VND\)/ });
      await paymentAmount.fill('0');
      await paymentAmount.blur();
      // D1/D2: Confirm stays enabled; its press shows the amount problem under the field.
      expect(await money.getByRole('button', { name: 'Xác nhận', exact: true }).isEnabled()).toBe(true);
      await money.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await money.getByText('Nhập số tiền nguyên lớn hơn 0 (VND).', { exact: true }).waitFor();
      expect(await paymentAmount.getAttribute('aria-invalid')).toBe('true');
      await paymentAmount.fill('50000');
      await paymentAmount.blur();
      await expect.poll(() => money.getByText('Nhập số tiền nguyên lớn hơn 0 (VND).', { exact: true }).count()).toBe(0);
      await expect.poll(() => money.getByRole('button', { name: 'Xác nhận', exact: true }).isEnabled()).toBe(true);
      await choose(page, money, 'Phương thức', 'Thẻ');
      await money.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await money.waitFor({ state: 'detached' });
      await checkout.getByRole('button', { name: 'Hoàn tất', exact: true }).waitFor();
      expect(writes, 'Receipt refresh must not repeat the fee write').toHaveLength(1);
      expect(await checkout.getByRole('button', { name: 'Hoàn tất', exact: true }).isEnabled()).toBe(true);
      await checkout.getByRole('checkbox', { name: 'Đã nhận lại chìa khóa', exact: true }).check();
      await checkout.screenshot({ path: resolve(output, 'v4-reviewed-reopened.png') });
      await checkout.getByRole('button', { name: 'Hoàn tất', exact: true }).click();
      await page.getByRole('dialog', { name: 'Đã trả phòng · 101', exact: true }).waitFor();
      expect(writes.at(-1)).toEqual({ keyReturned: true });
    });
  },
  90000,
);

it.skipIf(!enabled)(
  'hides cached service orders after read access is revoked',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      fixture.identity.permissionCodes.push('inventory.service_order.read');
      let denied = false;
      let deniedReads = 0;
      const order = {
        id: 'private-order',
        code: 'PRIVATE-SERVICE',
        type: 'OTHER',
        bookingId: 'group-booking',
        reservationId: 'stay-1',
        customerName: null,
        status: 'SERVED',
        total: 876543,
        guestTotal: 876543,
        paymentMethod: null,
        cashEntryId: null,
        note: null,
        items: [{ id: 'oi', itemId: 'i', itemName: 'Private service', qty: 1, unitPrice: 876543, lineTotal: 876543 }],
        version: 1,
        createdBy: { type: 'OWNER', id: 'owner' },
        servedAt: fixture.now,
        cancelledAt: null,
        cancelReason: null,
        createdAt: fixture.now,
        updatedAt: fixture.now,
      };
      fixture.handle = async ({ path, json }) => {
        if (!path.endsWith('/service-orders')) return false;
        if (denied) {
          deniedReads++;
          await json({ code: 'INVENTORY_FORBIDDEN', message: 'Forbidden' }, 403);
        } else await json({ items: [order], page: 0, size: 100, hasNext: false });
        return true;
      };
      await page.goto(`${origin}/hotel/reservations`);
      const detail = await openStay(page);
      await detail.getByRole('tab', { name: 'Dịch vụ', exact: true }).click();
      await detail.getByText('PRIVATE-SERVICE', { exact: true }).waitFor();
      denied = true;
      await expect.poll(() => deniedReads, { timeout: 25000 }).toBeGreaterThan(0);
      await detail.getByText('Chưa tải được đơn dịch vụ.', { exact: true }).waitFor();
      expect(await detail.getByText('PRIVATE-SERVICE', { exact: true }).count()).toBe(0);
      expect(await detail.getByText('Private service', { exact: true }).count()).toBe(0);
      await page.screenshot({ path: resolve(output, 'service-access-revoked.png') });
      denied = false;
      await detail.getByRole('button', { name: 'Thử lại', exact: true }).click();
      await detail.getByText('PRIVATE-SERVICE', { exact: true }).waitFor();
    });
  },
  60000,
);

it.runIf(enabled)(
  'resumes a guest booking checkout from its stay without requesting a conflicting room preview',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      fixture.bookingCheckout.checkout = {
        id: 'guest-booking-departure',
        triggerSource: 'GUEST',
        initiatedAt: fixture.now,
        inspectionRequired: true,
        inspectionTaskIds: [],
        inspectionCompletedAt: fixture.now,
      };
      // The guest's request opened the stay's checkout case, which the desk's dialog takes up as it is.
      fixture.processSteps.open('Process_Checkout', { type: 'BOOKING_ROOM', id: 'stay-1' });
      fixture.handle = async ({ path, method, json }) => {
        if (method === 'GET' && path === '/api/booking/accommodations/hotel/bookings/group-booking') {
          await json(groupBookingDetail(fixture));
          return true;
        }
        if (method === 'GET' && path === '/api/billing/accommodations/hotel/bookings/group-booking/folio') {
          await json(fixture.groupFolio);
          return true;
        }
        return false;
      };
      await page.goto(`${origin}/hotel/reservations`);
      const detail = await openStay(page);
      await detail.getByRole('button', { name: 'Trả phòng', exact: true }).click();
      const checkout = page.getByRole('dialog', { name: 'Trả phòng', exact: true });
      await checkout.getByText('BK26-TEST · Khách đặt phòng', { exact: true }).waitFor();
      await checkout.getByRole('button', { name: 'Tiếp tục', exact: true }).waitFor();
      expect(fixture.requests.filter(({ path }) => path.endsWith('/reservations/stay-1/checkout/preview'))).toEqual([]);
      expect(
        fixture.requests.filter(
          ({ method, path }) =>
            method === 'POST' && !path.startsWith('/api/authentication/') && !isProcessStepRequest(path),
        ),
      ).toEqual([]);
      // The dialog takes the guest's case as it is: it asks for the stay's case, opens no second one and, the case
      // already having its opener, reports nothing before the desk reaches a step of its own.
      await expect
        .poll(() =>
          fixture.requests.filter(({ path }) => path.endsWith('/process-cases')).map(({ body }) => body.subject),
        )
        .toEqual([{ type: 'BOOKING_ROOM', id: 'stay-1' }]);
      expect(fixture.processSteps.cases).toHaveLength(1);
      expect(fixture.processSteps.steps).toEqual([]);
      await checkout.screenshot({ path: resolve(output, 'booking-origin-resume.png') });
    });
  },
  90000,
);

it.runIf(enabled)(
  'shows the update notice in the existing header and preserves the open stay',
  async () => {
    await withConsoleFixture(async ({ page, origin }) => {
      await page.route('**/client-release', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ build: 'fixture-next-build' }),
        }),
      );
      await page.goto(`${origin}/hotel/reservations`);
      const stay = await openStay(page, '101');
      const before = await stay.boundingBox();
      await page.getByRole('button', { name: 'Có bản mới', exact: true }).click();
      const prompt = page.getByRole('dialog', { name: 'Có bản cập nhật mới' });
      await prompt.waitFor();
      expect(await stay.boundingBox()).toEqual(before);
      await expect
        .poll(() => prompt.evaluate((node) => node.ownerDocument.defaultView.getComputedStyle(node).opacity))
        .toBe('1');
      await page.screenshot({ path: resolve(output, 'console-update-prompt.png') });
      await prompt.getByRole('button', { name: 'Để sau', exact: true }).click();
      await prompt.waitFor({ state: 'hidden' });
      expect(await stay.isVisible()).toBe(true);
    });
  },
  60_000,
);

it.runIf(enabled)(
  'picks or creates who pays inside the transfer popup, from the keyboard too',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      const known = [
        {
          name: 'Công ty TNHH Du lịch ABC',
          contactName: 'Chị Lan',
          contactPhone: '0905123456',
          contactEmail: 'ketoan@abc.vn',
          remaining: 2000000,
        },
        { name: 'ABC Travel', contactName: null, contactPhone: null, contactEmail: null, remaining: 0 },
      ];
      // The refused transfer and the unavailable party search are server failures.
      fixture.expectedReports = ['api_5xx'];
      const searches = [];
      const transfers = [];
      let searchFails = true;
      let refusal = { status: 503, body: { code: 'SERVICE_UNAVAILABLE' } };
      fixture.handle = async ({ request, url, path, method, json }) => {
        if (method === 'GET' && path.endsWith('/receivable-parties')) {
          const q = url.searchParams.get('q');
          searches.push(q);
          if (q === 'hỏng' && searchFails) await json({ code: 'SERVICE_UNAVAILABLE' }, 503);
          else if (q === 'ẩn') await json({ parties: known.map((party) => ({ ...party, remaining: null })) });
          else await json({ parties: q === 'abc' || q === 'hỏng' ? known : [] });
          return true;
        }
        if (method === 'POST' && path.endsWith('/receivable-transfers')) {
          transfers.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() });
          if (refusal) {
            await json(refusal.body, refusal.status);
            return true;
          }
          await json({
            payment: { ...fixture.originalReceipt, id: 'transfer', method: 'DIRECT_BILL' },
            balance: 0,
            idempotent: false,
          });
          return true;
        }
        return false;
      };
      await page.goto(`${origin}/hotel/reservations`);
      const { account } = await openAccount(page);
      await account.getByRole('button', { name: 'Chuyển cho bên khác trả', exact: true }).first().click();
      const popup = page.getByRole('dialog', { name: 'Chuyển cho bên khác trả', exact: true });
      const search = popup.getByRole('combobox', { name: 'Bên trả', exact: true });
      const list = page.getByRole('listbox', { name: 'Bên trả', exact: true });
      const confirm = popup.getByRole('button', { name: 'Xác nhận', exact: true });
      const createLink = popup.getByRole('button', { name: 'Tạo bên mới', exact: true });
      const searchAgain = popup.getByRole('button', { name: 'Tìm bên khác', exact: true });
      const nameField = popup.getByRole('textbox', { name: 'Bên trả', exact: true });

      // Opened: the search, and the way to a new party on the label's line.
      await search.waitFor();
      expect(await search.getAttribute('placeholder')).toBe('Tìm bên trả theo tên');
      await createLink.waitFor();
      await settled(popup);
      await page.screenshot({ path: resolve(output, 'party-open.png') });
      expect(searches).toEqual([]);

      // Typing searches once it pauses; the link gives way to the list's own last row.
      await search.pressSequentially('abc', { delay: 40 });
      const rows = list.getByRole('option');
      await rows.nth(2).waitFor();
      expect(searches).toEqual(['abc']);
      expect(await rows.allInnerTexts()).toEqual([
        expect.stringMatching(/Công ty TNHH Du lịch ABC\s+Chị Lan · 0905 123 456\s+Đang nợ 2\.000\.000/),
        expect.stringMatching(/ABC Travel\s+Chưa có liên hệ\s+Đang nợ 0/),
        'Tạo bên mới “abc”',
      ]);
      expect(await createLink.count()).toBe(0);
      await settled(list.locator('..'));
      const field = await search.locator('..').boundingBox();
      const menu = await list.locator('..').boundingBox();
      expect(Math.round(menu.width)).toBe(Math.round(field.width));
      expect(menu.y).toBeGreaterThanOrEqual(field.y + field.height);
      await page.screenshot({ path: resolve(output, 'party-search.png') });

      // Keyboard: nothing is active until the arrows reach it, Escape closes the list and not the popup.
      await page.keyboard.press('Enter');
      expect(await search.isVisible()).toBe(true);
      expect(await search.getAttribute('aria-activedescendant')).toBeNull();
      await page.keyboard.press('ArrowUp');
      expect(await page.getByRole('option', { selected: true }).innerText()).toBe('Tạo bên mới “abc”');
      await page.keyboard.press('ArrowDown');
      expect(await page.getByRole('option', { selected: true }).innerText()).toContain('Công ty TNHH Du lịch ABC');
      await page.keyboard.press('Escape');
      await expect.poll(() => search.getAttribute('aria-expanded')).toBe('false');
      expect(await popup.isVisible()).toBe(true);
      await page.keyboard.press('ArrowDown');
      await expect.poll(() => search.getAttribute('aria-expanded')).toBe('true');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');

      // Picked: the name with the way back, its contact sent with it, the desk carried on to the note.
      await searchAgain.waitFor();
      expect(await nameField.inputValue()).toBe('Công ty TNHH Du lịch ABC');
      expect(await nameField.isDisabled()).toBe(true);
      await popup.getByText('Chị Lan · 0905 123 456', { exact: true }).waitFor();
      expect(
        await popup
          .getByRole('textbox', { name: 'Ghi chú', exact: true })
          .evaluate((node) => node === node.ownerDocument.activeElement),
      ).toBe(true);
      await confirm.click();
      await expect.poll(() => transfers.length).toBe(1);
      await confirm.waitFor();
      await confirm.click();
      await expect.poll(() => transfers.length).toBe(2);
      await confirm.waitFor();
      expect(transfers[0].body).toEqual({
        amount: 2320000,
        partyName: 'Công ty TNHH Du lịch ABC',
        contactName: 'Chị Lan',
        contactPhone: '0905123456',
        contactEmail: 'ketoan@abc.vn',
      });
      expect(transfers[1].key, 'a retry of the same party keeps its key').toBe(transfers[0].key);

      // Back to search: no match, a failed search that retries, and a hidden amount.
      await searchAgain.click();
      await search.waitFor();
      expect(await search.inputValue()).toBe('');
      await expect.poll(() => search.evaluate((node) => node === node.ownerDocument.activeElement)).toBe(true);
      await search.fill('xyz');
      await page.getByText('Không tìm thấy bên trả phù hợp.', { exact: true }).waitFor();
      expect(await rows.allInnerTexts()).toEqual(['Tạo bên mới “xyz”']);
      await search.fill('hỏng');
      await page.getByText('Chưa tải được danh sách bên trả.', { exact: true }).waitFor();
      searchFails = false;
      await list.getByRole('option', { name: 'Thử lại', exact: true }).click();
      await list.getByRole('option', { name: /ABC Travel/ }).waitFor();
      await search.fill('ẩn');
      await rows.nth(2).waitFor();
      expect((await rows.allInnerTexts()).join(' ')).not.toContain('Đang nợ');

      // Create from the row: the typed name carries over and the desk stays in this popup.
      await search.fill('Công ty Mới');
      await list.getByRole('option', { name: 'Tạo bên mới “Công ty Mới”', exact: true }).click();
      await searchAgain.waitFor();
      expect(await nameField.inputValue()).toBe('Công ty Mới');
      expect(await nameField.isDisabled()).toBe(false);
      const contact = popup.getByRole('group', { name: 'Thông tin liên lạc', exact: true });
      await contact.getByText('Không bắt buộc. Lưu để biết gọi cho ai khi đến hạn.', { exact: true }).waitFor();
      const person = contact.getByRole('textbox', { name: 'Người liên hệ', exact: true });
      const phone = contact.getByRole('textbox', { name: 'Số điện thoại', exact: true });
      const email = contact.getByRole('textbox', { name: 'Email', exact: true });
      const [phoneBox, emailBox] = [await phone.boundingBox(), await email.boundingBox()];
      expect(emailBox.y).toBe(phoneBox.y);
      await settled(popup);
      await page.screenshot({ path: resolve(output, 'party-new.png') });

      // The contact is checked as the debt form checks it, and the server's refusal lands on its field.
      await email.fill('x');
      await confirm.click();
      await contact.getByText('Nhập email hợp lệ, ví dụ ten@congty.vn.', { exact: true }).waitFor();
      expect(transfers.length).toBe(2);
      await email.fill('ketoan@moi.vn');
      refusal = {
        status: 400,
        body: { code: 'BILLING_INVALID_REQUEST', message: 'x', params: { field: 'contactEmail' } },
      };
      await confirm.click();
      await expect.poll(() => transfers.length).toBe(3);
      await expect.poll(() => email.getAttribute('aria-invalid')).toBe('true');
      await expect.poll(() => email.evaluate((node) => node === node.ownerDocument.activeElement)).toBe(true);
      expect(transfers[2].key, 'another party is another intent').not.toBe(transfers[0].key);

      // A blank contact part is left out, never sent empty.
      refusal = null;
      await email.fill('   ');
      await person.fill('Anh Minh');
      await phone.fill('  ');
      await confirm.click();
      await popup.waitFor({ state: 'hidden' });
      expect(transfers.at(-1).body).toEqual({ amount: 2320000, partyName: 'Công ty Mới', contactName: 'Anh Minh' });
      expect(transfers.at(-1).key, 'a changed contact is another intent').not.toBe(transfers[2].key);

      // Submit stays pressable with nobody chosen; a press says what is missing, on the field, and sends nothing.
      const sent = transfers.length;
      await account.getByRole('button', { name: 'Chuyển cho bên khác trả', exact: true }).first().click();
      await confirm.click();
      await popup.getByText('Chọn bên trả hoặc tạo bên mới.', { exact: true }).waitFor();
      await search.fill('abc');
      await rows.nth(2).waitFor();
      await page.keyboard.press('Escape');
      await confirm.click();
      await popup.getByText('Chọn bên trả hoặc tạo bên mới.', { exact: true }).waitFor();
      await search.fill('');

      // Create from the label's link: empty name, and search is one press back.
      await createLink.click();
      await searchAgain.waitFor();
      expect(await nameField.inputValue()).toBe('');
      await confirm.click();
      await popup.getByText('Nhập tên bên trả.', { exact: true }).waitFor();
      expect(transfers.length).toBe(sent);
      await searchAgain.click();
      await search.waitFor();
      await createLink.waitFor();
    });
  },
  120_000,
);

it.runIf(enabled)(
  'requests only the opened walk-in cash in its services tab',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      fixture.identity.permissionCodes.push('inventory.service_order.read');
      const cash = {
        collectedBy: 'bp1',
        amount: 108000,
        collectedAt: fixture.now,
        paymentId: null,
        receivedAt: null,
      };
      const order = {
        id: 'native-cash-order',
        code: 'DV-NATIVE-CASH',
        type: 'OTHER',
        bookingId: null,
        reservationId: 'stay-5',
        taskId: 'native-delivery',
        settlement: 'CASH',
        customerName: null,
        status: 'SERVED',
        total: 100000,
        guestTotal: 108000,
        paymentMethod: null,
        cashEntryId: null,
        note: null,
        items: [],
        version: 1,
        createdBy: { type: 'GUEST', id: 'stay-5' },
        servedAt: fixture.now,
        cancelledAt: null,
        cancelReason: null,
        createdAt: fixture.now,
        updatedAt: fixture.now,
        cash,
      };
      const cashReads = [];
      fixture.handle = async ({ path, url, json }) => {
        if (path.endsWith('/service-orders')) {
          expect(url.searchParams.get('reservationId')).toBe('stay-5');
          expect(url.searchParams.has('bookingId')).toBe(false);
          await json({ items: [order], page: 0, size: 100, hasNext: false });
          return true;
        }
        if (path.endsWith('/service-orders/guest-cash')) {
          cashReads.push(Object.fromEntries(url.searchParams));
          await json([
            {
              orderId: order.id,
              orderCode: order.code,
              bookingId: null,
              bookingCode: null,
              roomId: 'room-5',
              staffId: cash.collectedBy,
              staffName: 'Buồng phòng lưu trú 105',
              amount: cash.amount,
              collectedAt: cash.collectedAt,
            },
          ]);
          return true;
        }
        return false;
      };
      await page.goto(`${origin}/hotel/reservations/stay-5?accommodationId=hotel`);
      const detail = page.getByRole('region', { name: 'Chi tiết lưu trú', exact: true });
      await detail.getByRole('tab', { name: 'Dịch vụ', exact: true }).click();
      await detail.getByText('Người thu: Buồng phòng lưu trú 105', { exact: true }).waitFor();
      expect(cashReads.length).toBeGreaterThan(0);
      for (const filter of cashReads) expect(filter).toEqual({ reservationId: 'stay-5' });
    });
  },
  60000,
);

it.runIf(enabled)(
  'keeps guest cash with the original collector across shifts and shows the actual receipt history',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      fixture.identity.permissionCodes.push(
        'inventory.service_order.read',
        'inventory.service_order.update',
        'task.task.read',
        'staff.account.read',
        'audit.event.read',
      );
      fixture.preview = {
        ...fixture.preview,
        state: 'REVIEW_REQUIRED',
        inspectionTaskId: 'inspection-bp2',
        inspectionCompletedAt: fixture.now,
      };
      const collectedAt = new Date(Date.parse(fixture.now) - 86400000).toISOString();
      const order = {
        id: 'cash-order',
        code: 'DV-CASH',
        type: 'OTHER',
        bookingId: 'group-booking',
        reservationId: 'stay-1',
        taskId: 'delivery-bp1',
        settlement: 'CASH',
        customerName: null,
        status: 'SERVED',
        total: 100000,
        guestTotal: 108000,
        paymentMethod: null,
        cashEntryId: null,
        note: null,
        items: [{ id: 'line', itemId: 'water', itemName: 'Nước uống', qty: 1, unitPrice: 100000, lineTotal: 100000 }],
        version: 1,
        createdBy: { type: 'STAFF', id: 'bp1' },
        servedAt: collectedAt,
        cancelledAt: null,
        cancelReason: null,
        createdAt: collectedAt,
        updatedAt: collectedAt,
        cash: { collectedBy: 'bp1', amount: 108000, collectedAt, paymentId: null, receivedAt: null },
      };
      const people = [
        { id: 'bp1', name: 'Buồng phòng 1 ca trước' },
        { id: 'bp2', name: 'Buồng phòng 2 ca sau' },
      ].map((person) => ({
        ...person,
        accommodationId: 'hotel',
        email: `${person.id}@example.test`,
        phone: null,
        active: true,
        createdAt: collectedAt,
        updatedAt: fixture.now,
      }));
      const activity = (id, action, staffId, at) => ({
        id,
        action,
        actorStaffId: staffId,
        actorReservationId: null,
        details: {},
        occurredAt: at,
      });
      fixture.groupFolio.charges.push({
        ...fixture.groupFolio.charges[0],
        id: 'cash-service-charge',
        type: 'SERVICE',
        description: 'Nước uống',
        unitAmount: 100000,
        amount: 100000,
        vatAmount: 8000,
        refType: 'SERVICE_ORDER',
        refId: order.id,
        originReservationId: 'stay-1',
      });
      fixture.groupFolio.pendingCashAmount = 108000;
      fixture.groupFolio.subtotal += 100000;
      fixture.groupFolio.vat += 8000;
      fixture.groupFolio.total += 108000;
      fixture.groupFolio.balance += 108000;
      let received = 0;
      const deskPayments = [];
      fixture.handle = async ({ request, path, method, url, json }) => {
        if (method === 'POST' && path.endsWith('/folios/group-folio/payments')) {
          const body = request.postDataJSON();
          deskPayments.push(body);
          const payment = { ...fixture.originalReceipt, id: 'desk-rest', amount: body.amount, method: body.method };
          fixture.groupFolio.payments.push(payment);
          fixture.groupFolio.paid += body.amount;
          fixture.groupFolio.balance -= body.amount;
          await json({ payment, balance: fixture.groupFolio.balance, idempotent: false });
          return true;
        }
        if (path.endsWith('/service-orders/guest-cash')) {
          expect(url.searchParams.get('bookingId')).toBe('group-booking');
          expect(url.searchParams.has('reservationId')).toBe(false);
          await json(
            received
              ? []
              : [
                  {
                    orderId: order.id,
                    orderCode: order.code,
                    bookingId: order.bookingId,
                    bookingCode: 'BK-GROUP',
                    roomId: 'room-1',
                    staffId: 'bp1',
                    staffName: people[0].name,
                    amount: 108000,
                    collectedAt,
                  },
                ],
          );
          return true;
        }
        if (path.endsWith('/service-orders')) {
          await json({ items: [order], page: 0, size: 100, hasNext: false });
          return true;
        }
        if (path.endsWith('/staff')) {
          await json({ items: people, page: 0, size: 100, hasNext: false });
          return true;
        }
        if (path.endsWith('/tasks/inspection-bp2/activities')) {
          await json({
            items: [activity('inspect', 'complete', 'bp2', fixture.now)],
            page: 0,
            size: 100,
            hasNext: false,
          });
          return true;
        }
        if (path.endsWith('/tasks/inspection-bp2/attachments')) {
          await json([]);
          return true;
        }
        if (path.endsWith('/tasks/delivery-bp1/activities')) {
          const nextPage = Number(url.searchParams.get('page') ?? 0);
          await json({
            items: [activity(nextPage ? 'complete' : 'claim', nextPage ? 'complete' : 'claim', 'bp1', collectedAt)],
            page: nextPage,
            size: 20,
            hasNext: nextPage === 0,
          });
          return true;
        }
        if (method === 'POST' && path.endsWith('/reservations/stay-1/checkout')) {
          await json(
            {
              code: 'BOOKING_CHECKOUT_CASH_PENDING',
              params: { amount: 108000, staffNames: people[0].name },
              message: 'Cash pending',
            },
            409,
          );
          return true;
        }
        if (method === 'POST' && path.endsWith('/cash-order/cash-received')) {
          received++;
          order.cash.paymentId = 'cash-payment';
          order.cash.receivedAt = fixture.now;
          order.version++;
          fixture.groupFolio.pendingCashAmount = 0;
          fixture.groupFolio.paid += 108000;
          fixture.groupFolio.balance -= 108000;
          fixture.groupFolio.payments.push({
            ...fixture.originalReceipt,
            id: 'cash-payment',
            method: 'CASH',
            amount: 108000,
          });
          await json(order);
          return true;
        }
        if (path === '/api/audit/accommodations/hotel/events') {
          await json({
            items: [
              {
                id: 'receipt-event',
                actionCode: 'service.cash_received',
                actorType: 'STAFF',
                actorId: 'manager',
                actorName: 'Lễ tân nhận tiền ca sau',
                targetType: 'service_order',
                targetId: order.id,
                occurredAt: fixture.now,
                recordedAt: fixture.now,
                changes: {},
                details: { collectedBy: 'bp1', collectedByName: people[0].name, amount: 108000 },
                links: [],
                reason: null,
                correlationId: null,
              },
            ],
            nextBeforeTime: null,
            nextBeforeId: null,
          });
          return true;
        }
        return false;
      };
      await page.goto(`${origin}/hotel/reservations`);
      const { account: money } = await openAccount(page);
      const pendingNotice = 'Nhận 108.000 ₫ từ buồng phòng trước khi chuyển công nợ. Không thu lại khoản này từ khách.';
      await money.getByText(pendingNotice, { exact: true }).waitFor();
      await money.getByText('Khách đã trả cho buồng phòng (chờ bàn giao)', { exact: true }).waitFor();
      await money.getByText('Khách còn phải trả', { exact: true }).waitFor();
      expect(
        await money.getByRole('button', { name: 'Chuyển cho bên khác trả', exact: true }).getAttribute('aria-disabled'),
      ).toBe('true');
      expect(await money.getByRole('button', { name: /^Xem dịch vụ · Phòng / }).count()).toBe(4);
      await money.getByRole('button', { name: 'Xem dịch vụ · Phòng 101', exact: true }).click();
      const serviceDetail = page.getByRole('region', { name: 'Chi tiết lưu trú', exact: true });
      await expect
        .poll(() => serviceDetail.getByRole('tab', { name: 'Dịch vụ', exact: true }).getAttribute('aria-selected'))
        .toBe('true');
      await serviceDetail.getByText(/Khách đã trả 108.*tiền mặt/).waitFor();
      expect(received).toBe(0);
      await serviceDetail.getByRole('tab', { name: 'Chi phí', exact: true }).click();
      await money.getByText(pendingNotice, { exact: true }).waitFor();
      await money.getByRole('button', { name: 'Thu tiền', exact: true }).click();
      const collect = page.getByRole('dialog', { name: 'Thu tiền', exact: true });
      expect(
        (await collect.getByRole('textbox', { name: 'Số tiền (VND)', exact: true }).inputValue()).replace(/\D/g, ''),
      ).toBe('2320000');
      await choose(page, collect, 'Phương thức', 'Chuyển khoản');
      await collect.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await collect.waitFor({ state: 'detached' });
      expect(deskPayments).toEqual([{ amount: 2320000, method: 'BANK_TRANSFER' }]);
      await money.getByText(pendingNotice, { exact: true }).waitFor();
      await money.getByText('0 ₫', { exact: true }).waitFor();
      expect(await money.getByRole('button', { name: 'Thu tiền', exact: true }).getAttribute('aria-disabled')).toBe(
        'true',
      );
      await settled(money);
      await page.screenshot({ path: resolve(output, 'pending-service-cash-1440.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await expectNoHorizontalOverflow(page, money);
      await page.screenshot({ path: resolve(output, 'pending-service-cash-390.png') });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${origin}/hotel/reservations`);
      let detail = await openStay(page);
      await detail.getByRole('button', { name: 'Trả phòng', exact: true }).click();
      const checkout = page.getByRole('dialog', { name: 'Trả phòng · 101', exact: true });
      await checkout.getByText('Buồng phòng 2 ca sau', { exact: true }).waitFor();
      await checkout.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await checkout.getByRole('radio', { name: 'Không có phí', exact: true }).click();
      await checkout.getByRole('button', { name: 'Xác nhận và tiếp tục', exact: true }).click();
      await checkout.getByText('Người thu / đang giữ: Buồng phòng 1 ca trước', { exact: true }).waitFor();
      expect(await checkout.getByText(/DV-CASH · 108/).count()).toBe(1);
      expect(received).toBe(0);
      await checkout.screenshot({ path: resolve(output, 'guest-cash-checkout-blocked.png') });
      await checkout.getByRole('button', { name: 'Mở đơn dịch vụ', exact: true }).click();
      detail = page.getByRole('region', { name: 'Chi tiết lưu trú', exact: true });
      await detail.getByText('Người thu: Buồng phòng 1 ca trước', { exact: true }).waitFor();
      await detail.getByText(/Khách đã trả 108.*tiền mặt/).waitFor();
      const actions = () => detail.getByRole('button', { name: 'Thao tác cho DV-CASH', exact: true });
      await actions().click();
      await page.getByRole('menuitem', { name: 'Lịch sử phục vụ và thu tiền', exact: true }).click();
      let history = page.getByRole('dialog', { name: 'Lịch sử phục vụ và thu tiền · DV-CASH', exact: true });
      await history.getByText('Người thực hiện: Buồng phòng 1 ca trước', { exact: true }).waitFor();
      await history.getByRole('button', { name: 'Xem thêm', exact: true }).click();
      await history.getByText('Hoàn thành', { exact: true }).waitFor();
      expect(await history.getByText('Người thực hiện: Buồng phòng 1 ca trước', { exact: true }).count()).toBe(2);
      await history.getByRole('button', { name: 'Đóng', exact: true }).click();
      await actions().click();
      await page.getByRole('menuitem', { name: 'Nhận tiền từ buồng phòng', exact: true }).click();
      const receipt = page.getByRole('dialog', { name: 'Nhận tiền từ buồng phòng', exact: true });
      await receipt.getByText('Người thu: Buồng phòng 1 ca trước', { exact: true }).waitFor();
      expect(received).toBe(0);
      await receipt.getByRole('button', { name: 'Xác nhận đã nhận tiền', exact: true }).click();
      await receipt.waitFor({ state: 'detached' });
      await detail.getByText(/Lễ tân đã xác nhận nhận tiền lúc/).waitFor();
      expect(received).toBe(1);
      await actions().click();
      await page.getByRole('menuitem', { name: 'Lịch sử phục vụ và thu tiền', exact: true }).click();
      history = page.getByRole('dialog', { name: 'Lịch sử phục vụ và thu tiền · DV-CASH', exact: true });
      await history.getByText('Lễ tân nhận tiền ca sau', { exact: true }).waitFor();
      await history.getByText('Người thu: Buồng phòng 1 ca trước', { exact: true }).waitFor();
      await history.screenshot({ path: resolve(output, 'guest-cash-received-history.png') });
      await history.getByRole('button', { name: 'Đóng', exact: true }).click();
      await page.setViewportSize({ width: 390, height: 844 });
      // Enter the same recorded stay at phone width; the existing responsive drawer remounts its nested history.
      await page.goto(`${origin}/hotel/reservations/stay-1?accommodationId=hotel`);
      detail = page.getByRole('region', { name: 'Chi tiết lưu trú', exact: true });
      await detail.getByRole('tab', { name: 'Dịch vụ', exact: true }).click();
      await detail.getByText('Người thu: Buồng phòng 1 ca trước', { exact: true }).waitFor();
      await actions().click();
      await page.getByRole('menuitem', { name: 'Lịch sử phục vụ và thu tiền', exact: true }).click();
      await history.getByText('Lễ tân nhận tiền ca sau', { exact: true }).waitFor();
      await expectNoHorizontalOverflow(page, history);
      await history.screenshot({ path: resolve(output, 'guest-cash-received-history-390.png') });
      expect(received).toBe(1);
    });
  },
  90000,
);
