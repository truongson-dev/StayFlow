import { installGuestSessionFixture, assertGuestCookieTransport } from './pwa-session-fixture.mjs';
import { acceptPwaTerms, assertPwaFitsViewport } from './pwa-browser-controls.mjs';
import { chromium } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';
import { recordClientReports } from './client-reports.mjs';
import { startPwaComponentHost } from './pwa-host';

const enabled = process.env.FE_CHAT_MEDIA_BROWSER_TEST === '1' || Boolean(process.env.FE_CHAT_MEDIA_BROWSER_URL);
let host;
beforeAll(async () => {
  if (enabled && !process.env.FE_CHAT_MEDIA_BROWSER_URL) host = await startPwaComponentHost();
}, 35_000);
afterAll(async () => host?.stop());

it.runIf(enabled)(
  'guest chat previews and sends portrait, landscape and grouped photos without losing the draft',
  async () => {
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/pwa-chat-media');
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
    const imageBytes = await page.evaluate(() => {
      const make = (width, height, color, label) => {
        const canvas = globalThis.document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        context.fillStyle = color;
        context.fillRect(0, 0, width, height);
        context.fillStyle = '#ffffff';
        context.fillRect(12, 12, width - 24, height - 24);
        context.fillStyle = color;
        context.font = '20px sans-serif';
        context.fillText(label, 20, height / 2);
        return canvas.toDataURL('image/png').split(',')[1];
      };
      return { portrait: make(180, 320, '#126a80', 'PORTRAIT'), landscape: make(320, 180, '#c26d29', 'LANDSCAPE') };
    });
    const portrait = Buffer.from(imageBytes.portrait, 'base64');
    const landscape = Buffer.from(imageBytes.landscape, 'base64');
    const photos = new Map([
      ['portrait', portrait],
      ['landscape', landscape],
    ]);
    const attachment = (id) => ({
      id,
      mediaType: 'image/png',
      originalFilename: `${id}.png`,
      sizeBytes: photos.get(id).length,
    });
    const messages = ['portrait', 'landscape'].map((id, index) => ({
      id: `message-${index}`,
      channelId: channel.id,
      senderStaffId: 'staff',
      senderReservationId: null,
      senderName: 'Linh',
      body: null,
      clientMessageId: `original-${index}`,
      createdAt: timestamp,
      updatedAt: timestamp,
      attachments: [attachment(id)],
    }));
    const writes = [];
    let sendFails = true;
    let releaseSend;
    let loadFails = false;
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
      if (path.endsWith('/request-channel/messages')) {
        if (route.request().method() === 'GET') return json(messages);
        const raw = route.request().postData();
        const payload = JSON.parse(raw.match(/\r\n\r\n(\{[^\r]+\})\r\n/)[1]);
        assert.ok(
          raw.includes('portrait.png') && raw.includes('landscape.png'),
          'multipart sends both selected images',
        );
        assert.equal(payload.body, 'Hai ảnh cần kiểm tra.');
        writes.push(payload.clientMessageId);
        if (sendFails) {
          await new Promise((resolve) => {
            releaseSend = resolve;
          });
          return route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE' } });
        }
        const message = {
          ...messages[0],
          id: 'sent-photo-message',
          senderStaffId: null,
          senderReservationId: 'stay',
          senderName: null,
          body: payload.body,
          clientMessageId: payload.clientMessageId,
          attachments: ['portrait', 'landscape']
            .sort((a, b) => raw.indexOf(`${a}.png`) - raw.indexOf(`${b}.png`))
            .map(attachment),
        };
        messages.push(message);
        return json(message);
      }
      if (path.endsWith('/request-channel/stream')) return route.fulfill({ status: 204 });
      if (path.includes('/attachments/')) {
        attachmentReads++;
        if (loadFails) return route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE' } });
        const id = path.split('/').at(-1);
        assert.ok(photos.has(id), 'all media loads address a seeded attachment');
        return route.fulfill({ contentType: 'image/png', body: photos.get(id) });
      }
      unhandled.push(path);
      return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
    });
    const reports = await recordClientReports(page);
    await installGuestSessionFixture(page);
    const claims = Buffer.from(
      JSON.stringify({ sub: 'stay', subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString('base64url');
    const origin = process.env.FE_CHAT_MEDIA_BROWSER_URL ?? host.origin;
    try {
      await page.goto(`${origin}/#access_token=header.${claims}.signature`);
      await acceptPwaTerms(page, { stay: true });
      await page.getByTestId('request-media-request').click();
      await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
      const log = page.getByRole('log', { name: 'Tin nhắn', exact: true });
      const image = (name) => log.locator(`img[alt="${name}.png"]`);
      for (const name of ['portrait', 'landscape']) {
        await expect.poll(() => image(name).evaluate((node) => node.complete && node.naturalWidth > 0)).toBe(true);
        assert.ok(
          (await image(name).getAttribute('src')).startsWith('blob:'),
          'protected photos render authenticated blob URLs',
        );
      }
      assert.ok(attachmentReads >= 2);
      const portraitBox = await image('portrait').boundingBox();
      const landscapeBox = await image('landscape').boundingBox();
      assert.ok(portraitBox.height > portraitBox.width, 'portrait keeps its tall aspect');
      assert.ok(landscapeBox.width > landscapeBox.height, 'landscape keeps its wide aspect');
      assert.equal(await page.getByText(/Tệp đính kèm/).count(), 0);
      await log.evaluate((node) => {
        node.scrollTop = 0;
      });
      await page.screenshot({ path: resolve(directory, 'portrait-image-390.png') });
      await log.evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
      await page.screenshot({ path: resolve(directory, 'landscape-image-390.png') });
      const picker = page.getByLabel('Chi tiết yêu cầu', { exact: true }).locator('input[type="file"]');
      await picker.setInputFiles([
        { name: 'portrait.png', mimeType: 'image/png', buffer: portrait },
        { name: 'landscape.png', mimeType: 'image/png', buffer: landscape },
      ]);
      const input = page.getByRole('textbox', { name: 'Tin nhắn', exact: true });
      await input.fill('Hai ảnh cần kiểm tra.');
      await picker.setInputFiles(
        Array.from({ length: 8 }, (_, index) => ({
          name: `extra-${index}.png`,
          mimeType: 'image/png',
          buffer: landscape,
        })),
      );
      assert.equal(await page.getByRole('button', { name: /^Bỏ tệp .*\.png$/ }).count(), 10);
      await page.setViewportSize({ width: 320, height: 568 });
      await page.waitForFunction(
        () =>
          Math.abs(
            globalThis.document.querySelector('[data-pwa-shell]').getBoundingClientRect().height -
              globalThis.innerHeight,
          ) < 2,
      );
      await page.evaluate(
        () =>
          new Promise((resolve) => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve))),
      );
      assert.equal(
        await page.evaluate(
          () =>
            globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth &&
            globalThis.document.documentElement.scrollHeight <= globalThis.innerHeight + 2,
        ),
        true,
        'ten inline thumbnails never overflow the document',
      );
      await page.screenshot({ path: resolve(directory, 'ten-photo-rail-320.png') });
      for (let index = 0; index < 8; index++)
        await page.getByRole('button', { name: `Bỏ tệp extra-${index}.png`, exact: true }).click();

      const previewButton = page.getByRole('button', { name: 'portrait.png', exact: true });
      const previewBounds = await previewButton.boundingBox();
      const removeBounds = await page.getByRole('button', { name: 'Bỏ tệp portrait.png', exact: true }).boundingBox();
      const center = { x: previewBounds.x + previewBounds.width / 2, y: previewBounds.y + previewBounds.height / 2 };
      assert.equal(
        center.x >= removeBounds.x &&
          center.x <= removeBounds.x + removeBounds.width &&
          center.y >= removeBounds.y &&
          center.y <= removeBounds.y + removeBounds.height,
        false,
        'preview center must not accidentally remove the photo',
      );
      await previewButton.click();
      const viewer = page.getByRole('dialog', { name: 'portrait.png', exact: true });
      await expect
        .poll(() => viewer.locator('img').evaluate((node) => node.complete && node.naturalWidth === 180))
        .toBe(true);
      await page.getByRole('button', { name: 'Đóng xem trước', exact: true }).click();

      assert.equal(await page.getByRole('dialog', { name: /Tệp đã chọn/ }).count(), 0, 'selection stays inline');
      await page.getByRole('button', { name: 'Bỏ tệp portrait.png', exact: true }).click();
      await picker.setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: portrait });
      await page.getByRole('button', { name: 'Chi tiết', exact: true }).click();
      await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
      assert.equal(await input.inputValue(), 'Hai ảnh cần kiểm tra.');
      await page.setViewportSize({ width: 320, height: 568 });
      await assertPwaFitsViewport(page, { allowedScrollRegions: ['[role="log"]'] });
      await page.screenshot({ path: resolve(directory, 'inline-draft-320-light.png') });
      await page.getByRole('button', { name: 'Chế độ tối', exact: true }).click();
      await page.setViewportSize({ width: 390, height: 560 });
      await input.focus();
      await assertPwaFitsViewport(page, { allowedScrollRegions: ['[role="log"]'] });
      await page.screenshot({ path: resolve(directory, 'inline-draft-390-compact-dark.png') });
      await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click();
      await expect.poll(() => writes.length).toBe(1);
      assert.equal(await page.getByRole('button', { name: 'Đang gửi tin nhắn', exact: true }).isDisabled(), true);
      assert.equal(await input.isDisabled(), true);
      releaseSend();
      await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).waitFor();
      assert.equal(await input.inputValue(), 'Hai ảnh cần kiểm tra.', 'failed send retains caption');
      sendFails = false;
      await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click();
      await expect.poll(() => writes.length).toBe(2);
      await page.getByText('Hai ảnh cần kiểm tra.', { exact: true }).waitFor();
      assert.equal(writes[0], writes[1], 'retry preserves the idempotency key');
      assert.equal(messages.filter((message) => message.id === 'sent-photo-message').length, 1);
      await expect.poll(() => input.inputValue()).toBe('');
      await expect
        .poll(() =>
          image('landscape')
            .last()
            .evaluate((node) => node.complete && node.naturalWidth > 0),
        )
        .toBe(true);
      const sentPortrait = await image('portrait').last().boundingBox();
      const sentLandscape = await image('landscape').last().boundingBox();
      assert.ok(
        Math.abs(sentPortrait.y - sentLandscape.y) < 2 && Math.abs(sentPortrait.x - sentLandscape.x) > 30,
        'sent images form a two-column album',
      );
      await page.screenshot({ path: resolve(directory, 'sent-album-390-dark.png') });
      loadFails = true;
      await page.reload();
      await page.getByTestId('request-media-request').click();
      await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
      await log.getByText('Chưa tải được ảnh / video.', { exact: true }).first().waitFor();
      await page.screenshot({ path: resolve(directory, 'authenticated-photo-load-error.png') });
      loadFails = false;
      await log.getByRole('button', { name: 'Thử lại', exact: true }).first().click();
      await expect
        .poll(() =>
          log
            .locator('img')
            .first()
            .evaluate((node) => node.complete && node.naturalWidth > 0),
        )
        .toBe(true);
      // The first send and the reload of the chat are refused with a 503 on purpose.
      await expect.poll(() => [...new Set(reports)]).toEqual(['api_5xx']);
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
