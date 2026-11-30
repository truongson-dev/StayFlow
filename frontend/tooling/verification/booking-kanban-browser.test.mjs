import { cleanupAll } from './cleanup.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';
import { recordClientReports } from './client-reports.mjs';
import { createProcessStepFixture } from './process-step-fixture.mjs';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';

it.runIf(process.env.FE_BOOKING_KANBAN_BROWSER_TEST === '1')(
  'shares a responsive Kanban with guarded booking drops, confirmations, pagination and checkout workflow',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser, page;
    const directory = resolve('test-results/booking-kanban-browser');
    await mkdir(directory, { recursive: true });
    try {
      browser = await chromium.launch(browserOptions());
      page = await browser.newPage({ viewport: { width: 1720, height: 1000 }, locale: 'vi-VN' });
      await page.clock.install();
      const errors = [],
        unexpected = [],
        writes = [],
        pages = [];
      // The checkout dialog reports its moments to the BPMN case endpoints, as the backend answers them.
      const processSteps = createProcessStepFixture({ now: new Date().toISOString() });
      page.on('pageerror', (error) => errors.push(error.message));
      const now = new Date().toISOString(),
        later = new Date(Date.now() + 86400000 * 3).toISOString();
      let pmsProfileId = 'StayFlow';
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
        name: 'Trần Minh Thư',
        accommodationName: null,
        roomCode: null,
        roleCodes: ['receptionist'],
        permissionCodes: [
          'property.accommodation.read',
          'property.room_type.read',
          'booking.booking.read',
          'booking.booking.create',
          'booking.booking.update',
          'booking.booking.cancel',
          'booking.stay.check_in',
          'booking.stay.check_out',
          'task.task.complete',
        ],
      };
      const names = [
        'Nguyễn Ngọc My',
        'Trần Thanh Sơn',
        'Đặng Văn Khoa',
        'Huỳnh Ngọc Lan',
        'Trần Xuân Kiên',
        'Lim Seung-woo',
        'Nguyễn Bảo Diệp',
        'Đỗ Thanh Hà',
        'Kato Ren',
        'Phan Trọng Thịnh',
        'Ngô Gia Hậu',
        'Dương Kim Hà',
        'Nguyễn Hoàng Dũng',
        'Nguyễn Thị Bích Nhung',
      ];
      const rows = Array.from({ length: 106 }, (_, i) => ({
        id: `b-${i}`,
        code: `BK26-${String(i + 1).padStart(4, '0')}`,
        status:
          i < 3
            ? 'HOLD'
            : i < 7
              ? 'CONFIRMED'
              : i < 11
                ? 'CHECKED_IN'
                : i < 14
                  ? 'CHECKED_OUT'
                  : i === 14
                    ? 'CANCELLED'
                    : i === 15
                      ? 'NO_SHOW'
                      : 'CONFIRMED',
        source: i % 3 === 0 ? 'BOOKING_COM' : 'DIRECT',
        bookerGuestId: `g-${i}`,
        bookerName: names[i] ?? `Khách ${i}`,
        checkIn: now,
        checkOut: later,
        holdExpiresAt: i < 3 ? new Date(Date.now() + 18 * 60000).toISOString() : null,
        roomCount: 1,
        roomCodes: [String(101 + i)],
        pendingRoomCount: i < 7 ? 1 : 0,
        roomsTotal: null,
        voucherCode: null,
        version: 1,
        createdAt: now,
      }));
      // API creation order differs from arrival order, including a booking on the second page.
      for (const booking of rows) {
        if (booking.status === 'CONFIRMED') booking.checkIn = new Date(Date.now() + 2 * 86400000).toISOString();
      }
      rows[3].checkIn = new Date(Date.now() + 2 * 3600000).toISOString();
      rows[4].checkIn = new Date(Date.now() + 3600000).toISOString();
      rows[105].checkIn = new Date(Date.now() + 30 * 60000).toISOString();
      let workflow = null,
        stale = false,
        failConfirm = false,
        failCollection = false,
        delayCollection = false;
      const detail = (row) => ({
        ...row,
        accommodationId: 'hotel',
        booker: { guestId: row.bookerGuestId, fullName: row.bookerName, erased: false },
        note: null,
        cancelReason: null,
        confirmedAt: now,
        checkedInAt: row.status === 'CHECKED_IN' ? now : null,
        checkedOutAt: row.status === 'CHECKED_OUT' ? now : null,
        cancelledAt: null,
        noShowAt: null,
        createdBy: { type: 'STAFF', id: 'staff' },
        updatedAt: now,
        folio: null,
        rooms: [
          {
            id: `room-${row.id}`,
            roomTypeId: 'deluxe',
            roomId: `r-${row.id}`,
            roomCode: row.roomCodes[0],
            ratePlan: 'DAY',
            baseAmount: null,
            roomTotal: null,
            status: row.status === 'CHECKED_IN' ? 'IN_HOUSE' : row.status === 'CHECKED_OUT' ? 'CHECKED_OUT' : 'PENDING',
            reservationId: null,
            checkedInAt: null,
            checkedOutAt: null,
            occupants: [],
          },
        ],
      });
      await page.route('**/api/**', async (route) => {
        const url = new URL(route.request().url()),
          path = url.pathname,
          method = route.request().method();
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        if (path.endsWith('/refresh')) return json(session);
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path.endsWith('/work-shifts/current')) return json(staffDutyFixture(identity, now, later));
        if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
        if (path === '/api/property/accommodations/hotel')
          return json({
            id: 'hotel',
            ownerId: 'owner',
            name: 'Sông Hàn Boutique',
            code: 'SONGHAN',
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
        if (path.endsWith('/room-types')) return json({ items: [], page: 0, size: 100, hasNext: false });
        if (path.endsWith('/unassigned-rooms')) return json({ total: 0, items: [] });
        if (path.endsWith('/tape-chart'))
          return json({
            from: url.searchParams.get('from'),
            to: url.searchParams.get('to'),
            rooms: [],
            unassigned: [],
          });
        if (path.endsWith('/bookings')) {
          if (delayCollection) await new Promise((resolve) => setTimeout(resolve, 800));
          if (failCollection) return json({ code: 'INTERNAL_ERROR' }, 500);
          const n = Number(url.searchParams.get('page')),
            size = Number(url.searchParams.get('size'));
          pages.push(n);
          const source = url.searchParams.get('source');
          const filtered = rows.filter((row) => !source || row.source === source);
          return json({
            items: filtered.slice(n * size, (n + 1) * size),
            page: n,
            size,
            hasNext: (n + 1) * size < filtered.length,
          });
        }
        const matched = path.match(/\/bookings\/(b-\d+)(.*)$/);
        if (matched) {
          const row = rows.find((item) => item.id === matched[1]),
            action = matched[2];
          if (!action) return json(detail(stale && row.id === 'b-1' ? { ...row, status: 'CANCELLED' } : row));
          if (method === 'POST') writes.push(action);
          if (action === '/confirm') {
            if (failConfirm) return json({ code: 'BOOKING_INVALID_STATE', message: 'Changed' }, 409);
            row.status = 'CONFIRMED';
            return json(detail(row));
          }
          if (action === '/cancel') {
            expect(route.request().postDataJSON().reason).toBe('Khách đổi lịch');
            row.status = 'CANCELLED';
            return json(detail(row));
          }
          if (action.startsWith('/checkout')) {
            const step = action.split('/')[2];
            // The desk's inspection choice starts the checkout itself, with no body (no task until it sends).
            if (step === 'inspection-requested' || step === 'inspection-skipped') {
              expect(route.request().postData()).toBeNull();
              const sent = step === 'inspection-requested';
              workflow = {
                id: 'flow-1',
                triggerSource: 'STAFF',
                initiatedAt: now,
                inspectionRequired: sent,
                inspectionTaskIds: sent ? ['inspection-1'] : [],
                ...(sent ? {} : { inspectionSkippedAt: now }),
              };
            }
            if (step === 'charges') {
              expect(route.request().postDataJSON().lines).toEqual([]);
              workflow.chargesRecordedAt = now;
            }
            if (step === 'key-returned') workflow.keyReturnedAt = now;
            if (step === 'finalize') {
              workflow.finalizedAt = now;
              row.status = 'CHECKED_OUT';
            }
            return json({
              bookingId: row.id,
              bookingStatus: row.status,
              checkout: workflow,
              settled: true,
              folio: null,
            });
          }
        }
        if (await processSteps.answerRoute(route)) return;
        unexpected.push(path);
        return json({ code: 'FIXTURE_NOT_FOUND' }, 404);
      });
      const reports = await recordClientReports(page);
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/hotel/bookings`);
      await page.getByRole('button', { name: 'Kanban', exact: true }).click();
      expect(await page.getByRole('group', { name: 'Chế độ xem đặt phòng' }).innerText()).toBe('');
      // Reusable frame density must not depend on the Console shell's CSS class.
      const toolbarControls = [
        page.getByRole('button', { name: 'Kanban', exact: true }),
        page.getByRole('button', { name: 'Tạo đặt phòng', exact: true }),
        page.getByRole('textbox', { name: 'Tìm phòng, khách, mã đặt phòng', exact: true }),
      ];
      const originalHeights = await Promise.all(
        toolbarControls.map(async (control) => (await control.boundingBox()).height),
      );
      const shellClass = await page.getByRole('main').evaluate((element) => {
        const original = element.className;
        element.className = '';
        return original;
      });
      try {
        expect(await Promise.all(toolbarControls.map(async (control) => (await control.boundingBox()).height))).toEqual(
          originalHeights,
        );
      } finally {
        await page.getByRole('main').evaluate((element, original) => {
          element.className = original;
        }, shellClass);
      }

      const column = (status) => page.locator(`[data-kanban-column="${status}"]`);
      const card = (id) => page.locator(`[data-kanban-column] [data-kanban-card="${id}"]`);
      await card('b-105').waitFor();
      expect(pages).toContain(1);
      expect(await column('CONFIRMED').locator('article').count()).toBe(94);
      expect(
        await column('CONFIRMED')
          .locator('[data-kanban-card]')
          .evaluateAll((cards) => cards.slice(0, 3).map((element) => element.getAttribute('data-kanban-card'))),
      ).toEqual(['b-105', 'b-4', 'b-3']);
      const move = async (id, target, release = true, from = 'body') => {
        const booking = rows.find((row) => row.id === id);
        const handle =
          from === 'title'
            ? card(id).getByRole('button', { name: booking.bookerName, exact: true })
            : from === 'padding'
              ? card(id)
              : card(id).getByText(booking.roomCodes[0], { exact: true });
        await handle.scrollIntoViewIfNeeded();
        const a = await handle.boundingBox(),
          b = await column(target).boundingBox();
        await page.mouse.move(from === 'padding' ? a.x + a.width - 5 : a.x + a.width / 2, a.y + a.height / 2);
        await page.mouse.down();
        await page.mouse.move(b.x + b.width / 2, b.y + 100, { steps: 20 });
        if (release) await page.mouse.up();
      };
      // Valid drop opens a confirmation; cancelled, invalid and interrupted drops never write.
      await move('b-0', 'CONFIRMED', false);
      await column('CONFIRMED').getByText('Thả để xác nhận đặt phòng').waitFor();
      expect(
        await page
          .locator('[aria-hidden="true"][inert] [data-kanban-card="b-0"]')
          .evaluate((element) => globalThis.getComputedStyle(element).fontFamily),
      ).toBe(await card('b-0').evaluate((element) => globalThis.getComputedStyle(element).fontFamily));
      await page.screenshot({ path: resolve(directory, 'booking-kanban-drag-desktop.png') });
      // A background refresh must not remove the captured drag handle or cancel a valid drag.
      delayCollection = true;
      const collectionRead = page.waitForRequest((request) => new URL(request.url()).pathname.endsWith('/bookings'));
      await page.clock.fastForward(31_000);
      await collectionRead;
      await page.getByText('Đang cập nhật…', { exact: true }).waitFor();
      expect(await card('b-0').getAttribute('data-lifted')).toBe('true');
      await page.keyboard.press('Escape');
      await page.mouse.up();
      delayCollection = false;
      expect(writes).toEqual([]);
      // Dragging the clickable title must not open details, even after an invalid drop.
      await move('b-0', 'CHECKED_OUT', true, 'title');
      expect(writes).toEqual([]);
      expect(await page.getByRole('dialog').count()).toBe(0);
      await move('b-0', 'CONFIRMED', true, 'padding');
      let dialog = page.getByRole('dialog', { name: 'Xác nhận đặt phòng', exact: true });
      await dialog.waitFor();
      expect(writes).toEqual([]);
      expect(await column('HOLD').locator('[data-kanban-card="b-0"]').count()).toBe(1);
      await dialog.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await move('b-0', 'CONFIRMED');
      failConfirm = true;
      await dialog.getByRole('button', { name: 'Xác nhận đặt phòng', exact: true }).click();
      await page.waitForFunction(() => !!globalThis.document.querySelector('[data-toast-layer]')?.textContent);
      expect(await column('HOLD').locator('[data-kanban-card="b-0"]').count()).toBe(1);
      failConfirm = false;
      await dialog.getByRole('button', { name: 'Xác nhận đặt phòng', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      await column('CONFIRMED').locator('[data-kanban-card="b-0"]').waitFor();
      expect(writes).toEqual(['/confirm', '/confirm']);
      // A different operator changes the booking between collection and dialog reads.
      stale = true;
      await move('b-1', 'CONFIRMED');
      await dialog.getByText('Đặt phòng đã thay đổi hoặc bạn không có quyền thực hiện thao tác này.').waitFor();
      expect(await dialog.getByRole('button', { name: 'Xác nhận đặt phòng', exact: true }).isDisabled()).toBe(true);
      await dialog.getByRole('button', { name: 'Quay lại', exact: true }).click();
      stale = false;
      // Cancellation through the accessible menu still requires a reason, and keeps the card until success.
      await card('b-2')
        .getByRole('button', { name: /^Thao tác / })
        .click();
      await page.getByRole('menuitem', { name: 'Hủy đặt phòng', exact: true }).click();
      dialog = page.getByRole('dialog', { name: 'Hủy đặt phòng', exact: true });
      // D1: confirming without a reason explains it on the field and cancels nothing.
      await dialog.getByRole('button', { name: 'Xác nhận hủy' }).click();
      await dialog.getByText('Nhập lý do hủy đặt phòng.', { exact: true }).waitFor();
      expect(writes).toEqual(['/confirm', '/confirm']);
      await dialog.getByRole('textbox', { name: 'Lý do hủy' }).fill('Khách đổi lịch');
      await dialog.getByRole('button', { name: 'Xác nhận hủy' }).click();
      await dialog.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Mở Đã hủy', exact: true }).click();
      await column('CANCELLED').locator('[data-kanban-card="b-2"]').waitFor();
      await page.getByRole('button', { name: 'Thu gọn Đã hủy', exact: true }).click();
      // Booking-owned checkout uses Booking permissions, even in native PMS without Reservation read.
      await move('b-7', 'CHECKED_OUT');
      dialog = page.getByRole('dialog', { name: 'Trả phòng', exact: true });
      await dialog.getByRole('button', { name: 'Gửi kiểm phòng', exact: true }).waitFor();
      await dialog.getByRole('button', { name: 'Bỏ qua', exact: true }).waitFor();
      expect(writes.filter((path) => path.startsWith('/checkout'))).toEqual([]);
      expect(identity.permissionCodes).not.toContain('reservation.reservation.read');
      expect(await column('CHECKED_IN').locator('[data-kanban-card="b-7"]').count()).toBe(1);
      await dialog.getByRole('button', { name: 'Để sau', exact: true }).click();
      // Known external PMS uses the same Booking workflow. Opening either entry never writes.
      pmsProfileId = 'EXTERNAL';
      await page.reload();
      await page.getByRole('button', { name: 'Kanban', exact: true }).click();
      await card('b-7').waitFor();
      await move('b-7', 'CHECKED_OUT');
      dialog = page.getByRole('dialog', { name: 'Trả phòng', exact: true });
      await dialog.getByRole('button', { name: 'Gửi kiểm phòng', exact: true }).waitFor();
      expect(writes.filter((path) => path.startsWith('/checkout'))).toEqual([]);
      // The inspection never blocks: sending waits for housekeeping, and skipping goes on to the fees while it waits.
      await dialog.getByRole('button', { name: 'Gửi kiểm phòng', exact: true }).click();
      await dialog.getByText('Bỏ qua sẽ hủy việc kiểm phòng đang chờ và chuyển sang phí phát sinh.').waitFor();
      expect(await dialog.getByRole('button', { name: 'Gửi kiểm phòng', exact: true }).count()).toBe(0);
      // Only the in-flight send holds the button (no double press); it frees once that request settles.
      await expect.poll(() => dialog.getByRole('button', { name: 'Bỏ qua', exact: true }).isDisabled()).toBe(false);
      await dialog.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      // Check-out permission alone cannot post fees; granting adjustment explicitly enables that step.
      await dialog.getByRole('button', { name: 'Lưu phí và tiếp tục', exact: true }).waitFor();
      expect(await dialog.getByRole('button', { name: 'Lưu phí và tiếp tục', exact: true }).isDisabled()).toBe(true);
      expect(writes.filter((path) => path.startsWith('/checkout'))).toEqual([
        '/checkout/inspection-requested',
        '/checkout/inspection-skipped',
      ]);
      identity.permissionCodes.push('billing.folio.adjust');
      await page.reload();
      await page.getByRole('button', { name: 'Kanban', exact: true }).click();
      await card('b-7').waitFor();
      await move('b-7', 'CHECKED_OUT');
      dialog = page.getByRole('dialog', { name: 'Trả phòng', exact: true });
      await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await dialog.getByRole('radio', { name: 'Không có phí', exact: true }).click();
      await dialog.getByRole('button', { name: 'Lưu phí và tiếp tục', exact: true }).click();
      // D1: completing before the key is back asks for it and checks nobody out.
      await dialog.getByRole('button', { name: 'Hoàn tất trả phòng', exact: true }).click();
      await dialog.getByText('Xác nhận đã nhận lại chìa khóa để hoàn tất.', { exact: true }).waitFor();
      await dialog.getByRole('checkbox', { name: 'Đã nhận lại chìa khóa', exact: true }).check();
      expect(await column('CHECKED_IN').locator('[data-kanban-card="b-7"]').count()).toBe(1);
      await dialog.getByRole('button', { name: 'Hoàn tất trả phòng', exact: true }).click();
      await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
      await column('CHECKED_OUT').locator('[data-kanban-card="b-7"]').waitFor();
      expect(writes.filter((path) => path.startsWith('/checkout'))).toEqual([
        '/checkout/inspection-requested',
        '/checkout/inspection-skipped',
        '/checkout/charges',
        '/checkout/key-returned',
        '/checkout/finalize',
      ]);
      // The dialog reported its moments, never what the desk saved: one case for the room, opened as the booking's
      // checkout, then each step as it was shown or ticked (the fee step twice: the reload opened the dialog afresh).
      expect(processSteps.cases.map(({ processId, subject }) => ({ processId, subject }))).toEqual([
        { processId: 'Process_Checkout', subject: { type: 'BOOKING_ROOM', id: 'room-b-7' } },
      ]);
      expect(processSteps.steps.map(({ elementId, lifecycle }) => `${elementId}:${lifecycle}`)).toEqual([
        'Task_ReceptionInitiate:START',
        'Task_SummarizeCharges:START',
        'Task_SummarizeCharges:START',
        'Task_PrintInvoiceConfirm:START',
        'Task_ReturnKey:START',
        'Task_ReturnKey:COMPLETE',
        'Task_FinalizeCheckout:START',
      ]);
      await page.screenshot({ path: resolve(directory, 'booking-kanban-desktop.png') });
      // Grouping by source is a view, never a source-changing operation.
      await page.getByRole('combobox', { name: 'Nhóm đặt phòng' }).click();
      await page.getByRole('option', { name: 'Nhóm: Nguồn đặt', exact: true }).click();
      await column('DIRECT').waitFor();
      await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await page.getByRole('table').waitFor();
      expect(await page.locator('[data-workspace-panel]:visible').count()).toBe(1);
      expect(await page.getByRole('button', { name: /^Kéo / }).count()).toBe(0);
      await page.getByRole('button', { name: 'Kanban', exact: true }).click();
      await column('DIRECT').waitFor();
      expect(await page.locator('[data-workspace-panel]:visible').count()).toBe(1);
      expect(await page.getByRole('button', { name: /^Kéo / }).count()).toBe(0);
      await page.getByRole('combobox', { name: 'Nhóm đặt phòng' }).click();
      await page.getByRole('option', { name: 'Nhóm: Trạng thái', exact: true }).click();
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 844 });
        await page.waitForFunction(() => {
          const sidebar = globalThis.document.querySelector('aside[aria-hidden="true"]');
          return sidebar && sidebar.getBoundingClientRect().right <= 1;
        });
        expect(
          await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth + 1),
        ).toBe(true);
        expect((await column('HOLD').boundingBox()).width).toBeGreaterThan(270);
        await page.screenshot({ path: resolve(directory, `booking-kanban-mobile-${width}.png`) });
      }
      // Mobile has the same operations through a tappable menu, no forced dragging.
      await card('b-1')
        .getByRole('button', { name: /^Thao tác / })
        .click();
      await page.getByRole('menuitem', { name: 'Xác nhận đặt phòng', exact: true }).click();
      await page.getByRole('dialog', { name: 'Xác nhận đặt phòng', exact: true }).waitFor();
      await page.keyboard.press('Escape');
      // Chromium touch events exercise the pointer-capture path, not just mouse emulation at a narrow width.
      const touch = await page.context().newCDPSession(page);
      // A swipe on card content stays a native scroll gesture, not a drag.
      const body = await card('b-1').getByText('102', { exact: true }).boundingBox();
      const bodyX = body.x + body.width / 2,
        bodyY = body.y + body.height / 2;
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: bodyX, y: bodyY }],
      });
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: bodyX, y: bodyY - 40 }],
      });
      expect(await card('b-1').getAttribute('data-lifted')).toBe('false');
      expect(await page.locator('[aria-hidden="true"][inert] [data-kanban-card]').count()).toBe(0);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      const handle = card('b-1').getByRole('button', { name: /^Kéo / });
      await handle.scrollIntoViewIfNeeded();
      const grip = await handle.boundingBox();
      const x = grip.x + grip.width / 2,
        y = grip.y + grip.height / 2;
      const writesBeforeTouch = writes.length;
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= 12; step++) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: x + ((340 - x) * step) / 12, y }],
        });
      }
      await column('CONFIRMED').getByText('Thả để xác nhận đặt phòng').waitFor();
      await page.screenshot({ path: resolve(directory, 'booking-kanban-touch-drag.png') });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.getByRole('dialog', { name: 'Xác nhận đặt phòng', exact: true }).waitFor();
      expect(writes.length).toBe(writesBeforeTouch);
      await page.keyboard.press('Escape');
      await touch.detach();
      await page.getByRole('button', { name: 'Bộ lọc Kanban' }).click();
      const filters = page.getByRole('dialog', { name: 'Bộ lọc Kanban' });
      await filters.getByRole('textbox', { name: 'Tìm phòng, khách, mã đặt phòng' }).fill('206');
      await page.keyboard.press('Escape');
      await card('b-105').waitFor();
      expect(await page.locator('[data-kanban-column] article').count()).toBe(1);
      // Reset includes search; changing views after a failed refresh preserves the cached board.
      await page.getByRole('button', { name: 'Bộ lọc Kanban' }).click();
      await page.getByRole('dialog', { name: 'Bộ lọc Kanban' }).getByRole('button', { name: 'Đặt lại bộ lọc' }).click();
      expect(
        await page
          .getByRole('dialog', { name: 'Bộ lọc Kanban' })
          .getByRole('textbox', { name: 'Tìm phòng, khách, mã đặt phòng' })
          .inputValue(),
      ).toBe('');
      await page.keyboard.press('Escape');
      expect(await page.locator('[data-kanban-column] article').count()).toBe(103);
      failCollection = true;
      await page.clock.fastForward(31_000);
      await page
        .getByText('Chưa cập nhật được đặt phòng. Đang hiển thị dữ liệu đã tải trước đó.', { exact: true })
        .waitFor();
      expect(await card('b-105').count()).toBe(1);
      // The refused refresh is the one failure the app counts.
      await expect.poll(() => reports).toEqual(['api_5xx']);
      failCollection = false;
      await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
      await page
        .getByText('Chưa cập nhật được đặt phòng. Đang hiển thị dữ liệu đã tải trước đó.', { exact: true })
        .waitFor({ state: 'hidden' });
      // Capture the approved composition with a balanced synthetic dataset at the reference image dimensions.
      await page.clock.setSystemTime(new Date());
      rows.splice(19);
      const displayNames = [
        'Nguyễn Ngọc My',
        'Trần Thanh Sơn',
        'Đặng Văn Khoa',
        'Nguyễn Hoàng Dũng',
        'Huỳnh Ngọc Lan',
        'Trần Xuân Kiên',
        'Lim Seung-woo',
        'Nguyễn Bảo Diệp',
        'Ngô Gia Hậu',
        'Đỗ Thanh Hà',
        'Kato Ren',
        'Phan Trọng Thịnh',
        'Ngô Gia Hậu',
        'Dương Kim Hà',
        'Nguyễn Hoàng Dũng',
        'Nguyễn Thị Bích Nhung',
      ];
      rows.forEach((row, index) => {
        row.status =
          index < 4
            ? 'HOLD'
            : index < 9
              ? 'CONFIRMED'
              : index < 13
                ? 'CHECKED_IN'
                : index < 16
                  ? 'CHECKED_OUT'
                  : index < 18
                    ? 'CANCELLED'
                    : 'NO_SHOW';
        row.bookerName = displayNames[index] ?? `Khách ${index}`;
        row.pendingRoomCount = row.status === 'CHECKED_IN' ? 0 : 1;
        row.holdExpiresAt = index === 0 ? new Date(Date.now() + 18 * 60000).toISOString() : null;
        row.roomCodes = index === 9 ? ['101', '104', '107', '108'] : [String(101 + index)];
        row.roomCount = row.roomCodes.length;
      });
      await page.setViewportSize({ width: 1605, height: 980 });
      // The layout below includes the create action, which only StayFlow PMS offers.
      pmsProfileId = 'StayFlow';
      await page.reload();
      await page.getByRole('button', { name: 'Kanban', exact: true }).click();
      await column('HOLD').locator('[data-kanban-card="b-0"]').waitFor();
      await page.getByText('19 đặt phòng', { exact: true }).waitFor();
      await page.mouse.move(0, 0);
      await page.screenshot({ path: resolve(directory, 'booking-kanban-refined-desktop.png') });
      await move('b-0', 'CONFIRMED', false);
      await column('CONFIRMED').getByText('Thả để xác nhận đặt phòng').waitFor();
      await page.screenshot({ path: resolve(directory, 'booking-kanban-refined-drag.png') });
      await page.keyboard.press('Escape');
      await page.mouse.up();
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 844 });
        await page.waitForFunction(
          () => globalThis.document.querySelector('aside[aria-hidden="true"]')?.getBoundingClientRect().right <= 1,
        );
        await page.getByRole('button', { name: 'Xem cột Đang ở', exact: true }).click();
        await expect.poll(async () => Math.round((await column('CHECKED_IN').boundingBox()).x)).toBe(8);
        await page.getByRole('button', { name: 'Xem cột Giữ chỗ', exact: true }).click();
        await expect.poll(async () => Math.round((await column('HOLD').boundingBox()).x)).toBe(8);
        expect(await page.getByRole('button', { name: 'Tạo đặt phòng', exact: true }).innerText()).toContain(
          'Tạo đặt phòng',
        );
        expect(
          await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth + 1),
        ).toBe(true);
        await page.screenshot({ path: resolve(directory, `booking-kanban-refined-mobile-${width}.png`) });
      }
      expect(errors).toEqual([]);
      expect(unexpected).toEqual([]);
    } catch (error) {
      await page?.screenshot({ path: resolve(directory, 'failure.png'), fullPage: true }).catch(() => {});
      throw error;
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);
