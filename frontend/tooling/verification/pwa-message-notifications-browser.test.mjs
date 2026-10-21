import { installGuestSessionFixture, assertGuestCookieTransport } from './pwa-session-fixture.mjs';
import { acceptPwaTerms, assertPwaFitsViewport } from './pwa-browser-controls.mjs';
import { chromium } from 'playwright';
import { afterAll, beforeAll, it } from 'vitest';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { setInterval, clearInterval } from 'node:timers';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';
import { createProcessStepFixture } from './process-step-fixture.mjs';
import { startPwaComponentHost } from './pwa-host';
const enabled =
  process.env.FE_GUEST_MESSAGE_NOTIFICATIONS_TEST === '1' || Boolean(process.env.FE_GUEST_MESSAGE_NOTIFICATIONS_URL);
let host;
beforeAll(async () => {
  if (enabled && !process.env.FE_GUEST_MESSAGE_NOTIFICATIONS_URL) host = await startPwaComponentHost();
}, 35_000);
afterAll(async () => host?.stop());

it.runIf(enabled)(
  'incoming guest messages alert once, open the right conversation and acknowledge only a visible conversation',
  async () => {
    const browser = await chromium.launch(browserOptions());
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      locale: 'vi-VN',
      isMobile: true,
      hasTouch: true,
    });
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/pwa-message-notifications');
    await mkdir(directory, { recursive: true });
    const historical = '2026-01-01T08:00:00.000Z';
    const taskChannel = '11111111-1111-4111-8111-111111111111';
    const checkoutChannel = '22222222-2222-4222-8222-222222222222';
    const receptionist = '33333333-3333-4333-8333-333333333333';
    const task = {
      id: 'request',
      accommodationId: 'hotel',
      roomId: '304',
      reservationId: 'stay',
      category: 'serving',
      content: 'Xin mang nước lên phòng.',
      status: 'claimed',
      createdByStaffId: null,
      origin: 'manual',
      canClaim: false,
      ownerStaffId: receptionist,
      createdAt: historical,
      updatedAt: historical,
    };
    const channel = (id, taskId) => ({
      id,
      accommodationId: 'hotel',
      taskId,
      checkoutReservationId: taskId ? null : 'stay',
      name: '',
      description: null,
      sortOrder: 0,
      active: true,
      voiceOpen: false,
      createdAt: historical,
      updatedAt: historical,
    });
    const histories = new Map([
      [taskChannel, []],
      [checkoutChannel, []],
    ]);
    let sequence = 0;
    const append = (channelId, body, own = false, createdAt = new Date().toISOString()) => {
      const id = String(++sequence).padStart(6, '0');
      const item = {
        id,
        channelId,
        senderStaffId: own ? null : receptionist,
        senderReservationId: own ? 'stay' : null,
        senderName: own ? null : 'Linh',
        body,
        clientMessageId: id,
        createdAt,
        updatedAt: createdAt,
        attachments: [],
      };
      histories.get(channelId).push(item);
      return item;
    };
    append(taskChannel, 'Tin cũ đã đọc', false, historical);
    append(checkoutChannel, 'Trao đổi cũ với lễ tân', false, historical);
    let reads = 0;
    const acknowledgements = [];
    const unknown = [];
    const errors = [];
    await page.addInitScript(() => {
      globalThis.__guestTestHidden = false;
      Object.defineProperty(globalThis.document, 'visibilityState', {
        configurable: true,
        get: () => (globalThis.__guestTestHidden ? 'hidden' : 'visible'),
      });
    });
    page.on('pageerror', (error) => errors.push(error.message));
    // The guest's screens report their moments to the BPMN case endpoints, as the backend answers them.
    const processSteps = createProcessStepFixture({ now: new Date().toISOString() });
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      await assertGuestCookieTransport(request);
      const url = new URL(request.url());
      const path = url.pathname;
      if (path === '/api/notification/guest-web-push/config')
        return route.fulfill({ json: { enabled: false, applicationServerKey: null, subscribed: false } });
      if (path === '/api/notification/guest-web-push/acknowledgements') {
        acknowledgements.push(...request.postDataJSON().messageIds);
        return route.fulfill({ status: 204 });
      }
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
      if (path === '/api/booking/guest/checkout-request')
        return json({
          initiatedAt: historical,
          triggerSource: 'GUEST',
          progress: {
            scope: 'BOOKING',
            inspectionRequired: false,
            inspectionCompletedAt: null,
            chargesRecordedAt: null,
            invoicePrintedAt: null,
            keyReturnedAt: null,
            finalizedAt: null,
          },
          chat: {
            channelId: checkoutChannel,
            receptionist: { id: receptionist, name: 'Linh lễ tân' },
            readOnly: false,
          },
        });
      if (path.endsWith('/guest/items'))
        return json({
          items: Array.from({ length: 6 }, (_, index) => ({
            id: `item-${index}`,
            name: ['Nước suối', 'Coca-Cola', 'Mì ly', 'Bánh quy', 'Khăn giấy', 'Trà xanh'][index],
            type: 'GOODS',
            group: 'MINIBAR',
            unit: 'chai',
            price: 15000 + index * 1000,
            remaining: 10,
          })),
          page: 0,
          size: 100,
          hasNext: false,
        });
      if (path.endsWith('/guest/orders')) return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path === '/api/task/accommodations/hotel/tasks')
        return json({ items: [task], page: 0, size: 100, hasNext: false });
      if (path.endsWith('/tasks/request')) return json(task);
      if (path.endsWith('/tasks/request/activities')) return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path.endsWith('/tasks/request/attachments')) return json([]);
      if (path === '/api/communication/accommodations/hotel/channels')
        return json({ items: [channel(taskChannel, task.id)], nextAfterId: null });
      if (path.endsWith('/' + checkoutChannel)) return json(channel(checkoutChannel, null));
      if (path.endsWith('/' + taskChannel)) return json(channel(taskChannel, task.id));
      for (const [id, messages] of histories) {
        if (path.endsWith('/' + id + '/messages')) {
          reads++;
          const after = url.searchParams.get('afterId');
          return json(after ? messages.filter((message) => message.id > after) : messages);
        }
        if (path.endsWith('/' + id + '/stream')) return route.fulfill({ status: 204 });
      }
      if (await processSteps.answerRoute(route)) return;
      unknown.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
    });
    await installGuestSessionFixture(page);
    const origin = process.env.FE_GUEST_MESSAGE_NOTIFICATIONS_URL ?? host.origin;
    const claims = Buffer.from(
      JSON.stringify({ sub: 'stay', subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString('base64url');
    const banner = page.getByText('Bạn có tin nhắn mới từ nhân viên.', { exact: true });
    const view = page.getByRole('button', { name: 'Xem trao đổi', exact: true });
    const nav = page.getByRole('tablist', { name: 'Dịch vụ tại phòng', exact: true });
    const serviceTab = nav.getByRole('tab').filter({ hasText: 'Dịch vụ' });
    const checkoutTab = nav.getByRole('tab').filter({ hasText: 'Trả phòng' });
    const hideDocument = async (hidden) =>
      page.evaluate((value) => {
        globalThis.__guestTestHidden = value;
        globalThis.document.dispatchEvent(new globalThis.Event('visibilitychange'));
      }, hidden);
    const settleToast = async () => {
      await page.waitForFunction(() => {
        const toast = globalThis.document.querySelector('[data-toast-layer] [data-state="open"]');
        return toast && Number(globalThis.getComputedStyle(toast).opacity) >= 0.99;
      });
      await banner.evaluate(
        (element) =>
          new Promise((resolve) => {
            let previous = '';
            let stable = 0;
            const frame = () => {
              const rect = element.getBoundingClientRect();
              const current = `${rect.x},${rect.y}`;
              stable = current === previous ? stable + 1 : 0;
              previous = current;
              if (stable >= 3) resolve();
              else globalThis.requestAnimationFrame(frame);
            };
            frame();
          }),
      );
    };
    const waitForPoll = async () => {
      const previous = reads;
      await new Promise((resolve, reject) => {
        const started = Date.now();
        const timer = setInterval(() => {
          if (reads > previous) {
            clearInterval(timer);
            resolve();
          } else if (Date.now() - started > 20000) {
            clearInterval(timer);
            reject(new Error('Notification polling did not read messages'));
          }
        }, 50);
      });
    };
    try {
      await page.goto(`${origin}/#access_token=header.${claims}.signature`);
      await acceptPwaTerms(page, { stay: true });
      await nav.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
      await waitForPoll();
      assert.equal(await banner.count(), 0, 'initial history is baselined without notifications');
      append(taskChannel, 'Tin của chính tôi', true);
      await waitForPoll();
      assert.equal(await banner.count(), 0, 'own messages do not notify');
      await page.setViewportSize({ width: 320, height: 568 });
      append(taskChannel, 'Nhân viên đang mang nước lên.');
      await banner.waitFor({ timeout: 20000 });
      assert.match(await serviceTab.innerText(), /1/, 'Services tab identifies the unread conversation');
      await assertPwaFitsViewport(page);
      await settleToast();
      await page.screenshot({ animations: 'disabled', path: resolve(directory, 'shop-unread-message-320.png') });
      await page.locator('[data-toast-layer]').getByRole('button', { name: 'Đóng', exact: true }).click();
      await banner.waitFor({ state: 'hidden' });
      assert.match(await serviceTab.innerText(), /1/, 'dismissing a banner keeps the unread count');
      await waitForPoll();
      assert.equal(await banner.count(), 0, 'polling does not replay the dismissed message banner');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('button', { name: 'Chế độ tối', exact: true }).click();
      append(taskChannel, 'Nhân viên xác nhận giao nước tại cửa.');
      await banner.waitFor({ timeout: 20000 });
      assert.match(await serviceTab.innerText(), /2/, 'a later reply restores the banner and increments unread');
      await settleToast();
      assert.equal(
        await page.locator('[data-testid^="minimart-item-"]').count(),
        6,
        'notification overlay preserves six catalog products',
      );
      await page.screenshot({ animations: 'disabled', path: resolve(directory, 'shop-unread-message-dark-390.png') });
      await view.click();
      await page.getByText('Nhân viên đang mang nước lên.', { exact: true }).waitFor();
      await page.getByText('Nhân viên xác nhận giao nước tại cửa.', { exact: true }).waitFor();
      await banner.waitFor({ state: 'hidden' });
      assert.doesNotMatch(await serviceTab.innerText(), /\d/, 'reading clears the Services unread count');
      const visibleMessage = append(taskChannel, 'Tôi đã đến cửa phòng.');
      await page.getByText('Tôi đã đến cửa phòng.', { exact: true }).waitFor({ timeout: 20000 });
      assert.equal(
        await banner.count(),
        0,
        'an incoming message in the visible conversation is read without another banner',
      );
      await new Promise((resolve, reject) => {
        const started = Date.now();
        const timer = setInterval(() => {
          if (acknowledgements.includes(visibleMessage.id)) {
            clearInterval(timer);
            resolve();
          } else if (Date.now() - started > 10000) {
            clearInterval(timer);
            reject(new Error('Visible staff message was not acknowledged'));
          }
        }, 50);
      });
      assert.ok(acknowledgements.includes(visibleMessage.id), 'visible staff message is acknowledged server-side');
      await nav.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
      append(checkoutChannel, 'Lễ tân đã chuẩn bị xong hóa đơn.');
      await banner.waitFor({ timeout: 20000 });
      await view.click();
      await page.getByText('Lễ tân đã chuẩn bị xong hóa đơn.', { exact: true }).waitFor();
      assert.equal(
        await checkoutTab.getAttribute('aria-selected'),
        'true',
        'checkout notification targets the receptionist conversation',
      );
      await banner.waitFor({ state: 'hidden' });
      await page.screenshot({ path: resolve(directory, 'checkout-notification-opened.png') });
      await nav.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
      append(taskChannel, 'Tin cần đọc khi quay lại màn hình.');
      await banner.waitFor({ timeout: 20000 });
      await hideDocument(true);
      const hiddenMessage = append(taskChannel, 'Tin đến khi màn hình đang ẩn.');
      await serviceTab.click();
      if (await page.getByTestId('request-request').isVisible()) await page.getByTestId('request-request').click();
      const localChatTab = page.getByRole('button', { name: /^Trao đổi(?: \(\d+\))?$/ });
      assert.match(await localChatTab.innerText(), /\(\d+\)/, 'local chat tab identifies the unread conversation');
      await localChatTab.click();
      assert.match(await serviceTab.innerText(), /1/, 'hidden document never acknowledges a mounted conversation');
      assert.equal(
        acknowledgements.includes(hiddenMessage.id),
        false,
        'hidden document does not acknowledge newly received staff messages',
      );
      await hideDocument(false);
      await page.getByText('Tin cần đọc khi quay lại màn hình.', { exact: true }).waitFor();
      await page.waitForFunction(
        () => !globalThis.document.getElementById('guest-tab-services')?.textContent.includes('1'),
      );
      assert.equal(
        await localChatTab.innerText(),
        'Trao đổi',
        'reading clears the local chat count through the existing acknowledgement',
      );
      await nav.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
      append(taskChannel, 'Tin mới trước khi mở lại ứng dụng.');
      await banner.waitFor({ timeout: 20000 });
      await page.reload();
      await nav.waitFor();
      await waitForPoll();
      assert.equal(await banner.count(), 0, 'page reload baselines existing history instead of replaying old alerts');
      assert.deepEqual(unknown, []);
      assert.deepEqual(errors, []);
    } catch (error) {
      await page.screenshot({ path: resolve(directory, 'failure.png') });
      throw error;
    } finally {
      try {
        // Finish cookie assertions in polling routes before closing their page.
        await page.unrouteAll({ behavior: 'wait' });
      } finally {
        await browser.close();
      }
    }
  },
  120_000,
);
