import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { it } from 'vitest';
import { appUpdateFixture } from './app-update-fixture.mjs';
import { browserOptions } from './browser-fixture';
import { listenExtensionFixture } from './socket-relay.mjs';
import { staffAccessFixture, staffDutyFixture } from './staff-duty-fixture.mjs';

const origin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;

it.runIf(process.env.FE_TASK_CHAT_BROWSER_TEST === '1')(
  "lets the hotel's manager read and answer a guest request held by someone else without joining its channel",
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
      id: 'manager',
      accommodationId: 'hotel',
      email: 'manager@example.test',
      name: 'Phạm Hương',
      accommodationName: null,
      roomCode: null,
      roleCodes: ['manager'],
      permissionCodes: [
        'property.accommodation.read',
        'property.room.read',
        'reservation.reservation.read',
        'task.task.read',
        'task.task.assign',
        'staff.account.read',
        'communication.channel.read',
        'communication.message.read',
        'communication.message.send',
      ],
    };
    const task = {
      id: 'task',
      accommodationId: 'hotel',
      roomId: 'room-101',
      reservationId: 'stay',
      category: 'maintenance',
      content: 'Phòng 101 cần thêm hai khăn tắm',
      status: 'claimed',
      createdByStaffId: null,
      origin: 'manual',
      canClaim: false,
      ownerStaffId: 'worker',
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
      roomTypeName: 'Deluxe hướng phố',
      ratePlan: 'DAY',
      checkIn: now,
      checkOut: later,
      checkedOutAt: null,
      overdue: false,
      occupants: [
        {
          identityId: 'primary',
          guestId: 'guest1',
          fullName: 'Nguyễn Minh Anh',
          isPrimary: true,
          ageGroup: 'ADULT',
          erased: false,
        },
      ],
      price: null,
    };
    const room = {
      id: 'room-101',
      accommodationId: 'hotel',
      code: '101',
      name: null,
      roomTypeId: 'type',
      floorId: 'floor',
      roomStatusId: 'occupied',
      isActive: true,
      description: null,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    };
    const channel = {
      id: 'channel',
      accommodationId: 'hotel',
      taskId: task.id,
      checkoutReservationId: null,
      name: 'Yêu cầu phòng 101',
      description: null,
      sortOrder: 0,
      active: true,
      voiceOpen: false,
      createdAt: now,
      updatedAt: now,
    };
    const message = (id, senderStaffId, senderReservationId, body, senderName) => ({
      id,
      channelId: channel.id,
      senderStaffId,
      senderReservationId,
      senderName,
      body,
      clientMessageId: id,
      createdAt: now,
      updatedAt: now,
      attachments: [],
    });
    const messages = [
      message('m1', null, 'stay', 'Cho mình xin thêm hai khăn tắm nhé', 'Nguyễn Minh Anh'),
      message('m2', 'worker', null, 'Dạ em mang lên ngay ạ', worker.name),
    ];
    const pageOf = (items) => ({ items, page: 0, size: 100, hasNext: false });
    const sent = [];
    const unknown = [];
    const errors = [];
    const membershipCalls = [];
    const streams = new Set();
    const server = createServer((req, res) => {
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
          res.writeHead(204);
          return res.end();
        }
        return json({ seen: true });
      }
      if (path.endsWith('/refresh')) return json(session);
      if (path.includes('/membership')) {
        membershipCalls.push(`${req.method} ${path}`);
        return json({ message: 'A manager never joins a guest request channel' }, 403);
      }
      if (path.endsWith(`/channels/${channel.id}/messages`)) {
        if (req.method === 'GET') return json(messages);
        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => {
          const input = JSON.parse(Buffer.concat(chunks).toString());
          sent.push(input);
          const created = message('m3', identity.id, null, input.body ?? null, identity.name);
          created.clientMessageId = input.clientMessageId;
          messages.push(created);
          json(created);
        });
        return;
      }
      if (req.method !== 'GET') return json({ message: 'Unexpected mutation' }, 400);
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
      if (path.endsWith('/communication/accommodations/hotel/channels'))
        return json({ items: [channel], nextAfterId: null });
      if (path.endsWith('/reservations/stay/management')) return json(stay);
      if (path.endsWith('/rooms')) return json(pageOf([room]));
      if (path.endsWith('/rooms/room-101')) return json(room);
      if (path.endsWith('/reservations/managed'))
        return json({
          items: [stay],
          offset: 0,
          limit: 500,
          hasNext: false,
          nativePms: true,
          timeZone: 'Asia/Ho_Chi_Minh',
        });
      if (path.endsWith('/reservations/context')) return json({ nativePms: true, timeZone: 'Asia/Ho_Chi_Minh' });
      if (path.endsWith('/tasks')) return json(pageOf([task]));
      if (path.endsWith('/tasks/task')) return json(task);
      if (path.endsWith('/tasks/task/eligible-staff')) return json([{ id: worker.id, name: worker.name }]);
      if (path.endsWith('/tasks/task/activities')) return json(pageOf([]));
      if (path.endsWith('/tasks/task/attachments')) return json([]);
      if (path.endsWith('/staff/on-duty') || path.endsWith('/staff/roster')) return json(pageOf([worker]));
      if (path.endsWith('/staff')) return json(pageOf([worker]));
      if (path.endsWith('/staff/worker')) return json(worker);
      if (path.endsWith('/notifications')) return json({ items: [], nextCursor: null });
      if (path.endsWith('/notifications/unread-count')) return json({ unreadCount: 0 });
      const update = appUpdateFixture(path);
      if (update) return json(update);
      unknown.push(path);
      return json({ message: 'Not part of fixture' }, 404);
    });
    await listenExtensionFixture(server, origin);
    const extension = resolve(process.env.FE_CHECKIN_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/task-chat-extension');
    await mkdir(directory, { recursive: true });
    let context;
    try {
      context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        ...browserOptions(),
        viewport: { width: 680, height: 960 },
        args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
      });
      const worker$ = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`chrome-extension://${new URL(worker$.url()).host}/sidepanel.html`);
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
      await page.getByRole('button', { name: 'Công việc', exact: true }).click();
      await page.getByRole('button', { name: 'Xem công việc: ' + task.content, exact: true }).click();
      await page.getByText('Chi tiết công việc', { exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'manager-task-detail-680.png'), animations: 'disabled' });
      // The request is held by someone else; the manager still reaches its conversation with the guest.
      await page.getByRole('button', { name: 'Trao đổi với khách', exact: true }).click();
      const conversation = page.getByRole('region', { name: 'Trao đổi với khách', exact: true });
      await conversation.getByText('Cho mình xin thêm hai khăn tắm nhé', { exact: true }).waitFor();
      await conversation.getByText('Dạ em mang lên ngay ạ', { exact: true }).waitFor();
      const composer = conversation.getByRole('textbox', { name: 'Tin nhắn', exact: true });
      await composer.fill('Bên mình đã nhận yêu cầu, khăn sẽ được mang lên trong 5 phút ạ');
      await conversation.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click();
      // The answer lands in the history as the manager's own ("Bạn") message and the draft is released.
      await conversation.getByText('Bạn', { exact: true }).waitFor();
      assert.equal(await composer.inputValue(), '');
      assert.equal(sent.length, 1, 'The manager sends exactly one message');
      assert.equal(sent[0].body, 'Bên mình đã nhận yêu cầu, khăn sẽ được mang lên trong 5 phút ạ');
      assert.deepEqual(membershipCalls, [], 'A manager answers without joining or leaving the request channel');
      assert.equal(await page.getByRole('button', { name: /Tham gia kênh|Rời kênh/ }).count(), 0);
      await page.screenshot({ path: resolve(directory, 'manager-task-chat-680.png'), animations: 'disabled' });
      assert.deepEqual(unknown, [], 'Every request belongs to the fixture');
      assert.deepEqual(errors, []);
    } catch (error) {
      const failedPage = context?.pages().at(-1);
      if (failedPage) await failedPage.screenshot({ path: resolve(directory, 'failure.png') }).catch(() => {});
      throw error;
    } finally {
      await context?.close();
      for (const stream of streams) stream.end();
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  },
  90_000,
);
