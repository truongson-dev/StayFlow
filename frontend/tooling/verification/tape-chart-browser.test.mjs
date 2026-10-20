import { cleanupAll } from './cleanup.mjs';
import { chooseSearchFilter } from './search-filter-browser.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

/*
 * C01/C02/C07: the Console room calendar at laptop sizes. A bar names its room's guest (the booker only while nobody
 * is registered, marked so; a purged or missing name said so, never someone else's). A room's stays in and out on
 * one day fold into one block that expands in place, so the row keeps its height; checked-out stays stay drawn,
 * muted, below the live ones. A one-night bar puts the name first on one line, truncates it inside the bar, keeps
 * the booking code in its accessible name and shows name, whose name it is, code, status and dates on hover/focus.
 * A compact one-night bar shows the short name ("Đ.T. Hà"); its tooltip retains the full name and booking code.
 */
it.runIf(process.env.FE_TAPE_CHART_BROWSER_TEST === '1')(
  'Console tape chart names, folds and explains its stays at 1280 and 1440 px',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'vi-VN' });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const now = new Date().toISOString(),
        later = new Date(Date.now() + 172800000).toISOString();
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
        permissionCodes: [
          'property.accommodation.read',
          'property.room_type.read',
          'booking.booking.read',
          'booking.booking.create',
        ],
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
      // Business dates of the board (the hotel is UTC+7) and the stay instants on them.
      const day = (from, offset) => {
        const date = new Date(`${from}T00:00:00Z`);
        date.setUTCDate(date.getUTCDate() + offset);
        return date.toISOString().slice(0, 10);
      };
      const at = (date, time) => new Date(`${date}T${time}:00+07:00`).toISOString();
      const stay = (id, from, [inDay, inTime], [outDay, outTime], status, roomStatus, guestName, guestNameSource) => ({
        bookingId: `booking-${id}`,
        bookingRoomId: `room-${id}`,
        code: `BK26-${id}`,
        guestName,
        roomTypeId: 'deluxe',
        checkIn: at(day(from, inDay), inTime),
        checkOut: at(day(from, outDay), outTime),
        status,
        roomStatus,
        guestNameSource,
      });
      let largeHotel = false;
      let multiRoomBooking = false;
      let boardFrom = day(new Date().toISOString().slice(0, 10), -1);
      // The room stays still without a number: the board draws those of its window, the warning counts them all.
      const unassignedStays = (from) => [
        stay('0401', from, [4, '14:00'], [5, '12:00'], 'CONFIRMED', 'PENDING', null, 'NONE'),
        ...(multiRoomBooking
          ? ['deluxe', 'deluxe', 'superior', 'suite'].map((roomTypeId, index) => ({
              ...stay(
                `050${index}`,
                from,
                [2, '14:00'],
                [4, '12:00'],
                'CONFIRMED',
                'PENDING',
                'Đoàn trải nghiệm 4 phòng',
                'BOOKER',
              ),
              bookingId: 'group-booking',
              code: 'BK26-0028',
              roomTypeId,
            }))
          : []),
      ];
      const tape = (from) => ({
        from,
        to: day(from, 13),
        rooms: [
          {
            roomId: 'r101',
            roomCode: '101',
            roomTypeId: 'deluxe',
            statusCode: 'OCCUPIED',
            isActive: true,
            businessStates: [],
            segments: [
              stay('0101', from, [-2, '14:00'], [2, '12:00'], 'CHECKED_IN', 'IN_HOUSE', 'Lê Văn Tâm', 'OCCUPANT'),
              // C07: one night, a long booker name, nobody registered in the room yet.
              stay(
                '0102',
                from,
                [2, '14:00'],
                [3, '12:00'],
                'CONFIRMED',
                'PENDING',
                'Công ty TNHH Du lịch Biển Xanh',
                'BOOKER',
              ),
              // R7-11: a one-night stay of a registered guest reads as initials, last name and the code's number.
              stay('0103', from, [5, '14:00'], [6, '12:00'], 'CONFIRMED', 'PENDING', 'Đỗ Thanh Hà', 'OCCUPANT'),
            ],
          },
          {
            // C02: three day-use stays already gone, and the guest arriving this evening.
            roomId: 'r102',
            roomCode: '102',
            roomTypeId: 'deluxe',
            statusCode: 'DIRTY',
            isActive: true,
            businessStates: ['ARRIVING'],
            segments: [
              stay('0201', from, [0, '08:00'], [0, '10:00'], 'CHECKED_OUT', 'CHECKED_OUT', 'Trần Bình', 'OCCUPANT'),
              stay('0202', from, [0, '10:30'], [0, '12:30'], 'CHECKED_OUT', 'CHECKED_OUT', null, 'ANONYMISED'),
              stay('0203', from, [0, '13:00'], [0, '15:00'], 'CHECKED_OUT', 'CHECKED_OUT', 'Đỗ Giang', 'OCCUPANT'),
              stay('0204', from, [0, '18:00'], [2, '12:00'], 'CONFIRMED', 'PENDING', 'Phạm Dũng', 'BOOKER'),
            ],
          },
          {
            // A purged early departure stays drawn, muted and unnamed, below the hold that took the room.
            roomId: 'r103',
            roomCode: '103',
            outOfOrder: [{ from: at(day(from, 4), '00:00'), to: at(day(from, 6), '00:00') }],
            roomTypeId: 'deluxe',
            statusCode: 'DIRTY',
            isActive: true,
            businessStates: [],
            segments: [
              stay('0301', from, [0, '09:00'], [1, '12:00'], 'CHECKED_OUT', 'CHECKED_OUT', null, 'ANONYMISED'),
              stay('0302', from, [0, '14:00'], [3, '12:00'], 'HOLD', 'PENDING', 'Võ Em', 'BOOKER'),
            ],
          },
          ...(largeHotel
            ? Array.from({ length: 97 }, (_, index) => ({
                roomId: `extra-${index}`,
                roomCode: String(104 + index),
                roomTypeId: index < 37 ? 'deluxe' : index < 77 ? 'superior' : 'suite',
                statusCode: 'READY',
                isActive: true,
                businessStates: [],
                segments:
                  index % 3 === 0
                    ? [
                        stay(
                          `extra-${index}`,
                          from,
                          [index % 5, '14:00'],
                          [(index % 5) + 2, '12:00'],
                          'CONFIRMED',
                          'PENDING',
                          `Nguyễn An ${index}`,
                          'BOOKER',
                        ),
                      ]
                    : [],
              }))
            : []),
        ],
        unassigned: unassignedStays(from),
      });
      await page.route('**/api/**', async (route) => {
        const url = new URL(route.request().url());
        const path = url.pathname;
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        if (path.endsWith('/refresh')) return json(session);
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
            items: [type('deluxe', 'Deluxe hướng phố'), type('superior', 'Superior'), type('suite', 'Suite gia đình')],
            page: 0,
            size: 100,
            hasNext: false,
          });
        if (path.endsWith('/tape-chart')) {
          boardFrom = url.searchParams.get('from');
          return json(tape(boardFrom));
        }
        if (path.endsWith('/unassigned-rooms')) {
          const items = unassignedStays(boardFrom);
          return json({ total: items.length, items });
        }
        if (path.endsWith('/bookings'))
          return json({
            items: largeHotel
              ? ['Lê Văn Tâm', 'Đỗ Thanh Hà', 'Nguyễn An', 'Huỳnh Ngọc Lan', 'Kato Ren'].map((name, index) => ({
                  id: `list-${index}`,
                  accommodationId: 'hotel',
                  code: `BK26-00${index + 10}`,
                  status: index === 0 ? 'CHECKED_IN' : 'CONFIRMED',
                  source: 'DIRECT',
                  bookerGuestId: `guest-${index}`,
                  bookerName: name,
                  checkIn: now,
                  checkOut: later,
                  holdExpiresAt: null,
                  roomCount: 1,
                  roomsTotal: null,
                  voucherCode: null,
                  version: 1,
                  createdAt: now,
                }))
              : [],
            page: 0,
            size: 20,
            hasNext: false,
          });
        return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
      });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/hotel/bookings`);
      const chart = page.getByRole('group', { name: /^Lịch phòng từ / });
      const bar = (name) => chart.getByRole('button', { name, exact: false });
      const resident = bar(/^Lê Văn Tâm · Khách ở phòng · BK26-0101, Đang ở: /);
      const booker = bar(/^Công ty TNHH Du lịch Biển Xanh · Người đặt · BK26-0102, Đã xác nhận: /);
      const purged = bar(/^Đã xóa · BK26-0301, Đã trả phòng: /);
      const unnamed = bar(/^Chưa có tên khách · BK26-0401, Đã xác nhận: /);
      const folded = bar(/^3 lượt trong ngày /);
      const legendFill = (label) =>
        page
          .getByText(label, { exact: true })
          .last()
          .evaluate((element) => globalThis.getComputedStyle(element.parentElement.firstElementChild).backgroundColor);
      const barFill = (target) => target.evaluate((element) => globalThis.getComputedStyle(element).backgroundColor);

      await resident.waitFor();
      const unassignedIndicator = page.getByRole('button', { name: 'Chưa xếp phòng · 1', exact: true });
      expect((await unassignedIndicator.innerText()).trim()).toBe('1');
      expect((await unassignedIndicator.boundingBox()).width).toBeLessThanOrEqual(80);
      const explanation = page.getByText(
        'Đã có hạng phòng và ngày lưu trú nhưng chưa gán số phòng cụ thể. Số lượng tính trên mọi tuần và mọi bộ lọc.',
        { exact: true },
      );
      await unassignedIndicator.hover();
      await explanation.waitFor();
      await page.mouse.move(0, 0);
      await explanation.waitFor({ state: 'hidden' });
      await page.keyboard.press('Tab');
      await unassignedIndicator.focus();
      await explanation.waitFor();
      await unassignedIndicator.blur();
      await explanation.waitFor({ state: 'hidden' });
      // The warning opens one popup of the room stays without a number, whatever the week the board shows.
      await unassignedIndicator.click();
      const popup = page.getByRole('dialog', { name: 'Chưa xếp phòng · 1', exact: true });
      await popup.waitFor();
      await popup.getByText('Các lượt phòng đã đặt nhưng chưa có số phòng.', { exact: true }).waitFor();
      const popupRows = popup.getByRole('listitem');
      expect(await popupRows.count()).toBe(1);
      await popupRows.getByText('Chưa có tên khách', { exact: true }).waitFor();
      await popupRows.getByText('BK26-0401', { exact: true }).waitFor();
      // The pill is the room's status, never the booking's ("Đã xác nhận").
      await popupRows.getByText('Chờ nhận phòng', { exact: true }).waitFor();
      expect(await popupRows.getByText('Đã xác nhận', { exact: true }).count()).toBe(0);
      await popupRows.getByText(/^Deluxe hướng phố · \d\d:\d\d \d\d\/\d\d – \d\d:\d\d \d\d\/\d\d$/).waitFor();
      const directory = resolve('test-results/tape-chart-browser');
      await mkdir(directory, { recursive: true });
      await page.mouse.move(0, 0);
      await page.screenshot({ path: resolve(directory, 'unassigned-popup.png'), animations: 'disabled' });
      await popup.getByRole('button', { name: 'Đóng', exact: true }).click();
      await popup.waitFor({ state: 'hidden' });
      /** Height of a room's row, read from its row in the room column. */
      const rowHeight = (code) =>
        chart.evaluate((group, code) => {
          const title = [...group.querySelectorAll('span, div')].find(
            (element) => element.childElementCount === 0 && element.textContent === code,
          );
          return Math.round(title.closest('[data-tape-row]').getBoundingClientRect().height);
        }, code);
      for (const viewport of [
        { width: 1280, height: 720 },
        { width: 1440, height: 900 },
      ]) {
        await page.setViewportSize(viewport);
        await page.mouse.move(0, 0);
        await page.waitForTimeout(300);
        // C01: every bar says whose name it carries; a missing name is never filled with someone else's.
        for (const target of [resident, booker, purged, unnamed]) await target.waitFor();
        // Every status uses exactly its legend swatch, including plain room blocks and folded stays.
        for (const [label, target] of [
          ['Giữ chỗ', bar(/^Võ Em · Người đặt · BK26-0302, /)],
          ['Đã xác nhận', booker],
          ['Đang ở', resident],
          ['Đã trả phòng', purged],
          ['Đã trả phòng', folded],
          ['Bảo trì', chart.getByRole('img', { name: /^Bảo trì/ })],
        ]) {
          expect(await barFill(target), `${label} fill at ${viewport.width}`).toBe(await legendFill(label));
          expect(await target.evaluate((element) => globalThis.getComputedStyle(element).borderLeftWidth)).toBe('0px');
        }

        await expect(purged.textContent()).resolves.toContain('Đã xóa');
        expect(await purged.textContent()).not.toContain('Võ Em');
        const style = await purged.evaluate((button) => {
          const text = [...button.querySelectorAll('span, div')].find(
            (element) => element.childElementCount === 0 && element.textContent === 'Đã xóa',
          );
          return { fontStyle: globalThis.getComputedStyle(text).fontStyle };
        });
        expect(style.fontStyle, `unnamed label at ${viewport.width}`).toBe('italic');
        // C02: the three day-use stays share one block; the arriving guest keeps the upper lane.
        expect(await rowHeight('102'), `row 102 at ${viewport.width}`).toBe(89);
        expect(await folded.getAttribute('aria-expanded')).toBe('false');
        expect(await resident.getAttribute('aria-expanded')).toBeNull();
        const arriving = await bar(/^Phạm Dũng · Người đặt · BK26-0204, /).boundingBox();
        const block = await folded.boundingBox();
        expect(arriving.y, `arriving above the departed at ${viewport.width}`).toBeLessThan(block.y);
        const hold = await bar(/^Võ Em · Người đặt · BK26-0302, Giữ chỗ: /).boundingBox();
        const departed = await purged.boundingBox();
        expect(hold.y, `hold above the departed at ${viewport.width}`).toBeLessThan(departed.y);
        // C07: the one-night bar starts with the name, truncated inside its bar.
        const short = await booker.evaluate((button) => {
          const outer = button.getBoundingClientRect();
          const text = [...button.querySelectorAll('span, div')].find(
            (element) => element.childElementCount === 0 && element.textContent === 'Công ty TNHH Du lịch Biển Xanh',
          );
          const inner = text.getBoundingClientRect();
          return {
            first: button.textContent.startsWith('Công ty'),
            truncated: text.scrollWidth > text.clientWidth,
            inside: inner.left >= outer.left - 1 && inner.right <= outer.right + 1,
            oneLine: inner.height <= 18,
            code: button.textContent.includes('#0102'),
          };
        });
        // Compact Console bars keep the name on one line; the full booking code remains in the hover/focus tooltip below.
        expect(short, `one-night bar at ${viewport.width}`).toEqual({
          first: true,
          truncated: true,
          inside: true,
          oneLine: true,
          code: false,
        });
        // R7-11: a one-night guest bar reads "Đ.T. Hà" over "#0103", whole, with the full name and code on hover.
        const guestBar = bar(/^Đỗ Thanh Hà · Khách ở phòng · BK26-0103, Đã xác nhận: /);
        const shortForm = await guestBar.evaluate((button) => {
          const leaves = [...button.querySelectorAll('span, div')].filter((element) => element.childElementCount === 0);
          return leaves.map((element) => ({
            text: element.textContent,
            cut: element.scrollWidth > element.clientWidth + 1,
          }));
        });
        expect(shortForm, `one-night guest bar at ${viewport.width}`).toEqual([{ text: 'Đ.T. Hà', cut: false }]);
        await guestBar.hover();
        await page.getByText('BK26-0103 · Đã xác nhận', { exact: true }).waitFor();
        await expect(page.getByText('Đỗ Thanh Hà', { exact: true }).last().isVisible()).resolves.toBe(true);
        await page.mouse.move(0, 0);
        await page.getByText('BK26-0103 · Đã xác nhận', { exact: true }).waitFor({ state: 'hidden' });
        // Hover, then keyboard focus, each show the whole stay.
        const dates = (await booker.getAttribute('aria-label')).split(': ').at(-1);
        const tip = page.getByText('BK26-0102 · Đã xác nhận', { exact: true });
        await booker.hover();
        await tip.waitFor();
        expect(await barFill(booker), 'hover keeps the status fill').toBe(await legendFill('Đã xác nhận'));
        for (const text of ['Công ty TNHH Du lịch Biển Xanh', 'Người đặt', dates])
          await expect(page.getByText(text, { exact: true }).last().isVisible()).resolves.toBe(true);
        await page.screenshot({ path: resolve(directory, `console-tape-chart-${viewport.width}-tooltip.png`) });
        await page.mouse.move(0, 0);
        await tip.waitFor({ state: 'hidden' });
        await page.keyboard.press('Tab');
        await booker.focus();
        await tip.waitFor();
        expect(await barFill(booker), 'focus keeps the status fill').toBe(await legendFill('Đã xác nhận'));
        const focus = await booker.evaluate((element) => {
          const text = [...element.querySelectorAll('span, div')].find((child) => child.childElementCount === 0);
          return {
            ring: globalThis.getComputedStyle(element).boxShadow,
            text: globalThis.getComputedStyle(text).color,
          };
        });
        expect(focus.ring, 'focus ring contrasts with the filled bar').toContain(focus.text);
        await booker.blur();
        await tip.waitFor({ state: 'hidden' });
        // Pressing the folded day lists its stays one per lane, then folds them back.
        await folded.click();
        await bar(/^Trần Bình · Khách ở phòng · BK26-0201, Đã trả phòng: /).waitFor();
        await bar(/^Đã xóa · BK26-0202, /).waitFor();
        await bar(/^Đỗ Giang · Khách ở phòng · BK26-0203, /).waitFor();
        expect(await folded.getAttribute('aria-expanded')).toBe('true');
        expect(await rowHeight('102'), `expanded row 102 at ${viewport.width}`).toBe(5 * 44 + 1);
        await page.mouse.move(0, 0);
        await page.screenshot({ path: resolve(directory, `console-tape-chart-${viewport.width}-expanded.png`) });
        await folded.click();
        expect(await rowHeight('102')).toBe(89);
        const layout = await chart.evaluate((group) => ({
          sideways: globalThis.document.documentElement.scrollWidth > globalThis.document.documentElement.clientWidth,
          absolute: [...group.querySelectorAll('*')].filter(
            (element) => globalThis.getComputedStyle(element).position === 'absolute',
          ).length,
        }));
        expect(layout, `page layout at ${viewport.width}`).toEqual({ sideways: false, absolute: 0 });
        await page.mouse.move(0, 0);
        await chart.screenshot({ path: resolve(directory, `console-tape-chart-${viewport.width}.png`) });
        await page.screenshot({ path: resolve(directory, `console-tape-chart-${viewport.width}-overview.png`) });
      }
      // A booking occupies four unassigned room slots, but has one aggregate bar.
      multiRoomBooking = true;
      await page.reload();
      const groupIndicator = page.getByRole('button', { name: 'Chưa xếp phòng · 5', exact: true });
      await groupIndicator.waitFor();
      await groupIndicator.click();
      const groupPopup = page.getByRole('dialog', { name: 'Chưa xếp phòng · 5', exact: true });
      await groupPopup.waitFor();
      // One row per room stay, so the four rooms of the group are four rows although the board draws one bar.
      expect(await groupPopup.getByRole('listitem').count()).toBe(5);
      expect(await groupPopup.getByText('BK26-0028', { exact: true }).count()).toBe(4);
      await groupPopup.getByRole('button', { name: 'Đóng', exact: true }).click();
      await groupPopup.waitFor({ state: 'hidden' });
      const groupBar = page.getByRole('button', { name: /^Đoàn trải nghiệm 4 phòng .*BK26-0028/ });
      await groupBar.waitFor();
      expect(await groupBar.count()).toBe(1);
      expect(
        await groupBar
          .getByText('Đoàn trải nghiệm 4 phòng', { exact: true })
          .evaluate((element) => globalThis.getComputedStyle(element).textAlign),
      ).toBe('left');
      await groupBar.getByText('4 phòng', { exact: true }).waitFor();
      expect(await groupBar.getAttribute('aria-label')).toContain('4 phòng');
      await chooseSearchFilter(page, 'Lọc theo hạng phòng', 'Deluxe hướng phố');
      // The count does not follow the calendar filter; only the bars of the board do.
      await groupBar.getByText('2 phòng', { exact: true }).waitFor();
      await groupIndicator.waitFor();
      expect(await groupBar.count()).toBe(1);
      await chooseSearchFilter(page, 'Lọc theo hạng phòng', 'Superior');
      await groupIndicator.waitFor();
      expect(await groupBar.count()).toBe(1);
      expect(await groupBar.getByText('4 phòng', { exact: true }).count()).toBe(0);
      multiRoomBooking = false;
      largeHotel = true;
      await page.reload();
      await page.getByText('100 / 100 phòng', { exact: true }).waitFor();
      const calendar = page.getByRole('group', { name: /^Lịch phòng từ / });
      expect(await calendar.locator('[data-tape-row]').count()).toBeLessThan(40);
      await calendar.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      await calendar.getByText('200', { exact: true }).waitFor();
      expect(await calendar.locator('[data-tape-row]').count()).toBeLessThan(40);
      // The warning sits in the same toolbar place and opens the same popup in every view.
      const warning = page.getByRole('button', { name: 'Chưa xếp phòng · 1', exact: true });
      const warningPlace = async () => {
        const box = await warning.boundingBox();
        return { right: Math.round(box.x + box.width), top: Math.round(box.y) };
      };
      await warning.waitFor();
      const calendarPlace = await warningPlace();
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      expect(await calendar.isVisible()).toBe(false);
      await page.getByRole('table').waitFor();
      expect(await warningPlace()).toEqual(calendarPlace);
      await page.mouse.move(0, 0);
      await page.screenshot({ path: resolve(directory, 'unassigned-list.png'), animations: 'disabled' });
      await page.getByRole('button', { name: 'Kanban', exact: true }).click();
      await warning.waitFor();
      expect(await warningPlace()).toEqual(calendarPlace);
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByRole('table').waitFor();
      // Its row button opens that booking in the sidebar and closes the popup.
      await warning.click();
      const listPopup = page.getByRole('dialog', { name: 'Chưa xếp phòng · 1', exact: true });
      await listPopup.waitFor();
      const opened = page.waitForRequest((request) => request.url().endsWith('/hotel/bookings/booking-0401'));
      await listPopup.getByRole('button', { name: 'Mở đặt phòng', exact: true }).click();
      await opened;
      await listPopup.waitFor({ state: 'hidden' });
      await page.getByRole('dialog', { name: 'Chi tiết đặt phòng', exact: true }).waitFor();
      await page.keyboard.press('Escape');
      await page.getByRole('dialog', { name: 'Chi tiết đặt phòng', exact: true }).waitFor({ state: 'hidden' });
      const listInset = await page.locator('[data-workspace-view="list"]').evaluate((element) => {
        const frame = element.getBoundingClientRect();
        const table = element.querySelector('[role="table"]').getBoundingClientRect();
        return { left: table.left - frame.left, right: frame.right - table.right };
      });
      expect(listInset.left).toBeGreaterThanOrEqual(0);
      expect(listInset.right).toBeGreaterThanOrEqual(0);
      await page.getByRole('button', { name: 'Lịch phòng', exact: true }).click();
      await calendar.getByText('200', { exact: true }).waitFor();
      expect(await calendar.evaluate((element) => element.scrollTop)).toBeGreaterThan(1000);
      await page.getByRole('button', { name: 'Thu gọn tất cả', exact: true }).click();
      // The three room-type headers and the unassigned group, which the board now draws without being asked.
      expect(await calendar.locator('[data-tape-row]').count()).toBe(4);
      await page.getByRole('button', { name: 'Mở rộng tất cả', exact: true }).click();
      await calendar.getByText('101', { exact: true }).waitFor();
      const search = page.getByRole('textbox', { name: 'Tìm phòng, khách, mã đặt phòng', exact: true });
      await search.fill('do thanh ha');
      await page.getByText('1 / 100 phòng', { exact: true }).waitFor();
      await resident.waitFor();
      await booker.waitFor(); // Other stays stay visible when matching one guest.
      await search.fill('no match here');
      await page.getByText('Không có phòng phù hợp.', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click();
      await page.getByText('100 / 100 phòng', { exact: true }).waitFor();
      const selectDays = async (days) => {
        await page.getByRole('combobox', { name: 'Số ngày hiển thị' }).click();
        await page.getByRole('option', { name: `${days} ngày`, exact: true }).click();
      };
      await selectDays(30);
      const rangeRequest = page.waitForRequest((request) => request.url().includes('/tape-chart?'));
      await page.getByRole('button', { name: 'Khoảng sau', exact: true }).click();
      const rangeUrl = new URL((await rangeRequest).url());
      expect((new Date(rangeUrl.searchParams.get('to')) - new Date(rangeUrl.searchParams.get('from'))) / 86400000).toBe(
        29,
      );
      await calendar.evaluate((element) => {
        element.scrollLeft = 500;
        element.scrollTop = 100;
      });
      const pinned = await calendar.evaluate((element) => {
        const viewport = element.getBoundingClientRect();
        const header = element.firstElementChild.firstElementChild.getBoundingClientRect();
        const room = element
          .querySelector('[data-tape-row]:not([data-tape-row^="section-"])')
          .firstElementChild.getBoundingClientRect();
        const group = element.querySelector('[data-tape-row^="section-"]').firstElementChild.getBoundingClientRect();
        return {
          header: Math.abs(header.top - viewport.top) < 3,
          room: Math.abs(room.left - viewport.left) < 3,
          group: Math.abs(group.left - viewport.left) < 3,
        };
      });
      expect(pinned).toEqual({ header: true, room: true, group: true });
      await selectDays(7);
      await page.getByRole('button', { name: 'Hôm nay', exact: true }).click();
      await calendar.evaluate((element) => {
        element.scrollLeft = 0;
        element.scrollTop = 0;
      });
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 1280, height: 720 },
        { width: 1024, height: 768 },
      ]) {
        await page.setViewportSize(viewport);
        await page.getByRole('button', { name: 'Lịch phòng', exact: true }).scrollIntoViewIfNeeded();
        const canvas = await calendar.boundingBox();
        expect(canvas.y).toBeLessThan(250);
        expect(canvas.height).toBeGreaterThanOrEqual(viewport.height * 0.6);
        await page.screenshot({
          path: resolve(directory, `booking-calendar-100-${viewport.width}.png`),
          animations: 'disabled',
        });
        expect(
          await page.evaluate(
            () => globalThis.document.documentElement.scrollWidth > globalThis.document.documentElement.clientWidth,
          ),
        ).toBe(false);
      }
      const touch = await page.context().newCDPSession(page);
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      for (const viewport of [
        { width: 360, height: 800 },
        { width: 412, height: 915 },
      ]) {
        await page.setViewportSize(viewport);
        await page.getByRole('button', { name: 'Bộ lọc', exact: true }).waitFor();
        await unassignedIndicator.waitFor();
        expect((await unassignedIndicator.innerText()).trim()).toBe('1');
        await calendar.evaluate((element) => {
          element.scrollTop = 0;
          element.scrollLeft = 0;
        });
        const canvas = await calendar.boundingBox();
        expect(canvas.y).toBeLessThan(200);
        expect(canvas.width).toBeGreaterThan(viewport.width - 24);
        expect(canvas.height).toBeGreaterThan(viewport.height * 0.65);
        expect(await page.locator('main').evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        expect(
          await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        ).toBe(true);
        expect(
          await calendar.locator('[data-tape-row="r101"] > :first-child').evaluate((element) => element.clientWidth),
        ).toBeLessThanOrEqual(72);
        await page.screenshot({
          path: resolve(directory, `booking-calendar-android-${viewport.width}.png`),
          animations: 'disabled',
        });
        await page.getByRole('button', { name: 'Bộ lọc', exact: true }).click();
        const filters = page.getByRole('dialog', { name: 'Bộ lọc', exact: true });
        expect(await filters.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        await selectDays(14);
        await filters.getByRole('textbox').fill('do thanh ha');
        await filters.getByRole('button', { name: 'Đóng', exact: true }).click();
        await page.getByText('1 / 100 phòng', { exact: true }).waitFor();
        await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click();
        await page.getByText('100 / 100 phòng', { exact: true }).waitFor();
        await page.getByRole('button', { name: 'Tạo đặt phòng', exact: true }).click();
        await page.getByRole('dialog').waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
        await page.getByRole('button', { name: 'BK26-0010', exact: true }).waitFor();
        await page.mouse.move(0, 0);
        await page.screenshot({
          path: resolve(directory, `booking-list-${viewport.width}.png`),
          animations: 'disabled',
        });
        await page.getByRole('button', { name: 'Lịch phòng', exact: true }).click();
        // A real touch gesture must pan the canvas, not the document.
        const point = { x: canvas.x + canvas.width - 24, y: canvas.y + 200 };
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
        for (let step = 1; step <= 8; step++) {
          await touch.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: point.x - step * 20, y: point.y - step * 10 }],
          });
        }
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForFunction(
          () => globalThis.document.querySelector('[aria-label^="Lịch phòng từ "]').scrollLeft > 50,
        );
      }
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.getByRole('button', { name: 'Mở rộng lịch', exact: true }).click();
      await page.waitForFunction(() => !!globalThis.document.fullscreenElement);
      await page.getByRole('button', { name: /^Khoảng ngày trên lịch:/ }).click();
      await page.getByRole('dialog', { name: 'Khoảng ngày trên lịch', exact: true }).waitFor();
      await page.keyboard.press('Escape');
      expect(await page.getByRole('dialog', { name: 'Khoảng ngày trên lịch', exact: true }).count()).toBe(0);
      await page.screenshot({ path: resolve(directory, 'booking-calendar-fullscreen.png'), animations: 'disabled' });
      await page.getByRole('button', { name: 'Thu nhỏ lịch', exact: true }).click();
      await page.waitForFunction(() => !globalThis.document.fullscreenElement);
      await calendar.focus();
      await page.keyboard.press('PageDown');
      await page.waitForFunction(
        () => globalThis.document.querySelector('[aria-label^="Lịch phòng từ "]').scrollTop > 0,
      );
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByRole('button', { name: 'BK26-0010', exact: true }).waitFor();
      await page.mouse.move(0, 0);
      await page.screenshot({ path: resolve(directory, 'booking-list.png'), animations: 'disabled' });
      const listSearch = page.getByRole('textbox', { name: 'Tìm mã đặt phòng hoặc tên khách', exact: true });
      await listSearch.fill('Lê Văn Tâm');
      await page.getByRole('button', { name: 'Lịch phòng', exact: true }).click();
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      expect(await listSearch.inputValue()).toBe('Lê Văn Tâm');
      expect(await page.getByText('Chưa thể hoàn tất thao tác. Vui lòng thử lại.', { exact: true }).count()).toBe(0);
      expect(errors).toEqual([]);
    } catch (error) {
      const page = browser?.contexts()[0]?.pages()[0];
      if (page) {
        await mkdir(resolve('test-results/tape-chart-browser'), { recursive: true });
        await page.screenshot({ path: resolve('test-results/tape-chart-browser/failure.png') });
      }
      throw error;
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);
