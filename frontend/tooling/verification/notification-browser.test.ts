import { listenExtensionFixture } from './socket-relay.mjs';
import { appUpdateFixture } from './app-update-fixture.mjs';
import { browserOptions } from './browser-fixture';
import { createServer, type ServerResponse } from 'node:http';
import { resolve, join } from 'node:path';
import { cp, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { sessionStorageKey } from '../../packages/features/remember-session';

const fixtureApiOrigin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;

declare const chrome: {
  storage: {
    local: { set(value: Record<string, string>): Promise<void>; remove(key: string): Promise<void> };
    session: { get(key: string): Promise<Record<string, string>> };
  };
  runtime: { sendMessage(value: Record<string, unknown>): Promise<unknown> };
  offscreen: { hasDocument(): Promise<boolean> };
  action: { getBadgeText(value: Record<string, never>): Promise<string> };
  notifications: { getAll(): Promise<Record<string, boolean>> };
};

// Build the extension for http://localhost:18763, accommodation hotel. Uses an isolated browser and HTTP fixture only.
it.runIf(process.env.NOTIFICATION_BROWSER_TEST === '1')(
  'keeps unread state and delivers new notifications with the panel closed',
  async () => {
    let permissions: string[] = [];
    let identityType = 'STAFF';
    let onDuty = false;
    let notificationFailure: string | null = null;
    // The EXTENSION release the backend publishes; none until the update step.
    let release: { version: string; build: string } | null = null;
    const streams = new Set<ServerResponse>();
    const reads: string[] = [];
    const messages = [
      {
        id: 'old',
        kind: 'TASK_ASSIGNED',
        requestId: 'task-old',
        title: 'Existing notification',
        body: 'Existing body',
        createdAt: new Date(Date.now() - 60_000).toISOString(),
        readAt: null as string | null,
        pushStatus: 'NOT_REQUESTED',
      },
    ];
    const session = () => ({
      status: 'AUTHENTICATED',
      accessToken: 'fixture-access',
      refreshToken: 'fixture-refresh',
      tokenType: 'Bearer',
      serverTime: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    const publish = () => {
      for (const stream of streams) stream.write('event: resync\ndata: {"staffId":"staff"}\n\n');
    };
    const requests: string[] = [];
    const server = createServer((req, res) => {
      const url = new URL(req.url!, fixtureApiOrigin);
      requests.push(`${req.method} ${url.pathname}`);
      const json = (data: unknown) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(data));
      };
      if (url.pathname.includes('/api/notification/') && (!onDuty || notificationFailure)) {
        if (notificationFailure === 'NETWORK_FAILURE') {
          req.destroy();
          return;
        }
        res.statusCode = 403;
        json({ code: notificationFailure ?? 'WORK_SHIFT_REQUIRED', message: 'Fixture refusal' });
        return;
      }
      if (url.pathname.endsWith('/stream')) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(': connected\n\n');
        streams.add(res);
        req.on('close', () => streams.delete(res));
        return;
      }
      if (url.pathname.endsWith('/refresh')) {
        json(session());
        return;
      }
      if (url.pathname === '/api/staff/accommodations/hotel/work-shifts/current/start') {
        onDuty = true;
        json({
          shift: {
            id: 'shift',
            staffId: 'staff',
            accommodationId: 'hotel',
            startedAt: new Date().toISOString(),
            expectedEndAt: new Date(Date.now() + 8 * 3600_000).toISOString(),
            endedAt: null,
          },
          serverTime: new Date().toISOString(),
          durationOptions: [4, 8, 12],
          customDuration: { minMinutes: 60, maxMinutes: 720, stepMinutes: 30 },
        });
        return;
      }
      if (url.pathname === '/api/staff/accommodations/hotel/work-shifts/current') {
        json({
          shift:
            identityType === 'STAFF' && onDuty
              ? {
                  id: 'shift',
                  staffId: 'staff',
                  accommodationId: 'hotel',
                  startedAt: new Date(Date.now() - 3600_000).toISOString(),
                  expectedEndAt: new Date(Date.now() + 7200_000).toISOString(),
                  endedAt: null,
                }
              : null,
          serverTime: new Date().toISOString(),
          durationOptions: [4, 8, 12],
          customDuration: { minMinutes: 60, maxMinutes: 720, stepMinutes: 30 },
        });
        return;
      }
      const update = appUpdateFixture(url.pathname, release);
      if (update) return json(update);
      if (url.pathname.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
      if (url.pathname === '/api/authentication/me') {
        json({
          type: identityType,
          id: 'staff',
          accommodationId: 'hotel',
          email: 'fixture@example.test',
          name: 'Fixture',
          roleCodes: ['receptionist'],
          permissionCodes: [],
          accommodationName: null,
          roomCode: null,
        });
        return;
      }
      if (url.pathname === '/api/authorization/accommodations/hotel/me') {
        json({
          type: identityType,
          id: 'staff',
          accommodationId: 'hotel',
          revision: 1,
          roleCodes: ['receptionist'],
          permissionCodes: permissions,
          delegatablePermissionCodes: [],
          requiresWorkShiftCodes: [],
        });
        return;
      }
      if (url.pathname.endsWith('/unread-count')) {
        json({ count: messages.filter((item) => !item.readAt).length });
        return;
      }
      if (url.pathname.endsWith('/read-all')) {
        reads.push('all');
        messages.forEach((item) => {
          item.readAt = new Date().toISOString();
        });
        json({ updated: messages.length });
        publish();
        return;
      }
      if (url.pathname.endsWith('/read')) {
        const id = url.pathname.split('/').at(-2)!;
        reads.push(id);
        const item = messages.find((item) => item.id === id);
        if (!item) {
          res.writeHead(404);
          res.end();
          return;
        }
        item.readAt = new Date().toISOString();
        res.writeHead(204);
        res.end();
        publish();
        return;
      }
      if (url.pathname.endsWith('/notifications')) {
        json({
          items: messages
            .filter((item) => url.searchParams.get('unreadOnly') !== 'true' || !item.readAt)
            .slice()
            .reverse(),
          nextCursor: null,
        });
        return;
      }
      res.statusCode = 404;
      json({ message: 'Fixture endpoint not provided' });
    });
    await listenExtensionFixture(server, fixtureApiOrigin);
    const extension = await mkdtemp(join(tmpdir(), 'notification-extension-'));
    await cp(resolve(process.env.FE_CHECKIN_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3'), extension, {
      recursive: true,
    });
    // Observe actual Chrome calls; only the native click event is synthesized, not its handler or app navigation.
    const instrument = `
    globalThis.notificationTest = { clicks: [], sounds: 0, shows: 0 };
    const addClick = chrome.notifications.onClicked.addListener.bind(chrome.notifications.onClicked);
    chrome.notifications.onClicked.addListener = listener => { globalThis.notificationTest.clicks.push(listener); addClick(listener); };
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (...args) => { if (args[0]?.type === 'NOTIFICATION_PLAY_AUDIO') globalThis.notificationTest.sounds++; return send(...args); };
    const show = chrome.notifications.create.bind(chrome.notifications);
    chrome.notifications.create = (...args) => { globalThis.notificationTest.shows++; return show(...args); };
  `;
    await writeFile(
      join(extension, 'background.js'),
      instrument + (await readFile(join(extension, 'background.js'), 'utf8')),
    );

    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserOptions(),
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      const id = new URL(worker.url()).host;
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`chrome-extension://${id}/sidepanel.html`);
      await page.evaluate(
        async ({ key, value }) => {
          await chrome.storage.local.set({ [key]: value });
        },
        {
          key: sessionStorageKey(fixtureApiOrigin, 'global'),
          value: JSON.stringify({ version: 1, id: 'fixture-session', savedAt: Date.now(), session: session() }),
        },
      );
      await page.reload();
      await expect
        .poll(async () => (await page.locator('body').innerText()).includes('fixture@example.test'), {
          timeout: 15_000,
        })
        .toBe(true);
      await page.setViewportSize({ width: 720, height: 900 });
      await page
        .getByRole('button', { name: /Thông báo/ })
        .first()
        .click();
      await page.getByText('Nghỉ ngơi một chút nhé', { exact: true }).waitFor();
      await page.evaluate(() => chrome.runtime.sendMessage({ type: 'NOTIFICATION_WAKE' }));
      expect(requests.filter((path) => path.includes('/api/notification/'))).toEqual([]);
      expect(await page.getByRole('button', { name: 'Thử lại', exact: true }).count()).toBe(0);
      expect(await page.locator('[data-toast-layer] [data-state="open"]').count()).toBe(0);
      await page.screenshot({ path: '../artifacts/notification-verification/shift-01-off-duty.png' });
      // A newer published release shows the slim banner above the content, including outside a work shift. This
      // unpacked copy cannot update through Chrome, so its action opens the zip guide.
      const updateReads = () => requests.filter((path) => path.includes('/app-updates/public/EXTENSION')).length;
      release = { version: '999.0.0', build: '999.0.0' };
      await page.reload();
      const update = page.getByRole('button', { name: 'Hướng dẫn cập nhật', exact: true });
      await update.waitFor();
      expect(await page.locator('#operations-content').getByText('Có bản extension mới 999.0.0').count()).toBe(0);
      await update.click();
      const updateDialog = page.getByRole('dialog', { name: 'Cập nhật extension trong 3 bước' });
      await updateDialog.waitFor();
      await expect.poll(() => updateDialog.evaluate((node) => getComputedStyle(node).opacity)).toBe('1');
      await page.screenshot({ path: '../artifacts/notification-verification/extension-update-prompt.png' });
      await page.keyboard.press('Escape');
      await updateDialog.waitFor({ state: 'hidden' });
      // Closing the banner hides this release only; nothing is read again for it.
      const readsBefore = updateReads();
      await page.getByRole('button', { name: 'Ẩn thông báo cập nhật', exact: true }).click();
      await update.waitFor({ state: 'hidden' });
      expect(updateReads()).toBe(readsBefore);

      expect(
        await page.locator('#operations-page').getByRole('button', { name: 'Bắt đầu ca', exact: true }).count(),
      ).toBe(0);
      await page.getByRole('button', { name: 'Bắt đầu ca làm việc', exact: true }).click();
      const shiftDialog = page.getByRole('dialog', { name: 'Bắt đầu ca', exact: true });
      await shiftDialog.waitFor();
      await shiftDialog.getByRole('radio', { name: '8 giờ', exact: true }).click();
      await expect
        .poll(() => shiftDialog.getByRole('button', { name: 'Bắt đầu ca', exact: true }).isEnabled())
        .toBe(true);
      await page.screenshot({ path: '../artifacts/notification-verification/shift-02-start-dialog.png' });
      await shiftDialog.getByRole('button', { name: 'Bắt đầu ca', exact: true }).click();
      await expect.poll(() => requests.some((path) => path.endsWith('/notifications')), { timeout: 10_000 }).toBe(true);
      await page
        .getByRole('button', { name: /Thông báo/ })
        .first()
        .click();
      await page.getByText('Existing notification', { exact: true }).waitFor();
      await page.screenshot({ path: '../artifacts/notification-verification/shift-03-inbox-restored.png' });
      const layout = await page.getByText('Existing notification', { exact: true }).evaluate((item) => {
        let list: HTMLElement | null = item.parentElement;
        while (list && getComputedStyle(list).overflowY !== 'auto') list = list.parentElement;
        if (!list) throw new Error('Notification scroll area missing');
        const filters = list.previousElementSibling;
        if (!filters) throw new Error('Notification filters missing');
        const top = filters.getBoundingClientRect().top;
        const height = list.clientHeight;
        const spacer = document.createElement('div');
        spacer.style.minHeight = '2000px';
        list.append(spacer);
        list.scrollTop = 300;
        const scrolled = list.scrollTop;
        const fixed = filters.getBoundingClientRect().top === top;
        spacer.remove();
        list.scrollTop = 0;
        return { height, scrolled, fixed };
      });
      expect(layout.height).toBeGreaterThan(100);
      expect(layout.scrolled).toBeGreaterThan(0);
      expect(layout.fixed).toBe(true);
      await page.screenshot({ path: '../artifacts/notification-verification/docked-notification-list.png' });
      expect(reads).toEqual([]);
      await page.getByRole('button', { name: 'Mở: Existing notification' }).first().click();
      await expect.poll(() => reads).toEqual(['old']);
      expect(messages[0]!.readAt).not.toBeNull();
      expect(await page.evaluate(() => chrome.runtime.sendMessage({ type: 'NOTIFICATION_TEST' }))).toEqual({
        ok: true,
      });
      expect(await worker.evaluate(() => chrome.offscreen.hasDocument())).toBe(true);
      expect(
        await page.evaluate(() => chrome.runtime.sendMessage({ type: 'NOTIFICATION_SOUND', enabled: false })),
      ).toEqual({ ok: true, enabled: false });
      await expect
        .poll(async () => worker.evaluate(() => chrome.action.getBadgeText({})), { timeout: 10_000 })
        .toBe('');
      await page.close();
      messages.push({
        ...messages[0]!,
        id: 'new',
        title: 'Arrived with panel closed',
        createdAt: new Date().toISOString(),
        readAt: null,
      });
      publish();
      await expect
        .poll(async () => worker.evaluate(() => chrome.action.getBadgeText({})), { timeout: 15_000 })
        .toBe('1');
      await expect
        .poll(
          async () =>
            worker.evaluate(async () =>
              Object.keys(
                JSON.parse(
                  (await chrome.storage.session.get('stayflow.notification.inbox.v1'))['stayflow.notification.inbox.v1']!,
                ).alerts,
              ),
            ),
          { timeout: 10_000 },
        )
        .toContain('stayflow.notification.new');
      const state = await worker.evaluate(
        async () => (await chrome.storage.session.get('stayflow.notification.inbox.v1'))['stayflow.notification.inbox.v1'],
      );
      expect(JSON.parse(state!).alerts['stayflow.notification.new'].notification.id).toBe('new');
      await expect
        .poll(async () => worker.evaluate(() => chrome.notifications.getAll()))
        .toHaveProperty('stayflow.notification.new');
      const reopened = await context.newPage();
      await reopened.goto(`chrome-extension://${id}/sidepanel.html`);
      await reopened
        .getByRole('button', { name: /Thông báo/ })
        .first()
        .click();
      await reopened.getByText('Arrived with panel closed', { exact: true }).waitFor();
      expect(reads).toEqual(['old']);
      await reopened.getByRole('button', { name: 'Đọc tất cả', exact: true }).click();
      await expect.poll(() => reads).toEqual(['old', 'all']);
      await reopened.getByRole('button', { name: 'Cài đặt', exact: true }).click();
      await reopened.getByRole('button', { name: 'Âm thanh thông báo', exact: true }).click();
      await expect.poll(async () => reopened.getByRole('switch').getAttribute('aria-checked')).toBe('false');
      await reopened.getByRole('switch').click();
      await expect.poll(async () => reopened.getByRole('switch').getAttribute('aria-checked')).toBe('true');
      await reopened.getByRole('button', { name: 'Đóng', exact: true }).click();
      await expect.poll(async () => reopened.getByRole('dialog').count()).toBe(0);
      await reopened.setViewportSize({ width: 320, height: 855 });
      await reopened.screenshot({ path: '../artifacts/notification-verification/settings-320.png', fullPage: true });
      await reopened.getByRole('button', { name: 'Âm thanh thông báo', exact: true }).click();
      await expect.poll(async () => reopened.getByRole('switch').getAttribute('aria-checked')).toBe('true');
      await reopened.getByRole('button', { name: 'Nghe thử', exact: true }).click();
      await reopened.screenshot({
        path: '../artifacts/notification-verification/sound-dialog-320.png',
        fullPage: true,
      });
      expect(await reopened.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await reopened.getByRole('button', { name: 'Đóng', exact: true }).click();
      messages.push({
        ...messages[0]!,
        id: 'badge-only',
        title: 'New badge-only notification',
        createdAt: new Date().toISOString(),
        readAt: null,
      });
      publish();
      await expect
        .poll(async () => reopened.getByRole('button', { name: 'Thông báo, 1 chưa đọc', exact: true }).count())
        .toBe(1);
      expect(await reopened.getByText('New badge-only notification', { exact: true }).count()).toBe(0);
      await reopened.screenshot({ path: '../artifacts/notification-verification/badge-only-320.png', fullPage: true });
      expect(reads).toEqual(['old', 'all']);
      const counts = () =>
        worker.evaluate(() => {
          const state = (globalThis as unknown as { notificationTest: { sounds: number; shows: number } })
            .notificationTest;
          return { sounds: state.sounds, shows: state.shows };
        });
      await expect.poll(async () => (await counts()).sounds).toBe(3); // two previews + the new notification
      const before = await counts();
      // Repeated resync and read-count refresh must not replay either alert channel.
      publish();
      publish();
      await reopened.evaluate(() => chrome.runtime.sendMessage({ type: 'NOTIFICATION_WAKE' }));
      expect(await counts()).toEqual(before);
      const now = new Date().toISOString();
      messages.push(
        ...['burst-one', 'burst-two'].map((id) => ({ ...messages[0]!, id, title: id, createdAt: now, readAt: null })),
      );
      publish();
      publish();
      await expect.poll(async () => (await counts()).sounds).toBe(before.sounds + 1);
      expect((await counts()).shows).toBe(before.shows + 1);
      // Exercise the registered browser click callback through the full persisted-target/read/route chain.
      permissions = ['task.task.read'];
      const opened = context.waitForEvent('page');
      await worker.evaluate(() => {
        const test = (globalThis as unknown as { notificationTest: { clicks: Array<(id: string) => void> } })
          .notificationTest;
        test.clicks.forEach((listener) => listener('stayflow.notification.burst-two'));
      });
      const target = await opened;
      await expect.poll(() => reads.includes('burst-two'), { timeout: 15_000 }).toBe(true);
      await expect
        .poll(() => requests.some((path) => path === 'GET /api/task/accommodations/hotel/tasks/task-old'), {
          timeout: 10_000,
        })
        .toBe(true);
      await target.close();
      await reopened.close();
      // Stop the worker's target, then allow Chrome's real alarm to wake a replacement.
      const inspector = await context.newPage();
      const cdp = await context.newCDPSession(inspector);
      let versionId: string | undefined;
      let stopped = false;
      let restarted = false;
      cdp.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
        const version = versions.find((info) => info.scriptURL === worker.url());
        if (version) {
          versionId = version.versionId;
          if (version.runningStatus === 'stopped') stopped = true;
          if (stopped && version.runningStatus === 'running') restarted = true;
        }
      });
      await cdp.send('ServiceWorker.enable');
      await expect.poll(() => versionId).toBeDefined();
      await cdp.send('ServiceWorker.stopWorker', { versionId: versionId! });
      await expect.poll(() => stopped).toBe(true);
      messages.push({
        ...messages[0]!,
        id: 'after-worker-stop',
        title: 'After worker stop',
        createdAt: new Date().toISOString(),
        readAt: null,
      });
      await expect.poll(() => restarted, { timeout: 45_000 }).toBe(true);
      await expect
        .poll(async () => worker.evaluate(() => chrome.notifications.getAll()), { timeout: 15_000 })
        .toHaveProperty('stayflow.notification.after-worker-stop');
      expect((await counts()).shows).toBe(1);
      // Showing the OS notification precedes async offscreen-document creation and audio delivery.
      await expect.poll(async () => (await counts()).sounds).toBe(1);
      await cdp.detach();
      const control = await context.newPage();
      await control.goto(`chrome-extension://${id}/sidepanel.html`);
      await control
        .getByRole('button', { name: /Thông báo/ })
        .first()
        .waitFor();
      // The corner badge must remain inside its button, including capped three-character counts.
      await control.setViewportSize({ width: 320, height: 855 });
      for (const count of [0, 1, 13, 99, 100]) {
        messages.splice(
          0,
          messages.length,
          ...Array.from({ length: count }, (_, index) => ({
            id: `layout-${index}`,
            title: 'Layout fixture',
            body: '',
            createdAt: now,
            readAt: null,
            kind: 'TASK_ASSIGNED',
            requestId: 'task-old',
            pushStatus: 'NOT_REQUESTED',
          })),
        );
        publish();
        const button = control.getByRole('button', { name: `Thông báo, ${count} chưa đọc`, exact: true });
        await button.waitFor();
        if (count > 0) {
          const badge = button.getByText(count > 99 ? '99+' : String(count), { exact: true });
          const bounds = await button.boundingBox();
          const badgeBounds = await badge.locator('..').boundingBox();
          expect(bounds).not.toBeNull();
          expect(badgeBounds).not.toBeNull();
          expect(badgeBounds!.x).toBeGreaterThanOrEqual(bounds!.x);
          expect(badgeBounds!.y).toBeGreaterThanOrEqual(bounds!.y);
          expect(badgeBounds!.x + badgeBounds!.width).toBeLessThanOrEqual(bounds!.x + bounds!.width);
          expect(badgeBounds!.y + badgeBounds!.height).toBeLessThanOrEqual(bounds!.y + bounds!.height);
        }
        await control.screenshot({ path: `../artifacts/notification-verification/badge-${count}-320.png` });
      }
      await control.setViewportSize({ width: 720, height: 900 });
      await control
        .getByRole('button', { name: /Thông báo/ })
        .first()
        .click();
      await control.getByText('Layout fixture', { exact: true }).first().waitFor();
      // A server-side shift end races a visible inbox; it must become a quiet start-shift state.
      onDuty = false;
      publish();
      await control.getByText('Nghỉ ngơi một chút nhé', { exact: true }).waitFor();
      await control.evaluate(() => chrome.runtime.sendMessage({ type: 'NOTIFICATION_WAKE' }));
      await expect.poll(() => streams.size).toBe(0);
      expect(await worker.evaluate(() => chrome.action.getBadgeText({}))).toBe('');
      expect(await control.locator('[data-toast-layer] [data-state="open"]').count()).toBe(0);
      await control.screenshot({ path: '../artifacts/notification-verification/shift-04-ended.png' });
      // A real access refusal must still be an error, never an instruction to start another shift.
      onDuty = true;
      notificationFailure = 'NOTIFICATION_FORBIDDEN';
      await control.reload();
      await control
        .getByRole('button', { name: /Thông báo/ })
        .first()
        .click();
      await control.getByText('Bạn chưa có quyền thực hiện thao tác này.', { exact: true }).waitFor();
      expect(await control.getByText('Nghỉ ngơi một chút nhé', { exact: true }).count()).toBe(0);
      await control.screenshot({ path: '../artifacts/notification-verification/shift-05-permission-refused.png' });
      notificationFailure = 'NETWORK_FAILURE';
      await control.reload();
      await control
        .getByRole('button', { name: /Thông báo/ })
        .first()
        .click();
      await control.getByText('Chưa thể hoàn tất. Kiểm tra kết nối và thử lại.', { exact: true }).first().waitFor();
      expect(await control.getByText('Nghỉ ngơi một chút nhé', { exact: true }).count()).toBe(0);
      notificationFailure = null;
      await control.getByRole('button', { name: 'Thử lại', exact: true }).first().click();
      await control.getByText('Layout fixture', { exact: true }).first().waitFor();
      await control.evaluate((key) => chrome.storage.local.remove(key), sessionStorageKey(fixtureApiOrigin, 'global'));
      await expect.poll(async () => worker.evaluate(() => chrome.action.getBadgeText({}))).toBe('');
      await expect.poll(async () => worker.evaluate(() => chrome.notifications.getAll())).toEqual({});
      const inboxRequests = () => requests.filter((path) => path.includes('/api/notification/')).length;
      await control.getByRole('button', { name: 'Đăng nhập', exact: true }).waitFor();
      const beforeOwner = inboxRequests();
      identityType = 'OWNER';
      await control.evaluate(async ({ key, value }) => chrome.storage.local.set({ [key]: value }), {
        key: sessionStorageKey(fixtureApiOrigin, 'global'),
        value: JSON.stringify({
          version: 1,
          id: 'owner-session',
          savedAt: Date.now(),
          session: session(),
        }),
      });
      await control.reload();
      await control.getByRole('button', { name: 'Cài đặt', exact: true }).waitFor();
      await control.evaluate(() => chrome.runtime.sendMessage({ type: 'NOTIFICATION_WAKE' }));
      expect(inboxRequests()).toBe(beforeOwner);
      expect(await control.getByRole('button', { name: /Thông báo,/ }).count()).toBe(0);
      // This notification-only fixture deliberately returns 404 for the Dispatch task collection.
      // Bottom feedback now overlays navigation; dismiss the expected missing-data notice as a user would.
      const dismissMissingFixtureData = async () => {
        const notice = control.locator('[data-toast-layer] [data-state="open"]').filter({
          hasText: 'Không tìm thấy dữ liệu được yêu cầu.',
        });
        await notice.getByRole('button', { name: 'Đóng', exact: true }).click();
        await expect.poll(() => notice.count()).toBe(0);
      };
      await dismissMissingFixtureData();
      await control.getByRole('button', { name: 'Cài đặt', exact: true }).click();
      await control.getByRole('button', { name: 'Âm thanh thông báo', exact: true }).click();
      await control.getByRole('switch').click();
      await expect.poll(async () => control.getByRole('switch').getAttribute('aria-checked')).toBe('false');
      await control.getByRole('button', { name: 'Đóng', exact: true }).click();
      await expect.poll(async () => control.getByRole('dialog').count()).toBe(0);
      await control.reload();
      await dismissMissingFixtureData();
      await control.getByRole('button', { name: 'Cài đặt', exact: true }).click();
      await control.getByRole('button', { name: 'Âm thanh thông báo', exact: true }).click();
      await expect.poll(async () => control.getByRole('switch').getAttribute('aria-checked')).toBe('false');
      const beforePreview = (await counts()).sounds;
      await control.getByRole('button', { name: 'Nghe thử', exact: true }).click();
      await expect.poll(async () => (await counts()).sounds).toBe(beforePreview + 1);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
      await rm(extension, { recursive: true, force: true });
      for (const stream of streams) stream.end();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
  100_000,
);
