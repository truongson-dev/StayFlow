import { installGuestSessionFixture, assertGuestCookieTransport, guestIdentity } from './pwa-session-fixture.mjs';
import { acceptPwaTerms } from './pwa-browser-controls.mjs';
import { chromium } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';
import { recordClientReports } from './client-reports.mjs';
import { createProcessStepFixture } from './process-step-fixture.mjs';
import { startPwaComponentHost } from './pwa-host';
const enabled = process.env.FE_GUEST_WEB_PUSH_TEST === '1' || Boolean(process.env.FE_GUEST_WEB_PUSH_URL);
let host;
beforeAll(async () => {
  if (enabled && !process.env.FE_GUEST_WEB_PUSH_URL) host = await startPwaComponentHost();
}, 35_000);
afterAll(async () => host?.stop());

it.runIf(enabled)(
  'guest Web Push requires explicit permission and resolves notifications within the current stay',
  async () => {
    const browser = await chromium.launch(browserOptions());
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      locale: 'vi-VN',
      isMobile: true,
      hasTouch: true,
    });
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/pwa-web-push');
    await mkdir(directory, { recursive: true });
    const identity = { ...guestIdentity };
    let enabledAtHotel = true;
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
      checkoutReservationId: taskId ? null : identity.id,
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
    const acknowledgements = [];
    const subscriptions = [];
    let subscribed = false;
    let registrationFails = false;
    const unknown = [];
    const errors = [];
    await page.addInitScript(() => {
      globalThis.__pushPermissionRequests = 0;
      globalThis.__pushActivation = [];
      globalThis.__pushSubscriptions = 0;
      globalThis.__pushUnsubscribes = 0;
      let permission =
        globalThis.sessionStorage.getItem('__fixturePushMode') === 'denied'
          ? 'denied'
          : (globalThis.sessionStorage.getItem('__fixturePushPermission') ?? 'default');
      globalThis.__pushPermissionChoice = 'granted';
      let subscription = null;
      Object.defineProperty(globalThis.Notification, 'permission', { get: () => permission });
      globalThis.Notification.requestPermission = async () => {
        globalThis.__pushPermissionRequests++;
        globalThis.__pushActivation.push(globalThis.navigator.userActivation.isActive);
        permission = globalThis.__pushPermissionChoice;
        globalThis.sessionStorage.setItem('__fixturePushPermission', permission);
        return permission;
      };
      const makeSubscription = (options) => {
        const payload = {
          endpoint: 'https://fcm.googleapis.com/fcm/send/synthetic-browser-test',
          keys: { p256dh: 'synthetic-public-key', auth: 'synthetic-auth' },
        };
        return {
          ...payload,
          options,
          toJSON: () => payload,
          unsubscribe: async () => {
            globalThis.__pushUnsubscribes++;
            subscription = null;
            globalThis.sessionStorage.removeItem('__fixturePushKey');
            return true;
          },
        };
      };
      const previousKey = globalThis.sessionStorage.getItem('__fixturePushKey');
      if (previousKey)
        subscription = makeSubscription({
          applicationServerKey: new Uint8Array(JSON.parse(previousKey)),
          userVisibleOnly: true,
        });
      globalThis.PushManager.prototype.getSubscription = async () => subscription;
      globalThis.PushManager.prototype.subscribe = async (options) => {
        if (!options.userVisibleOnly || !options.applicationServerKey) throw new Error('Invalid push options');
        globalThis.__pushSubscriptions++;
        globalThis.sessionStorage.setItem('__fixturePushKey', JSON.stringify(Array.from(options.applicationServerKey)));
        subscription = makeSubscription(options);
        return subscription;
      };
      if (globalThis.sessionStorage.getItem('__fixturePushMode') === 'unsupported') delete globalThis.PushManager;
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
      await assertGuestCookieTransport(request, identity.id);
      const url = new URL(request.url());
      const path = url.pathname;
      const json = (value) => route.fulfill({ json: value });
      const pushRoot = '/api/notification/guest-web-push';
      if (path === `${pushRoot}/config`)
        return json({
          enabled: enabledAtHotel,
          applicationServerKey: enabledAtHotel ? 'B' + 'A'.repeat(86) : null,
          subscribed,
        });
      if (path === `${pushRoot}/subscription` && request.method() === 'PUT') {
        if (registrationFails) return route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE' } });
        subscriptions.push(request.postDataJSON());
        subscribed = true;
        return route.fulfill({ status: 204 });
      }
      if (path === `${pushRoot}/subscription` && request.method() === 'DELETE') {
        subscribed = false;
        return route.fulfill({ status: 204 });
      }
      if (path === `${pushRoot}/acknowledgements`) {
        acknowledgements.push(...request.postDataJSON().messageIds);
        return route.fulfill({ status: 204 });
      }
      if (path === `${pushRoot}/notifications/current-task`)
        return json({ taskId: task.id, checkoutReservationId: null, channelId: taskChannel, messageId: '000001' });
      if (path === `${pushRoot}/notifications/current-checkout`)
        return json({
          taskId: null,
          checkoutReservationId: identity.id,
          channelId: checkoutChannel,
          messageId: '000002',
        });
      if (path.startsWith(`${pushRoot}/notifications/`))
        return route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } });
      if (path === '/api/authentication/me') return json(identity);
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
          const after = url.searchParams.get('afterId');
          return json(after ? messages.filter((message) => message.id > after) : messages);
        }
        if (path.endsWith('/' + id + '/stream')) return route.fulfill({ status: 204 });
      }
      if (await processSteps.answerRoute(route)) return;
      unknown.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
    });
    const reports = await recordClientReports(page);
    await installGuestSessionFixture(page, { identity });
    const origin = process.env.FE_GUEST_WEB_PUSH_URL ?? host.origin;
    // Permission and subscription are controlled at browser boundaries; the app and worker remain real.
    // This is not a real Android/provider delivery test.
    const popup = page.getByRole('dialog', { name: 'Bật thông báo?', exact: true });
    const enter = async (newStay = false, agree = true) => {
      if (newStay) {
        identity.id = `stay-${Date.now()}`;
        task.reservationId = identity.id;
      }
      const freshClaims = Buffer.from(
        JSON.stringify({ sub: identity.id, subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
      ).toString('base64url');
      await page.goto(`${origin}/#access_token=header.${freshClaims}.signature`);
      if (agree) await acceptPwaTerms(page, { stay: true });
      if (agree) await page.getByRole('tablist', { name: 'Dịch vụ tại phòng', exact: true }).waitFor();
    };
    const leave = async () => {
      await page.getByRole('button', { name: 'Thoát', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Thoát khỏi phòng?', exact: true })
        .getByRole('button', { name: 'Thoát', exact: true })
        .click();
      await page.getByRole('button', { name: 'Quét mã QR', exact: true }).waitFor();
      subscribed = false;
    };
    const service = page.getByRole('tablist', { name: 'Dịch vụ tại phòng', exact: true });
    const storeTab = service.getByRole('tab').filter({ hasText: 'Cửa hàng' });
    const noAppPrompt = async () => {
      assert.equal(await popup.count(), 0, 'there is no application opt-in modal');
      assert.equal(
        await page.getByRole('button', { name: 'Thông báo tin nhắn', exact: true }).count(),
        0,
        'there is no notification bell',
      );
    };
    try {
      await page.setViewportSize({ width: 320, height: 568 });
      await enter(false, false);
      const terms = page.getByRole('checkbox', { name: 'Tôi đồng ý với Điều khoản sử dụng', exact: true });
      await terms.waitFor();
      assert.equal(await page.evaluate(() => globalThis.__pushPermissionRequests), 0);
      await page.evaluate(() => {
        globalThis.__pushPermissionChoice = 'default';
      });
      await terms.click();
      assert.equal(
        await page.evaluate(() => globalThis.__pushPermissionRequests),
        0,
        'checking terms does not invoke native permission',
      );
      await page.getByRole('button', { name: 'Đồng ý và tiếp tục', exact: true }).click();
      await service.waitFor();
      await expect.poll(() => page.evaluate(() => globalThis.__pushPermissionRequests)).toBe(1);
      assert.deepEqual(await page.evaluate(() => globalThis.__pushActivation), [true]);
      await noAppPrompt();
      assert.equal(subscriptions.length, 0);
      await page.screenshot({ animations: 'disabled', path: resolve(directory, 'native-entry-320-light.png') });
      await page.reload();
      await service.waitFor();
      await storeTab.click();
      assert.equal(
        await page.evaluate(() => globalThis.__pushPermissionRequests),
        0,
        'dismissal cooldown survives reload and real interaction',
      );
      await leave();
      await enter(true);
      await noAppPrompt();
      assert.equal(
        await page.evaluate(() => globalThis.__pushPermissionRequests),
        0,
        'restored stay waits for an actual interaction',
      );
      await storeTab.evaluate((element) => element.click());
      assert.equal(
        await page.evaluate(() => globalThis.__pushPermissionRequests),
        0,
        'synthetic DOM click never invokes native permission',
      );
      const decisionsBeforeSuccess = await page.evaluate(() =>
        globalThis.localStorage.getItem('stayflow:push-prompt-decisions'),
      );
      await storeTab.click();
      await expect.poll(() => subscriptions.length).toBe(1);
      assert.equal(await page.evaluate(() => globalThis.__pushPermissionRequests), 1);
      assert.deepEqual(await page.evaluate(() => globalThis.__pushActivation), [true]);
      await storeTab.click();
      assert.equal(
        await page.evaluate(() => globalThis.__pushPermissionRequests),
        1,
        'repeated interaction never duplicates native prompt',
      );
      assert.equal(
        await page.evaluate(() => globalThis.localStorage.getItem('stayflow:push-prompt-decisions')),
        decisionsBeforeSuccess,
        'successful subscription creates no refusal cooldown',
      );
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('button', { name: 'Chế độ tối', exact: true }).click();
      await page.screenshot({ animations: 'disabled', path: resolve(directory, 'native-entry-390-dark.png') });
      const workers = page.context().serviceWorkers();
      assert.equal(workers.length, 1, 'the actual push worker is registered');
      const worker = workers[0];
      assert.ok(worker.url().endsWith('/guest-push-sw.js'));
      await worker.evaluate(() => {
        globalThis.__notifications = [];
        globalThis.registration.showNotification = async (title, options) => {
          globalThis.__notifications.push({ title, ...options });
        };
      });
      await worker.evaluate(async () => {
        const pending = [];
        const event = new globalThis.Event('push');
        Object.defineProperties(event, {
          data: {
            value: {
              json: () => ({
                type: 'GUEST_CHAT_MESSAGE',
                notificationId: 'current-task',
                body: 'PRIVATE MESSAGE MUST NOT LEAK',
              }),
            },
          },
          waitUntil: { value: (promise) => pending.push(promise) },
        });
        globalThis.dispatchEvent(event);
        await Promise.all(pending);
      });
      const notifications = await worker.evaluate(() => globalThis.__notifications);
      assert.equal(notifications.length, 1);
      assert.equal(notifications[0].title, 'StayFlow');
      assert.doesNotMatch(JSON.stringify(notifications), /PRIVATE MESSAGE/);
      assert.deepEqual(notifications[0].data, { notificationId: 'current-task' });
      assert.deepEqual(
        await worker.evaluate(() => globalThis.caches.keys()),
        [],
        'worker stores no guest API/media cache',
      );
      await worker.evaluate(async () => {
        const actualClients = await globalThis.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const original = globalThis.clients.matchAll.bind(globalThis.clients);
        globalThis.clients.matchAll = async () =>
          actualClients.map((client) => ({
            url: client.url,
            focus: async () => {},
            postMessage: (message, transfer) => client.postMessage(message, transfer),
            navigate: (url) => client.navigate(url),
          }));
        const pending = [];
        const event = new globalThis.Event('notificationclick');
        Object.defineProperties(event, {
          notification: { value: { data: { notificationId: 'current-task' }, close: () => {} } },
          waitUntil: { value: (promise) => pending.push(promise) },
        });
        try {
          globalThis.dispatchEvent(event);
          await Promise.all(pending);
        } finally {
          globalThis.clients.matchAll = original;
        }
      });
      await page.getByText('Tin cũ đã đọc', { exact: true }).waitFor();
      await page.goto(`${origin}/?guestNotification=current-task`);
      await page.getByText('Tin cũ đã đọc', { exact: true }).waitFor();
      assert.equal(new URL(page.url()).searchParams.has('guestNotification'), false, 'opaque marker consumed once');
      await page.goto(`${origin}/?guestNotification=current-checkout`);
      await page.getByText('Trao đổi cũ với lễ tân', { exact: true }).waitFor();
      await page.goto(`${origin}/?guestNotification=stale-other-stay`);
      await page.getByRole('tablist', { name: 'Dịch vụ tại phòng', exact: true }).waitFor();
      assert.equal(
        await page.getByText('Tin cũ đã đọc', { exact: true }).isVisible(),
        false,
        'stale target cannot open an old conversation',
      );
      assert.equal(
        await page.evaluate(() => globalThis.__pushPermissionRequests),
        0,
        'restoring a stay never prompts or subscribes',
      );
      await page
        .getByText('Cuộc trao đổi này không còn khả dụng trong phiên lưu trú hiện tại.', { exact: true })
        .waitFor();
      await page.locator('[data-toast-layer]').getByRole('button', { name: 'Đóng', exact: true }).click();

      const countBeforeAdoption = subscriptions.length;
      await leave();
      await enter();
      await expect.poll(() => subscriptions.length).toBe(countBeforeAdoption + 1);
      assert.equal(
        await page.evaluate(() => globalThis.__pushPermissionRequests),
        0,
        'already granted permission rebinds a replacement session without another prompt',
      );
      await noAppPrompt();
      await page.reload();
      await service.waitFor();
      assert.equal(subscriptions.length, countBeforeAdoption + 1, 'bound session reload never duplicates registration');
      await leave();
      await page.evaluate(() => globalThis.sessionStorage.removeItem('__fixturePushPermission'));
      await page.reload();
      await enter(true);
      await page.evaluate(() => {
        globalThis.__pushPermissionChoice = 'denied';
      });
      await storeTab.click();
      await expect.poll(() => page.evaluate(() => globalThis.__pushPermissionRequests)).toBe(1);
      await page.reload();
      await service.waitFor();
      await storeTab.click();
      assert.equal(
        await page.evaluate(() => globalThis.__pushPermissionRequests),
        0,
        'denial never repeats native permission',
      );
      await leave();
      await page.evaluate(() => globalThis.sessionStorage.setItem('__fixturePushPermission', 'granted'));
      await page.reload();
      registrationFails = true;
      await enter(true);
      await page.getByText('Chưa cập nhật được thông báo. Vui lòng thử lại.', { exact: true }).waitFor();
      assert.equal(subscribed, false);
      registrationFails = false;
      await page.locator('[data-toast-layer]').getByRole('button', { name: 'Thử lại', exact: true }).click();
      await expect.poll(() => subscribed).toBe(true);
      assert.equal(
        await page.evaluate(() => globalThis.__pushPermissionRequests),
        0,
        'granted retry does not ask permission again',
      );
      for (const mode of ['disabled', 'denied', 'unsupported']) {
        await leave();
        enabledAtHotel = mode !== 'disabled';
        await page.evaluate((value) => globalThis.sessionStorage.setItem('__fixturePushMode', value), mode);
        await page.reload();
        await enter(true);
        await storeTab.click();
        await noAppPrompt();
        assert.equal(
          await page.evaluate(() => globalThis.__pushPermissionRequests),
          0,
          `${mode} never invokes unusable permission`,
        );
      }
      assert.deepEqual(unknown, []);
      assert.deepEqual(errors, []);
      // The first registration is refused with a 503 on purpose.
      await expect.poll(() => [...new Set(reports)]).toEqual(['api_5xx']);
    } catch (error) {
      await page.screenshot({ path: resolve(directory, 'failure.png') });
      throw error;
    } finally {
      await browser.close();
    }
  },
  120_000,
);
