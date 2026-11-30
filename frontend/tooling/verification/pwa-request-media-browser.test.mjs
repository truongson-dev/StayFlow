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

const enabled = process.env.FE_REQUEST_MEDIA_BROWSER_TEST === '1' || Boolean(process.env.FE_REQUEST_MEDIA_BROWSER_URL);
let host;
beforeAll(async () => {
  if (enabled && !process.env.FE_REQUEST_MEDIA_BROWSER_URL) host = await startPwaComponentHost();
}, 35_000);
afterAll(async () => host?.stop());

it.runIf(enabled)(
  'compact video attachments and empty assigned channels fit mobile screens in both themes',
  async () => {
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/pwa-request-media');
    await mkdir(directory, { recursive: true });
    const browser = await chromium.launch(browserOptions());
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      locale: 'vi-VN',
      isMobile: true,
      hasTouch: true,
    });
    const timestamp = '2026-01-01T09:00:00Z';
    const task = {
      id: 'media-request',
      accommodationId: 'hotel',
      roomId: 'room-304',
      reservationId: 'stay',
      category: 'house-keeping',
      content:
        'Xin thêm hai khăn tắm và kiểm tra giúp tôi đèn đọc sách bên trái giường. Tôi có đính kèm ảnh để nhân viên dễ nhận biết.',
      status: 'claimed',
      createdByStaffId: null,
      origin: 'manual',
      canClaim: false,
      ownerStaffId: 'staff',
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const channel = {
      id: 'request-channel',
      accommodationId: 'hotel',
      taskId: task.id,
      name: '',
      description: null,
      sortOrder: 0,
      active: true,
      voiceOpen: false,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const media = Buffer.from(
      await page.evaluate(async () => {
        const canvas = globalThis.document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 180;
        const drawing = canvas.getContext('2d');
        drawing.fillStyle = '#186e88';
        drawing.fillRect(0, 0, 320, 180);
        drawing.fillStyle = '#ffffff';
        drawing.font = '24px sans-serif';
        drawing.fillText('Room request', 64, 90);
        const stream = canvas.captureStream(10);
        const recorder = new globalThis.MediaRecorder(stream, { mimeType: 'video/webm' });
        const chunks = [];
        recorder.ondataavailable = (event) => chunks.push(event.data);
        const finished = new Promise((resolve) => {
          recorder.onstop = () => resolve(new globalThis.Blob(chunks, { type: 'video/webm' }));
        });
        recorder.start();
        let frame = 0;
        const drawingFrames = globalThis.setInterval(() => {
          drawing.fillStyle = frame++ % 2 ? '#ffffff' : '#186e88';
          drawing.fillRect(290, 150, 10, 10);
        }, 50);
        await new Promise((resolve) => setTimeout(resolve, 400));
        globalThis.clearInterval(drawingFrames);
        recorder.stop();
        const blob = await finished;
        stream.getTracks().forEach((track) => track.stop());
        return Array.from(new Uint8Array(await blob.arrayBuffer()));
      }),
    );
    const messages = Array.from({ length: 1 }, (_, index) => ({
      id: `message-${index}`,
      channelId: channel.id,
      senderStaffId: index % 2 ? 'staff' : null,
      senderReservationId: index % 2 ? null : 'stay',
      senderName: index % 2 ? 'Linh' : null,
      body:
        index % 2
          ? `Trao đổi ${index}: Nhân viên đã nhận thông tin và sẽ mang khăn lên phòng cho bạn.`
          : `Trao đổi ${index}: Cảm ơn, tôi đang ở trong phòng.`,
      clientMessageId: `original-${index}`,
      createdAt: timestamp,
      updatedAt: timestamp,
      attachments:
        index === 0
          ? [{ id: 'video-1', mediaType: 'video/webm', originalFilename: 'room.webm', sizeBytes: media.length }]
          : [],
    }));
    let attachmentReads = 0;
    const unhandled = [];
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/notification/guest-web-push/config')
        return route.fulfill({ json: { enabled: false, applicationServerKey: null, subscribed: false } });
      if (path === '/api/notification/guest-web-push/acknowledgements') return route.fulfill({ status: 204 });
      await assertGuestCookieTransport(route.request());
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
      if (path === '/api/booking/guest/checkout-request') return route.fulfill({ status: 204 });
      if (path.endsWith('/guest/items') || path.endsWith('/guest/orders'))
        return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path === '/api/task/accommodations/hotel/tasks')
        return json({ items: [task], page: 0, size: 100, hasNext: false });
      if (path.endsWith(`/tasks/${task.id}`)) return json(task);
      if (path.endsWith(`/tasks/${task.id}/activities`)) return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path === '/api/communication/accommodations/hotel/channels')
        return json({ items: [channel], nextAfterId: null });
      if (path.endsWith('/request-channel/messages')) return json(messages);
      if (path.endsWith('/request-channel/stream')) return route.fulfill({ status: 204 });
      if (path.includes('/attachments/')) {
        attachmentReads += 1;
        return route.fulfill({ contentType: 'video/webm', body: media });
      }
      unhandled.push(path);
      return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
    });
    await installGuestSessionFixture(page);
    const claims = Buffer.from(
      JSON.stringify({ sub: 'stay', subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString('base64url');
    const origin = process.env.FE_REQUEST_MEDIA_BROWSER_URL ?? host.origin;
    try {
      await page.goto(`${origin}/#access_token=header.${claims}.signature`);
      await acceptPwaTerms(page, { stay: true });
      await page.getByTestId('request-media-request').click();
      await page.getByRole('button', { name: 'Xem video', exact: true }).waitFor();
      const layoutErrors = [];
      for (const viewport of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        try {
          await assertPwaFitsViewport(page, {
            allowedScrollRegions: ['[role="region"][aria-label="Nội dung yêu cầu"]'],
          });
        } catch (error) {
          layoutErrors.push(`${viewport.width}: ${error.message}`);
        }
        await page.screenshot({ path: resolve(directory, `video-detail-${viewport.width}.png`) });
        const videoAction = page.getByRole('button', { name: 'Xem video', exact: true });
        const labelFits = await videoAction.evaluate((button) => {
          const label = [...button.querySelectorAll('span')].find((element) => element.textContent === 'Xem video');
          return Boolean(label && label.scrollWidth <= label.clientWidth + 1);
        });
        assert.equal(labelFits, true, `video action label is fully readable at ${viewport.width}px`);
      }
      const readsBeforeDownload = attachmentReads;
      const pendingDownload = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Tải xuống', exact: true }).click();
      const downloaded = await pendingDownload;
      assert.equal(downloaded.suggestedFilename(), 'room.webm');
      assert.ok(
        attachmentReads > readsBeforeDownload,
        'compact download still calls authenticated attachment transport',
      );
      await page.getByRole('button', { name: 'Xem video', exact: true }).click();
      await page.getByRole('dialog', { name: 'room.webm', exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'video-fullview-390.png') });
      await page.getByRole('button', { name: 'Đóng xem trước', exact: true }).click();
      messages.splice(0);
      await page.reload();
      await page.getByTestId('request-media-request').click();
      await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
      await page.getByText('Bạn có thể trao đổi thêm với nhân viên tại đây.', { exact: true }).waitFor();
      await page.getByRole('heading', { name: 'Dọn phòng', exact: true }).waitFor();
      const navigation = page.getByRole('tablist', { name: 'Dịch vụ tại phòng', exact: true });
      await navigation.waitFor();
      assert.equal(await navigation.getByRole('tab').count(), 3);
      for (const name of ['Dịch vụ', 'Cửa hàng', 'Trả phòng']) {
        assert.equal(await navigation.getByRole('tab', { name, exact: true }).isVisible(), true);
      }
      await page.evaluate(
        () =>
          new Promise((resolve) => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve))),
      );

      await page.screenshot({ path: resolve(directory, 'assigned-empty-chat-390.png') });
      await page.setViewportSize({ width: 320, height: 568 });
      await assertPwaFitsViewport(page, { allowedScrollRegions: ['[role="log"]'] });
      await page.screenshot({ path: resolve(directory, 'assigned-empty-chat-320.png') });
      await page.getByRole('button', { name: 'Chế độ tối', exact: true }).click();
      await page.screenshot({ path: resolve(directory, 'assigned-empty-chat-dark-320.png') });
      const emptyMessage = page.getByText('Bạn có thể trao đổi thêm với nhân viên tại đây.', { exact: true });
      const messageBounds = await emptyMessage.boundingBox();
      const logBounds = await page.getByRole('log', { name: 'Tin nhắn', exact: true }).boundingBox();
      assert.ok(
        messageBounds &&
          logBounds &&
          messageBounds.y >= logBounds.y &&
          messageBounds.y + messageBounds.height <= logBounds.y + logBounds.height,
        'empty conversation explanation remains fully inside the conversation viewport',
      );
      assert.deepEqual(layoutErrors, [], 'video detail must fit its measured slot');
      assert.deepEqual(unhandled, []);
      assert.deepEqual(errors, []);
    } catch (error) {
      await page.screenshot({ path: resolve(directory, 'media-audit-failure.png'), fullPage: true });
      throw error;
    } finally {
      await browser.close();
    }
  },
  120000,
);
