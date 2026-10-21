import { installGuestSessionFixture, assertGuestCookieTransport } from './pwa-session-fixture.mjs';
import { acceptPwaTerms, assertPwaFitsViewport } from './pwa-browser-controls.mjs';
import { chromium } from 'playwright';
import { afterAll, beforeAll, it } from 'vitest';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';
import { startPwaComponentHost } from './pwa-host';

const enabled = process.env.FE_CHECKOUT_CHAT_BROWSER_TEST === '1' || Boolean(process.env.FE_CHECKOUT_CHAT_BROWSER_URL);
let host;
beforeAll(async () => {
  if (enabled && !process.env.FE_CHECKOUT_CHAT_BROWSER_URL) host = await startPwaComponentHost();
}, 35_000);
afterAll(async () => host?.stop());

it.runIf(enabled)(
  'checkout follows server milestones and only assigned reception conversations allow guest text and media',
  async () => {
    const browser = await chromium.launch(browserOptions());
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      locale: 'vi-VN',
      isMobile: true,
      hasTouch: true,
    });
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/pwa-checkout-chat');
    await mkdir(directory, { recursive: true });
    const now = new Date().toISOString();
    const origin = process.env.FE_CHECKOUT_CHAT_BROWSER_URL ?? host.origin;
    const claims = Buffer.from(
      JSON.stringify({ sub: 'stay', subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString('base64url');
    const blank = {
      inspectionCompletedAt: null,
      chargesRecordedAt: null,
      invoicePrintedAt: null,
      keyReturnedAt: null,
      finalizedAt: null,
    };
    let status = {
      initiatedAt: now,
      triggerSource: 'GUEST',
      progress: { ...blank, scope: 'BOOKING', inspectionRequired: true },
      chat: null,
    };
    const messages = [];
    const writes = [];
    const unknown = [];
    const errors = [];
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nEAAAAAASUVORK5CYII=',
      'base64',
    );
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      await assertGuestCookieTransport(request);
      const path = new URL(request.url()).pathname;
      if (path === '/api/notification/guest-web-push/config')
        return route.fulfill({ json: { enabled: false, applicationServerKey: null, subscribed: false } });
      if (path === '/api/notification/guest-web-push/acknowledgements') return route.fulfill({ status: 204 });
      const json = (value) => route.fulfill({ json: value });
      if (path === '/api/authentication/me')
        return json({
          type: 'GUEST',
          id: 'stay',
          accommodationId: 'hotel',
          email: null,
          name: null,
          roleCodes: [],
          permissionCodes: [],
          accommodationName: 'Khách sạn Demo',
          roomCode: '304',
        });
      if (path === '/api/communication/accommodations/hotel/channels') return json({ items: [], nextAfterId: null });
      if (path === '/api/communication/accommodations/hotel/channels/11111111-1111-4111-8111-111111111111')
        return json({
          id: '11111111-1111-4111-8111-111111111111',
          accommodationId: 'hotel',
          taskId: null,
          checkoutReservationId: 'stay',
          name: '',
          description: null,
          sortOrder: 0,
          active: !status.chat?.readOnly,
          voiceOpen: false,
          createdAt: now,
          updatedAt: now,
        });
      if (path === '/api/booking/guest/checkout-request' && request.method() === 'GET')
        return status ? json(status) : route.fulfill({ status: 204 });
      if (path.endsWith('/guest/items') || path.endsWith('/guest/orders') || path.endsWith('/tasks'))
        return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path.endsWith('/11111111-1111-4111-8111-111111111111/messages')) {
        if (request.method() === 'GET') return json(messages);
        assert.equal(status.chat?.readOnly, false, 'only an assigned active checkout permits sends');
        const multipart = request.headers()['content-type']?.startsWith('multipart/form-data');
        const body = multipart ? request.postData() : request.postDataJSON();
        if (multipart)
          assert.ok(
            body.includes('key.png') && body.includes('image/png'),
            'real multipart carries the selected photo',
          );
        else assert.equal(body.body, 'Tôi đang xuống quầy lễ tân.');
        writes.push(multipart ? 'media' : 'text');
        const message = {
          id: `message-${writes.length}`,
          channelId: '11111111-1111-4111-8111-111111111111',
          senderStaffId: null,
          senderReservationId: 'stay',
          senderName: null,
          body: multipart ? null : body.body,
          clientMessageId: multipart ? 'media-client' : body.clientMessageId,
          createdAt: now,
          updatedAt: now,
          attachments: multipart
            ? [{ id: 'photo', mediaType: 'image/png', originalFilename: 'key.png', sizeBytes: png.length }]
            : [],
        };
        messages.push(message);
        return json(message);
      }
      if (path.includes('/attachments/photo')) return route.fulfill({ contentType: 'image/png', body: png });
      if (path.endsWith('/11111111-1111-4111-8111-111111111111/stream')) return route.fulfill({ status: 204 });
      unknown.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
    });
    await installGuestSessionFixture(page);
    const openCheckout = async (reload = true) => {
      if (reload) await page.reload();
      assert.equal(await page.getByTestId('request-checkout').count(), 0);
      await page.getByRole('tab', { name: 'Trả phòng', exact: true }).click();
      await page.getByRole('list', { name: 'Tiến độ trả phòng', exact: true }).waitFor();
    };
    const progress = page.getByRole('list', { name: 'Tiến độ trả phòng', exact: true });
    const current = progress.locator('[aria-current="step"]');
    const captureCompact = async (name) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('button', { name: 'Chế độ tối', exact: true }).click();
      await page.screenshot({ path: resolve(directory, `${name}-dark-390.png`) });
      await page.getByRole('button', { name: 'Chế độ sáng', exact: true }).click();
      await page.setViewportSize({ width: 320, height: 568 });
      await assertPwaFitsViewport(page, { allowedScrollRegions: ['[role="log"]'] });
      await page.screenshot({ path: resolve(directory, `${name}-320.png`) });
      await page.getByRole('button', { name: 'Chế độ tối', exact: true }).click();
      await page.screenshot({ path: resolve(directory, `${name}-dark-320.png`) });
      await page.getByRole('button', { name: 'Chế độ sáng', exact: true }).click();
      await page.setViewportSize({ width: 390, height: 844 });
    };
    try {
      await page.goto(`${origin}/#access_token=header.${claims}.signature`);
      await acceptPwaTerms(page, { stay: true });
      await openCheckout(false);
      assert.equal(await current.innerText(), 'Kiểm tra phòng');
      assert.equal(await progress.getByRole('listitem').count(), 5);
      await assertPwaFitsViewport(page);
      await page.screenshot({ path: resolve(directory, 'booking-inspection.png') });
      await captureCompact('booking-inspection');
      await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
      await page.getByText('Chờ lễ tân phụ trách', { exact: true }).waitFor();
      assert.equal(await page.getByRole('textbox', { name: 'Tin nhắn', exact: true }).count(), 0);
      await page.screenshot({ path: resolve(directory, 'unassigned-chat.png') });
      await captureCompact('unassigned-chat');
      for (const inspectionRequired of [true, false]) {
        status = { ...status, progress: { ...blank, scope: 'ROOM', inspectionRequired } };
        await openCheckout();
        assert.equal(await progress.getByRole('listitem').count(), inspectionRequired ? 4 : 3);
        assert.equal(await current.innerText(), inspectionRequired ? 'Kiểm tra phòng' : 'Lễ tân xác nhận');
        assert.equal(
          await progress.getByText('Chốt chi phí', { exact: true }).count(),
          0,
          'room-only checkout never invents booking settlement',
        );
        await page.screenshot({ path: resolve(directory, `room-inspection-${inspectionRequired}.png`) });
      }
      status = { ...status, progress: { ...blank, scope: 'BOOKING', inspectionRequired: false } };
      await openCheckout();
      assert.equal(await progress.getByRole('listitem').count(), 4);
      assert.equal(await current.innerText(), 'Chốt chi phí');
      assert.equal(await page.getByText(/đã thanh toán/i).count(), 0, 'no payment claim without a server payment fact');
      status.progress = { ...status.progress, chargesRecordedAt: now, invoicePrintedAt: now };
      await openCheckout();
      assert.equal(await current.innerText(), 'Trả chìa khóa');
      status.chat = {
        channelId: '11111111-1111-4111-8111-111111111111',
        receptionist: { id: '22222222-2222-4222-8222-222222222222', name: 'Linh lễ tân' },
        readOnly: false,
      };
      await openCheckout();
      await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
      await page.getByText('Linh lễ tân', { exact: true }).waitFor();
      await page.getByRole('textbox', { name: 'Tin nhắn', exact: true }).fill('Tôi đang xuống quầy lễ tân.');
      await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click();
      await page.getByText('Tôi đang xuống quầy lễ tân.', { exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'assigned-text-390.png') });
      await captureCompact('assigned-text');
      await page
        .getByRole('tabpanel', { name: 'Trả phòng', exact: true })
        .locator('input[type="file"]')
        .setInputFiles({ name: 'key.png', mimeType: 'image/png', buffer: png });
      assert.equal(await page.getByRole('dialog', { name: /Tệp đã chọn/ }).count(), 0);
      await page.getByRole('button', { name: 'Bỏ tệp key.png', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click();
      await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).waitFor();
      assert.deepEqual(writes, ['text', 'media']);
      await page.screenshot({ path: resolve(directory, 'assigned-chat.png') });
      await captureCompact('assigned-chat');
      await openCheckout();
      await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
      await page.getByText('Tôi đang xuống quầy lễ tân.', { exact: true }).waitFor();
      assert.deepEqual(writes, ['text', 'media'], 'F5 restores history without sending again');
      status.chat = { ...status.chat, readOnly: true };
      status.progress = { ...status.progress, keyReturnedAt: now, finalizedAt: now };
      await openCheckout();
      await page.getByText('Đã trả phòng', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
      await page.getByText('Yêu cầu đã đóng. Bạn có thể xem lại trao đổi.', { exact: true }).waitFor();
      await page.getByText('Tôi đang xuống quầy lễ tân.', { exact: true }).waitFor();
      assert.equal(await page.getByRole('textbox', { name: 'Tin nhắn', exact: true }).count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).count(), 0);
      await page.screenshot({ path: resolve(directory, 'readonly-chat.png') });
      await captureCompact('readonly-chat');
      status.progress = { ...status.progress, keyReturnedAt: now, finalizedAt: now };
      await openCheckout();
      await page.getByText('Đã trả phòng', { exact: true }).waitFor();
      assert.equal(await current.count(), 0, 'completed checkout has no active unfinished milestone');
      await page.screenshot({ path: resolve(directory, 'completed-checkout.png') });
      assert.deepEqual(unknown, []);
      assert.deepEqual(errors, []);
    } catch (error) {
      await page.screenshot({ path: resolve(directory, 'failure.png') });
      throw error;
    } finally {
      await browser.close();
    }
  },
  90_000,
);
