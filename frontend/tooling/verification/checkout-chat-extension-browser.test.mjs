import { listenExtensionFixture } from './socket-relay.mjs';
import { Buffer } from 'node:buffer';
import { chromium } from 'playwright';
import { it } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { browserOptions } from './browser-fixture';
import { staffAccessFixture, staffDutyFixture } from './staff-duty-fixture.mjs';

const fixtureApiOrigin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;

it.runIf(process.env.FE_CHECKOUT_CHAT_BROWSER_TEST === '1')(
  'readonly checkout never claims a private conversation or reads its messages',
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
      id: '11111111-1111-4111-8111-111111111111',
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
          id: 'room',
          roomTypeId: 'type',
          roomId: 'room-101',
          roomCode: '101',
          ratePlan: 'DAY',
          baseAmount: 0,
          roomTotal: 0,
          status: 'IN_HOUSE',
          reservationId: 'stay',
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
    const channelId = '22222222-2222-4222-8222-222222222222';
    let chat = {
      channelId,
      receptionist: { id: '33333333-3333-4333-8333-333333333333', name: 'Lễ tân khác' },
      readOnly: false,
    };
    let claims = 0;
    let messageReads = 0;
    let noticeRead = false;
    let noticeAcknowledgements = 0;
    const messages = [];
    const writes = [];
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8i8AAAAASUVORK5CYII=',
      'base64',
    );
    let checkoutReads = 0;
    let pendingReads = 0;
    const streams = new Set();
    const server = createServer((req, res) => {
      const url = new URL(req.url, fixtureApiOrigin);
      const path = url.pathname;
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
      if (path.endsWith('/refresh')) return json(session);
      if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
      if (path === '/api/authentication/me') return json(identity);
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
      if (path.endsWith('/checkout/inspection-accepted')) {
        claims++;
        chat = { channelId, receptionist: { id: identity.id, name: identity.name }, readOnly: false };
        workflow = { ...workflow, inspectionCompletedAt: now };
        return json({ bookingId: booking.id, bookingStatus: booking.status, checkout: workflow, settled: true });
      }
      if (path.endsWith('/bookings/booking/checkout')) {
        checkoutReads++;
        return json({ bookingId: booking.id, bookingStatus: booking.status, checkout: workflow, settled: true });
      }
      if (path.endsWith('/rooms/room/checkout-chat/claim')) {
        claims++;
        chat = { channelId, receptionist: { id: identity.id, name: identity.name }, readOnly: false };
        return json(chat);
      }
      if (path.endsWith('/rooms/room/checkout-chat')) {
        if (!chat) {
          res.statusCode = 204;
          return res.end();
        }
        return json(chat);
      }
      if (path.endsWith(`/channels/${channelId}/messages`)) {
        if (req.method === 'GET') {
          messageReads++;
          return json(messages);
        }
        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => {
          const raw = Buffer.concat(chunks).toString();
          const media = String(req.headers['content-type']).startsWith('multipart/form-data');
          const input = JSON.parse(media ? raw.match(/\{[^\r\n]+\}/u)[0] : raw);
          writes.push({ media, raw, input });
          const message = {
            id: `message-${writes.length}`,
            channelId,
            senderStaffId: identity.id,
            senderReservationId: null,
            body: input.body ?? null,
            clientMessageId: input.clientMessageId,
            createdAt: now,
            updatedAt: now,
            attachments: media
              ? [{ id: 'photo', mediaType: 'image/png', originalFilename: 'checkout-proof.png', sizeBytes: png.length }]
              : [],
          };
          messages.push(message);
          return json(message);
        });
        return;
      }
      if (path.endsWith('/attachments/photo')) {
        res.setHeader('content-type', 'image/png');
        return res.end(png);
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
      if (path.endsWith(`/notifications/channels/${channelId}/read`)) {
        noticeRead = true;
        noticeAcknowledgements++;
        return json({ updated: 1 });
      }
      if (path.endsWith('/notifications'))
        return json({
          items: noticeRead
            ? []
            : [
                {
                  id: 'checkout-notice',
                  kind: 'CHANNEL_MESSAGE',
                  requestId: null,
                  channelId,
                  messageId: 'guest-message',
                  processId: null,
                  title: 'Guest message',
                  body: 'Hello',
                  params: { senderKind: 'GUEST' },
                  createdAt: new Date().toISOString(),
                  readAt: null,
                  pushStatus: 'DONE',
                },
              ],
          nextCursor: null,
        });
      res.statusCode = 404;
      return json({ code: 'NOT_FOUND', message: 'Fixture unavailable' });
    });
    await listenExtensionFixture(server, fixtureApiOrigin);
    const extension = resolve(process.env.FE_CHECKOUT_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/checkout-chat-extension');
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
      await page.getByRole('button', { name: 'Công việc', exact: true }).click();
      await page.getByRole('button', { name: 'Xem tiến trình trả phòng BK-RESUME', exact: true }).click();
      const detail = page.getByRole('dialog', { name: 'Tiến trình trả phòng', exact: true });
      await detail.getByText('1/3', { exact: true }).waitFor();
      assert.equal(await detail.getByRole('textbox').count(), 0);
      assert.equal(await detail.locator('input[type=file]').count(), 0);
      assert.equal(await detail.getByRole('button', { name: /phụ trách|Trao đổi|thanh toán|Thu tiền/ }).count(), 0);
      assert.equal(messageReads, 0, 'Checklist never loads a private channel');
      assert.equal(claims, 0, 'Reading milestones cannot claim a conversation');
      assert.equal(noticeAcknowledgements, 0, 'Reading milestones cannot mark private messages read');
      assert.deepEqual(writes, [], 'Checklist cannot send text or attachments');
      await page.screenshot({ path: resolve(directory, 'readonly-checkout-privacy.png') });
      assert.ok(pendingReads > 0 && checkoutReads > 0);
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
