import { listenExtensionFixture } from './socket-relay.mjs';
import { appUpdateFixture } from './app-update-fixture.mjs';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { staffAccessFixture, staffDutyFixture } from './staff-duty-fixture.mjs';

it.runIf(process.env.FE_CHECKIN_EXTENSION_BROWSER_TEST === '1')(
  'opens a view-only stay detail with every admitted guest and restricts reception task detail to viewing and assignment',
  async () => {
    const origin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;
    const now = new Date().toISOString();
    const later = new Date(Date.now() + 86400000).toISOString();
    const identity = {
      type: 'STAFF',
      id: 'desk',
      accommodationId: 'hotel',
      email: 'desk@example.test',
      name: 'Minh Thu',
      accommodationName: null,
      roomCode: null,
      roleCodes: ['receptionist'],
      permissionCodes: [
        'property.accommodation.read',
        'property.room.read',
        'property.floor.read',
        'property.room_type.read',
        'property.room_status.read',
        'reservation.reservation.read',
        'guest.identity.read',
        'guest.checkin_group.read',
        'booking.stay.check_in',
        'task.task.read',
        'task.task.create',
        'task.task.assign',
        'staff.account.read',
        // Even warm broad grants must not expose execution/media mutation buttons in the reception detail.
        'task.task.complete',
        'task.task.cancel',
        'task.task.claim',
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
    const rooms = ['101', '102', '103', '104'].map((code, index) => ({
      id: `room-${code}`,
      accommodationId: 'hotel',
      code,
      name: null,
      roomTypeId: 'type',
      floorId: 'floor',
      roomStatusId: ['occupied', 'ready', 'dirty', 'maintenance'][index],
      isActive: true,
      description: null,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    }));
    const type = {
      id: 'type',
      accommodationId: 'hotel',
      code: 'DELUXE',
      name: 'Deluxe hướng phố',
      standardAdult: 2,
      standardChildren: 1,
      maxAdult: 3,
      maxChildren: 2,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const floor = {
      id: 'floor',
      accommodationId: 'hotel',
      code: 'F1',
      name: 'Tầng 1',
      sortOrder: 1,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const statuses = ['READY', 'OCCUPIED', 'DIRTY', 'MAINTENANCE'].map((code) => ({
      id: code.toLowerCase(),
      accommodationId: 'hotel',
      code,
      name: { READY: 'Sẵn sàng', OCCUPIED: 'Đang có khách', DIRTY: 'Cần dọn', MAINTENANCE: 'Bảo trì' }[code],
      isActive: true,
      description: null,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    }));
    const occupants = [
      {
        identityId: 'primary',
        guestId: 'guest1',
        fullName: 'Nguyễn Minh Anh',
        isPrimary: true,
        ageGroup: 'ADULT',
        erased: false,
      },
      {
        identityId: 'companion',
        guestId: 'guest2',
        fullName: 'Trần Lan',
        isPrimary: false,
        ageGroup: 'ADULT',
        erased: false,
      },
      { identityId: 'child', guestId: null, fullName: 'Nguyễn An', isPrimary: false, ageGroup: 'CHILD', erased: false },
    ];
    const stay = {
      id: 'stay',
      code: 'ABCD1234',
      nativePms: true,
      timeZone: 'Asia/Ho_Chi_Minh',
      bookingId: null,
      status: 'IN_HOUSE',
      roomId: 'room-101',
      roomCode: '101',
      roomTypeId: 'type',
      roomTypeName: type.name,
      ratePlan: 'DAY',
      checkIn: now,
      checkOut: later,
      checkedOutAt: null,
      overdue: false,
      occupants,
      price: null,
    };
    let task = {
      id: 'task',
      accommodationId: 'hotel',
      roomId: 'room-101',
      reservationId: null,
      category: 'maintenance',
      content: 'Kiểm tra điều hòa phòng 101 không làm mát',
      status: 'escalated_to_reception',
      createdByStaffId: 'desk',
      origin: 'manual',
      canClaim: false,
      ownerStaffId: null,
      createdAt: now,
      updatedAt: now,
    };
    const worker = {
      id: 'worker',
      accommodationId: 'hotel',
      email: 'worker@example.test',
      name: 'Lê Thị Hạnh',
      phone: null,
      active: true,
      roleCodes: ['housekeeper'],
      onDuty: true,
      createdAt: now,
      updatedAt: now,
    };
    const photo = await readFile(resolve('app/console/public/landing-page/team/canhodichvu.jpg'));
    const attachments = [
      {
        id: 'photo1',
        purpose: 'request',
        filename: 'phong-101.jpg',
        mediaType: 'image/jpeg',
        sizeBytes: photo.length,
        uploadedAt: now,
      },
      {
        id: 'video',
        purpose: 'request',
        filename: 'kiem-tra.mp4',
        mediaType: 'video/mp4',
        sizeBytes: 64,
        uploadedAt: now,
      },
      {
        id: 'evidence',
        purpose: 'evidence',
        filename: 'bang-chung.jpg',
        mediaType: 'image/jpeg',
        sizeBytes: photo.length,
        uploadedAt: now,
      },
    ];
    const activity = [
      {
        id: 'routing',
        actorStaffId: null,
        actorReservationId: null,
        action: 'escalated',
        details: {},
        routingReason: 'overdue_unclaimed',
        routingThresholdMinutes: 17,
        occurredAt: now,
      },
      {
        id: 'created',
        actorStaffId: 'desk',
        actorReservationId: null,
        action: 'created',
        details: {},
        occurredAt: now,
      },
    ];
    const pageOf = (items) => ({ items, page: 0, size: 100, hasNext: false });
    const mutations = [],
      processCases = [],
      unknown = [],
      errors = [],
      streams = new Set();
    let onboardingSeen = false;
    let onboardingWrites = 0;
    const server = createServer(async (req, res) => {
      const path = new URL(req.url, origin).pathname;
      const json = (data, status = 200) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      if (path.endsWith('/stream')) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write('event: ready\ndata: {}\n\n');
        streams.add(res);
        req.on('close', () => streams.delete(res));
        return;
      }
      if (path.includes('/authentication/me/onboarding/')) {
        if (req.method === 'PUT') {
          onboardingSeen = true;
          onboardingWrites++;
          res.writeHead(204);
          res.end();
          return;
        }
        return json({ seen: onboardingSeen });
      }
      // The arrival choice opens a Process_CheckIn case, as the backend answers it: not a task write.
      if (path === '/api/analytic/accommodations/hotel/process-cases' && req.method === 'POST') {
        processCases.push(path);
        return json(
          {
            processId: 'Process_CheckIn',
            version: 2,
            caseId: 'case-' + processCases.length,
            openedAt: now,
            created: true,
          },
          201,
        );
      }
      if (/^\/api\/analytic\/accommodations\/hotel\/process-cases\/[^/]+\/steps$/.test(path) && req.method === 'POST')
        return json({ applied: true });
      if (req.method !== 'GET') {
        if (path.endsWith('/refresh')) return json(session);
        mutations.push({ path, method: req.method });
        if (path.endsWith('/tasks/task/assign')) {
          let body = '';
          for await (const chunk of req) body += chunk;
          assert.equal(JSON.parse(body).staffId, 'worker');
          task = { ...task, ownerStaffId: 'worker', status: 'force_assigned' };
          activity.unshift({
            id: 'assigned',
            actorStaffId: 'desk',
            actorReservationId: null,
            action: 'assign',
            details: {},
            occurredAt: now,
          });
          return json(task);
        }
        return json({ message: 'Unexpected mutation' }, 400);
      }
      if (path.endsWith('/authentication/me')) return json(identity);
      if (path.endsWith('/authorization/accommodations/hotel/me')) return json(staffAccessFixture(identity));
      if (path.endsWith('/work-shifts/current')) return json(staffDutyFixture(identity, now, later));
      if (path === '/api/property/accommodations/hotel')
        return json({
          id: 'hotel',
          ownerId: 'owner',
          name: 'Sông Hàn Boutique',
          code: 'SONGHAN',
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
      if (path.endsWith('/reservations/stay/management')) return json(stay);
      if (path.endsWith('/reservations/context')) return json({ nativePms: true, timeZone: 'Asia/Ho_Chi_Minh' });
      if (path.endsWith('/reservations/managed'))
        return json({
          items: [stay],
          offset: 0,
          limit: 500,
          hasNext: false,
          nativePms: true,
          timeZone: 'Asia/Ho_Chi_Minh',
        });
      if (path.endsWith('/rooms')) return json(pageOf(rooms));
      if (path.includes('/rooms/')) return json(rooms.find((room) => path.endsWith('/' + room.id)));
      if (path.endsWith('/room-types')) return json(pageOf([type]));
      if (path.endsWith('/room-types/type')) return json(type);
      if (path.endsWith('/floors')) return json(pageOf([floor]));
      if (path.endsWith('/floors/floor')) return json(floor);
      if (path.endsWith('/room-statuses')) return json(pageOf(statuses));
      if (path.includes('/room-statuses/')) return json(statuses.find((status) => path.endsWith('/' + status.id)));
      if (path.endsWith('/tasks')) return json(pageOf([task]));
      if (path.endsWith('/tasks/task')) return json(task);
      if (path.endsWith('/tasks/task/eligible-staff')) return json([{ id: worker.id, name: worker.name }]);
      if (path.endsWith('/tasks/task/activities')) return json(pageOf(activity));
      if (path.endsWith('/tasks/task/attachments')) return json(attachments);
      if (path.endsWith('/content')) {
        const video = path.includes('/video/');
        res.writeHead(200, { 'content-type': video ? 'video/mp4' : 'image/jpeg' });
        return res.end(video ? Buffer.alloc(64) : photo);
      }
      if (path.endsWith('/staff/on-duty') || path.endsWith('/staff/roster')) return json(pageOf([worker]));
      if (path.endsWith('/staff')) return json(pageOf([worker, { ...worker, id: 'desk', name: identity.name }]));
      if (path.endsWith('/staff/worker')) return json(worker);
      if (path.endsWith('/staff/desk')) return json({ ...worker, id: 'desk', name: identity.name });
      if (path.endsWith('/notifications')) return json({ items: [], nextCursor: null });
      if (path.endsWith('/notifications/unread-count')) return json({ unreadCount: 0 });
      const update = appUpdateFixture(path);
      if (update) return json(update);
      unknown.push(path);
      return json({ message: 'Not part of fixture' }, 404);
    });
    const reports = [];
    await listenExtensionFixture(server, origin, { reports });
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/reception-room-task');
    await mkdir(directory, { recursive: true });
    const extension = resolve(process.env.FE_CHECKIN_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
    let context, page;
    try {
      context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        ...browserOptions(),
        viewport: { width: 680, height: 960 },
        args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
      });
      const serviceWorker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`chrome-extension://${new URL(serviceWorker.url()).host}/sidepanel.html`);
      const key =
        'stayflow.session.v1.' +
        Array.from(JSON.stringify([origin, 'global']))
          .map((char) => char.charCodeAt(0).toString(16).padStart(4, '0'))
          .join('');
      await page.evaluate(
        async ({ key, session }) =>
          globalThis.chrome.storage.local.set({
            [key]: JSON.stringify({ version: 1, id: 'fixture-session', savedAt: Date.now(), session }),
          }),
        { key, session },
      );
      await page.reload();
      const guide = page.getByRole('dialog', { name: 'Hướng dẫn sử dụng StayFlow', exact: true });
      await guide.getByText('Làm quen với StayFlow', { exact: true }).waitFor();
      await guide.getByRole('button', { name: /Đón khách/ }).waitFor();
      const mutationsBeforeTour = mutations.length;
      await guide.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      await guide.getByText('Bắt đầu từ ca làm việc', { exact: true }).waitFor();
      await mkdir('artifacts/onboarding', { recursive: true });
      await page.screenshot({ path: 'artifacts/onboarding/extension-tour-680.png', animations: 'disabled' });
      const tourTitles = [];
      for (let step = 0; step < 30 && (await guide.count()); step++) {
        tourTitles.push(await guide.getByTestId('onboarding-title').innerText());
        const done = guide.getByRole('button', { name: 'Hoàn tất', exact: true });
        if (await done.count()) await done.click();
        else await guide.getByRole('button', { name: 'Tiếp theo', exact: true }).click();
      }
      await expect.poll(() => onboardingWrites).toBe(1);
      assert.ok(tourTitles.length >= 15, 'A desk guide explains the workflow beyond navigation');
      assert.ok(tourTitles.includes('Chọn phòng và thời gian ở'));
      assert.ok(tourTitles.includes('Đọc yêu cầu và bằng chứng'));
      assert.ok(!tourTitles.includes('Quyết toán trên Console'), 'No checkout guide without checkout permission');
      assert.equal(mutations.length, mutationsBeforeTour, 'Tour must not perform operational writes');
      await page.getByRole('button', { name: 'Cài đặt', exact: true }).click();
      await page.getByRole('button', { name: /Xem hướng dẫn nhanh/ }).click();
      await guide.getByText('Làm quen với StayFlow', { exact: true }).waitFor();
      await guide.getByRole('button', { name: /Đón khách/ }).click();
      await guide.getByText('Bắt đầu từ danh sách phòng', { exact: true }).waitFor();
      await guide.getByRole('button', { name: 'Tiếp theo', exact: true }).click();
      await guide.getByText('Tìm đúng phòng trước khi thao tác', { exact: true }).waitFor();
      await guide.getByRole('button', { name: 'Để sau', exact: true }).click();
      await expect.poll(() => guide.count()).toBe(0);
      await page.getByRole('button', { name: 'Cài đặt', exact: true }).click();
      await page.getByRole('button', { name: /Xem hướng dẫn nhanh/ }).click();
      await guide.getByRole('button', { name: 'Tiếp tục hướng dẫn', exact: true }).click();
      await guide.getByText('Tìm đúng phòng trước khi thao tác', { exact: true }).waitFor();
      await guide.press('Escape');
      expect(onboardingWrites).toBe(1);
      await page.getByRole('button', { name: 'Cài đặt', exact: true }).click();
      await page.getByRole('button', { name: /Xem hướng dẫn nhanh/ }).click();
      await guide.getByRole('button', { name: /Phối hợp công việc/ }).click();
      await guide.getByText('Theo dõi việc đang chờ', { exact: true }).waitFor();
      // External navigation can be accepted while the tour's browser modal is open.
      // Trigger the real task control without asking Playwright to click through that modal.
      await page
        .getByRole('button', { name: 'Xem công việc: ' + task.content, exact: true, includeHidden: true })
        .evaluate((node) => node.click());
      await expect.poll(() => guide.count()).toBe(0);
      await page.getByText(task.content, { exact: true }).first().waitFor();
      await page.getByText('Chi tiết công việc', { exact: true }).waitFor();
      expect(onboardingWrites).toBe(1);
      await page.getByRole('button', { name: 'Lưu trú', exact: true }).click();
      await page.getByRole('button', { name: 'Nhận khách', exact: true }).click();
      const stayListArrival = page.getByRole('dialog', { name: 'Nhận khách', exact: true });
      await stayListArrival.getByRole('button', { name: 'Mã khai báo', exact: true }).click();
      // The code entry is the second step of the same dialog and is titled after it.
      const codeEntry = page.getByRole('dialog', { name: 'Mã khai báo', exact: true });
      await codeEntry.getByLabel('Mã khai báo của khách', { exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'stay-list-receive-popup-680.png'), animations: 'disabled' });
      await codeEntry.getByRole('button', { name: 'Đóng', exact: true }).click();
      // An empty room has no stay to open; an occupied room opens the view-only stay detail with every admitted guest.
      const rack = page.getByRole('region', { name: 'Danh sách phòng' });
      for (const roomCode of ['102', '103', '104']) {
        await rack.getByRole('article', { name: `Phòng ${roomCode}`, exact: true }).waitFor();
        assert.equal(await rack.getByRole('button', { name: `Phòng ${roomCode}`, exact: true }).count(), 0);
      }
      await rack.getByRole('button', { name: 'Phòng 101', exact: true }).click();
      const stayDetail = page.locator('#operations-content');
      await stayDetail.getByText('Khách lưu trú (3)', { exact: true }).waitFor();
      for (const person of occupants) await stayDetail.getByText(person.fullName, { exact: true }).first().waitFor();
      assert.equal(await stayDetail.getByText('Đại diện', { exact: true }).count(), 1);
      for (const name of ['Chi phí', 'Gia hạn', 'Đổi phòng', 'Thêm dịch vụ', 'Trả phòng'])
        assert.equal(await stayDetail.getByRole('button', { name, exact: true }).count(), 0, name + ' is not offered');
      await page.screenshot({ path: resolve(directory, 'stay-detail-all-guests-680.png'), animations: 'disabled' });
      const wideViewport = page.viewportSize();
      await page.setViewportSize({ width: 320, height: 700 });
      await page.screenshot({ path: resolve(directory, 'stay-detail-all-guests-320.png'), animations: 'disabled' });
      await page.setViewportSize(wideViewport);
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'Tạo công việc nội bộ', exact: true }).count(), 0);
      // Room work is opened from Work.
      await page.getByRole('button', { name: 'Công việc', exact: true }).click();
      await page.getByRole('button', { name: 'Xem công việc: ' + task.content, exact: true }).click();
      await page.getByText('Chi tiết công việc', { exact: true }).waitFor();
      const detail = page.locator('#operations-content');
      await detail.getByText(task.content, { exact: true }).waitFor();
      await detail.getByRole('button', { name: 'Xem tệp: phong-101.jpg', exact: true }).waitFor();
      for (const name of [
        'Hoàn thành',
        'Nhận việc',
        'Bàn giao',
        'Thu hồi về danh sách chờ',
        'Hủy yêu cầu',
        'Trao đổi với khách',
        'Thêm ảnh / video',
      ])
        assert.equal(
          await detail.getByRole('button', { name, exact: true }).count(),
          0,
          name + ' is not a reception action',
        );
      assert.equal(await detail.getByText(/bạn chưa thể tự nhận/).count(), 0);
      await page.screenshot({ path: resolve(directory, 'task-detail-680.png'), animations: 'disabled' });
      await detail.getByRole('button', { name: 'Xem tệp: phong-101.jpg', exact: true }).click();
      const image = page.getByRole('dialog', { name: 'phong-101.jpg', exact: true });
      await image.waitFor();
      await page.screenshot({ path: resolve(directory, 'media-viewer-680.png'), animations: 'disabled' });
      await image.getByRole('button', { name: 'Đóng tệp', exact: true }).click();
      await detail.getByRole('button', { name: 'Phân công nhân viên', exact: true }).click();
      const assignment = page.getByRole('dialog', { name: 'Phân công nhân viên', exact: true });
      await assignment.getByRole('button', { name: 'Chọn nhân viên Lê Thị Hạnh', exact: true }).click();
      await page.screenshot({ path: resolve(directory, 'assign-modal-680.png'), animations: 'disabled' });
      await assignment.getByRole('button', { name: 'Phân công ngay', exact: true }).click();
      await assignment.waitFor({ state: 'hidden' });
      await detail.getByText(worker.name, { exact: true }).waitFor();
      assert.equal(await detail.getByRole('button', { name: /^Phân công/ }).count(), 0);
      await detail.getByRole('button', { name: 'Lịch sử xử lý', exact: true }).click();
      const history = page.getByRole('dialog', { name: 'Lịch sử xử lý', exact: true });
      await history.getByText('Minh Thu', { exact: false }).first().waitFor();
      await history.getByText('Quá 17 phút chưa ai nhận', { exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'history-modal-680.png'), animations: 'disabled' });
      await history.getByRole('button', { name: 'Đóng', exact: true }).click();
      await detail.getByRole('button', { name: 'Bằng chứng hoàn thành', exact: true }).click();
      const evidence = page.getByRole('dialog', { name: 'Bằng chứng hoàn thành', exact: true });
      await evidence.getByRole('button', { name: 'Xem tệp: bang-chung.jpg', exact: true }).first().waitFor();
      assert.equal(await evidence.locator('input[type=file]').count(), 0);
      await page.screenshot({ path: resolve(directory, 'evidence-modal-680.png'), animations: 'disabled' });
      await evidence.getByRole('button', { name: 'Đóng', exact: true }).click();
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        assert.equal(
          await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
          true,
          'task detail has no page-level horizontal overflow',
        );
        assert.equal(await detail.getByRole('button', { name: /^Phân công/ }).count(), 0);
        await page.screenshot({ path: resolve(directory, `readonly-task-${width}.png`), animations: 'disabled' });
      }
      await page.setViewportSize({ width: 680, height: 960 });
      await page.getByRole('button', { name: 'Công việc', exact: true }).click();
      await page.getByRole('button', { name: 'Tạo', exact: true }).click();
      const create = page.getByRole('dialog', { name: 'Tạo công việc nội bộ', exact: true });
      await create.waitFor();
      await create.getByRole('button', { name: 'Đóng', exact: true }).click();
      // The same task detail has a field-staff execution view. Change only fixture identity/data and reload.
      identity.id = 'worker';
      identity.name = worker.name;
      identity.roleCodes = ['housekeeper'];
      identity.permissionCodes = identity.permissionCodes.filter((code) => code !== 'task.task.assign');
      // Keep the execution screen mounted across its existing task poll. lastEditedAt is absent throughout.
      await page.clock.install();
      task = { ...task, status: 'broadcasted', ownerStaffId: null };
      activity.splice(0, activity.length, {
        id: 'created',
        actorStaffId: null,
        actorReservationId: null,
        action: 'created',
        details: {},
        occurredAt: now,
      });
      await page.reload();
      await page.getByRole('button', { name: 'Công việc', exact: true }).click();
      await page.getByRole('button', { name: 'Xem công việc: ' + task.content, exact: true }).click();
      await page.getByText('Tiến trình xử lý', { exact: true }).waitFor();
      await page.getByText('Chưa hoàn thành', { exact: true }).waitFor();
      assert.equal(await page.getByText(/bạn chưa thể tự nhận/).count(), 0);
      // The ordinary-task action follows the server answer even while status and owner stay unchanged.
      expect(await page.getByRole('button', { name: 'Nhận việc', exact: true }).count()).toBe(0);
      task = { ...task, canClaim: true };
      await page.clock.fastForward(30001);
      await page.getByRole('button', { name: 'Nhận việc', exact: true }).waitFor();
      task = { ...task, canClaim: false };
      await page.clock.fastForward(30001);
      await expect.poll(() => page.getByRole('button', { name: 'Nhận việc', exact: true }).count()).toBe(0);
      // No padded summary card without an owner, receipt or load feedback.
      await expect.poll(() => detail.getByText('Đang tải…', { exact: true }).count()).toBe(0);
      const emptySummaryPanels = () =>
        detail.locator('div').evaluateAll(
          (nodes) =>
            nodes.filter((node) => {
              const style = globalThis.getComputedStyle(node);
              return (
                style.padding === '16px' &&
                style.borderTopWidth === '1px' &&
                !node.textContent.trim() &&
                !node.querySelector('img, video, button, [role="status"]')
              );
            }).length,
        );
      expect(await emptySummaryPanels()).toBe(0);
      await page.screenshot({
        path: resolve(directory, 'execution-unclaimed-no-empty-panel.png'),
        animations: 'disabled',
      });
      const escalatedAt = new Date(Date.parse(now) + 17 * 60000).toISOString();
      task = { ...task, status: 'escalated_to_reception', updatedAt: escalatedAt };
      activity.unshift({
        id: 'route-live',
        actorStaffId: null,
        actorReservationId: null,
        action: 'escalated',
        details: {},
        occurredAt: escalatedAt,
        routingReason: 'overdue_unclaimed',
        routingThresholdMinutes: 17,
      });
      await page.clock.fastForward(30001);
      await page.getByText('vì quá 17 phút chưa ai nhận', { exact: false }).waitFor();
      await page.getByText('Quá 17 phút chưa ai nhận', { exact: true }).waitFor();
      expect(await page.getByRole('button', { name: 'Nhận việc', exact: true }).count()).toBe(0);
      expect(await emptySummaryPanels()).toBe(0);
      await page.screenshot({ path: resolve(directory, 'execution-escalated-while-open.png'), animations: 'disabled' });
      // A real holder still has a summary after the task changes again.
      task = {
        ...task,
        status: 'claimed',
        ownerStaffId: 'worker',
        updatedAt: new Date(Date.parse(escalatedAt) + 1000).toISOString(),
      };
      await page.clock.fastForward(30001);
      await page.getByText('Người phụ trách', { exact: true }).waitFor();
      await page.clock.resume();
      task = { ...task, status: 'escalated_to_reception', ownerStaffId: null };

      for (const [name, route, explanation, line] of [
        [
          'overdue',
          { action: 'escalated', routingReason: 'overdue_unclaimed', routingThresholdMinutes: 17 },
          'vì quá 17 phút chưa ai nhận',
          'Quá 17 phút chưa ai nhận',
        ],
        [
          'legacy',
          { action: 'escalated', routingReason: null, routingThresholdMinutes: null },
          'vì quá thời gian chờ mà chưa ai nhận',
          'Quá thời gian chờ, chưa ai nhận',
        ],
        [
          'no-staff',
          { action: 'escalated', routingReason: 'no_staff_on_duty', routingThresholdMinutes: null },
          'vì không có nhân viên đang trong ca',
          'Không có nhân viên trong ca',
        ],
        [
          'returned',
          { action: 'release', routingReason: 'release', routingThresholdMinutes: null },
          'được trả lại cho lễ tân điều phối',
          'Nhân viên trả lại việc',
        ],
      ]) {
        activity.splice(0, activity.length, {
          id: 'route',
          actorStaffId: null,
          actorReservationId: null,
          details: {},
          occurredAt: now,
          ...route,
        });
        await page.reload();
        await page.getByRole('button', { name: 'Công việc', exact: true }).click();
        await page.getByRole('button', { name: 'Xem công việc: ' + task.content, exact: true }).click();
        await page.getByText(explanation, { exact: false }).waitFor();
        await page.getByText(line, { exact: true }).waitFor();
        assert.equal(await page.getByRole('button', { name: 'Nhận việc', exact: true }).count(), 0);
        await page.screenshot({ path: resolve(directory, `dispatch-${name}-680.png`), animations: 'disabled' });
      }
      assert.deepEqual(mutations, [{ path: '/api/task/accommodations/hotel/tasks/task/assign', method: 'POST' }]);
      assert.ok(processCases.length > 0, 'the arrival choice opens a Process_CheckIn case');
      assert.deepEqual(errors, []);
      await expect.poll(() => [...new Set(reports)]).toEqual([]);
      assert.deepEqual(unknown, []);
    } catch (error) {
      if (page) {
        await page.screenshot({ path: resolve(directory, 'failure.png') });
        console.error((await page.locator('body').innerText()).slice(-4000));
      }
      console.error({ unknown, errors });
      throw error;
    } finally {
      await context?.close();
      for (const stream of streams) stream.end();
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  },
  120000,
);
