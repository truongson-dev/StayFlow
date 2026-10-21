import { installGuestSessionFixture, assertGuestCookieTransport } from './pwa-session-fixture.mjs';
import { acceptPwaTerms, assertPwaFitsViewport } from './pwa-browser-controls.mjs';
import { chromium } from 'playwright';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';
import { recordClientReports } from './client-reports.mjs';
import { createProcessStepFixture } from './process-step-fixture.mjs';
import { startPwaComponentHost } from './pwa-host';

const enabled = process.env.FE_HOUSEKEEPING_BROWSER_TEST === '1' || Boolean(process.env.FE_HOUSEKEEPING_BROWSER_URL);
let host;
beforeAll(async () => {
  if (enabled && !process.env.FE_HOUSEKEEPING_BROWSER_URL) host = await startPwaComponentHost();
}, 35_000);
afterAll(async () => host?.stop());

// Rendered Chromium PWA with synthetic API; real mobile and backend acceptance remain separate.
it.runIf(enabled)(
  'guest service drafts and checkout confirmation survive failed retry and QR reopen',
  async () => {
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/pwa-housekeeping');
    await mkdir(directory, { recursive: true });
    const browser = await chromium.launch(browserOptions());
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      locale: 'vi-VN',
      isMobile: true,
      hasTouch: true,
    });
    const claims = Buffer.from(
      JSON.stringify({ sub: 'stay', subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString('base64url');
    const origin = process.env.FE_HOUSEKEEPING_BROWSER_URL ?? host.origin;
    const url = `${origin}/#access_token=header.${claims}.signature`;
    let checkout = null;
    let checkoutWrites = 0;
    let failCheckout = true;
    const errors = [];
    const unhandledRoutes = [];
    const task = (id, createdAt, content) => ({
      id,
      accommodationId: 'hotel',
      roomId: 'room-304',
      reservationId: 'stay',
      category: 'house-keeping',
      content,
      status: 'broadcasted',
      createdByStaffId: null,
      origin: 'manual',
      canClaim: false,
      ownerStaffId: null,
      createdAt,
      updatedAt: createdAt,
    });
    // Deliberately oldest first: the visible request list must apply its newest-first presentation.
    const tasks = [
      { ...task('old-request', '2026-01-01T08:00:00Z', 'Yêu cầu cũ: bổ sung khăn'), status: 'completed' },
      task('new-request', '2026-01-01T09:00:00Z', 'Yêu cầu mới: dọn phòng'),
    ];
    let channelReads = 0;
    const stalledTasks = { enabled: false, reads: 0, completed: 0 };
    let releaseTaskReads;
    let notifyTaskReadHeld;
    const taskReadGate = new Promise((resolve) => {
      releaseTaskReads = resolve;
    });
    const taskReadHeld = new Promise((resolve) => {
      notifyTaskReadHeld = resolve;
    });
    page.on('pageerror', (error) => errors.push(error.message));
    // The guest's screens report their moments to the BPMN case endpoints, as the backend answers them.
    const processSteps = createProcessStepFixture({ now: new Date().toISOString() });
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === '/api/notification/guest-web-push/config')
        return route.fulfill({ json: { enabled: false, applicationServerKey: null, subscribed: false } });
      if (path === '/api/notification/guest-web-push/acknowledgements') return route.fulfill({ status: 204 });
      await assertGuestCookieTransport(request);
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
      if (await processSteps.answerRoute(route)) return;
      if (path === '/api/booking/guest/checkout-request') {
        if (request.method() === 'POST') {
          checkoutWrites++;
          if (failCheckout) {
            failCheckout = false;
            return route.abort('failed');
          }
          checkout = { initiatedAt: new Date().toISOString(), triggerSource: 'GUEST' };
          return route.fulfill({ status: 204 });
        }
        return checkout ? json(checkout) : route.fulfill({ status: 204 });
      }
      if (path === '/api/task/accommodations/hotel/tasks') {
        if (stalledTasks.enabled) {
          stalledTasks.reads++;
          notifyTaskReadHeld();
          await taskReadGate;
          stalledTasks.completed++;
        }
        return json({ items: tasks, page: 0, size: 100, hasNext: false });
      }
      if (path === '/api/task/accommodations/hotel/tasks/new-request') return json(tasks[1]);
      if (path === '/api/task/accommodations/hotel/tasks/new-request/activities')
        return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path === '/api/communication/accommodations/hotel/channels') {
        channelReads++;
        return json({ items: [], nextAfterId: null });
      }
      if (path.endsWith('/guest/items') || path.endsWith('/guest/orders'))
        return json({ items: [], page: 0, size: 100, hasNext: false });
      unhandledRoutes.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
    });
    const reports = await recordClientReports(page);
    await installGuestSessionFixture(page);
    try {
      await page.goto(url);
      await acceptPwaTerms(page, { stay: true });
      const navigation = page.getByRole('tablist', { name: 'Dịch vụ tại phòng', exact: true });
      const serviceTab = navigation.getByRole('tab', { name: 'Dịch vụ', exact: true });
      const storeTab = navigation.getByRole('tab', { name: 'Cửa hàng', exact: true });
      const checkoutTab = navigation.getByRole('tab', { name: 'Trả phòng', exact: true });
      async function verifyBottomNavigation() {
        assert.equal(await navigation.getByRole('tab').count(), 3, 'Services, Store and Checkout are app tabs');
        assert.equal(await checkoutTab.getAttribute('aria-controls'), 'guest-panel-checkout');
        assert.equal(await page.getByRole('button', { name: 'Tiện ích phòng', exact: true }).count(), 0);
        assert.equal(await page.getByRole('menuitem', { name: 'Không làm phiền', exact: true }).count(), 0);
        assert.equal(await serviceTab.getAttribute('aria-controls'), 'guest-panel-services');
        assert.equal(await storeTab.getAttribute('aria-controls'), 'guest-panel-store');
        const bounds = await navigation.boundingBox();
        assert.ok(
          bounds &&
            bounds.y > page.viewportSize().height * 0.7 &&
            bounds.y + bounds.height <= page.viewportSize().height + 1,
          'three-tab navigation remains at the bottom of the viewport',
        );
      }
      await page.getByTestId('request-new-request').waitFor();
      await page.getByTestId('request-old-request').waitFor();
      await verifyBottomNavigation();
      assert.equal(
        await page.locator('[data-testid^="request-"]').first().getAttribute('data-testid'),
        'request-new-request',
        'newest request appears first even when the API returns oldest first',
      );
      // Hold a real background refetch after the initial cache populated. Navigation must stay usable.
      stalledTasks.enabled = true;
      try {
        const history = page.getByRole('button', { name: 'Lịch sử yêu cầu', exact: true });
        assert.equal(await history.isEnabled(), true);
        await history.click();
        await taskReadHeld;
        await page.getByTestId('request-old-request').waitFor();
        assert.equal(
          await page.getByTestId('request-new-request').isVisible(),
          false,
          'history filters cached completed requests while the refresh is pending',
        );
        const current = page.getByRole('button', { name: 'Yêu cầu của bạn', exact: true });
        assert.equal(await current.isEnabled(), true, 'return command stays enabled while tasks are fetching');
        assert.equal(
          await current.getAttribute('aria-pressed'),
          null,
          'history navigation is a command, not a pressed toggle',
        );
        assert.ok(stalledTasks.reads > 0, 'a task refresh is actually held');
        assert.equal(stalledTasks.completed, 0, 'cached navigation is asserted before the pending read resolves');
        await assertPwaFitsViewport(page);
        await page.screenshot({ path: resolve(directory, 'completed-history-390.png') });
        await current.click();
        await page.getByTestId('request-new-request').waitFor();
        assert.equal(stalledTasks.completed, 0, 'return works without waiting for the network');
        const historyAgain = page.getByRole('button', { name: 'Lịch sử yêu cầu', exact: true });
        assert.equal(
          await historyAgain.isEnabled(),
          true,
          'history command remains usable during the second pending refetch',
        );
        await historyAgain.click();
        await page.getByTestId('request-old-request').waitFor();
        assert.equal(await page.getByTestId('request-new-request').isVisible(), false);
        await page.getByRole('button', { name: 'Yêu cầu của bạn', exact: true }).click();
        await page.getByTestId('request-new-request').waitFor();
        assert.equal(stalledTasks.completed, 0, 'both commands work repeatedly while reads remain held');
        await page.screenshot({ path: resolve(directory, 'cached-current-during-refetch-390.png') });
      } finally {
        stalledTasks.enabled = false;
        releaseTaskReads();
      }
      await page.getByTestId('request-new-request').click();
      await page.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).waitFor();
      assert.equal(
        await page.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).isEnabled(),
        true,
        'the guest can cancel their own unassigned manual-origin request',
      );
      await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
      await page.getByText('Chưa có nhân viên phụ trách', { exact: true }).waitFor();
      const composer = page.getByRole('textbox', { name: 'Tin nhắn', exact: true });
      assert.equal(
        await composer.count(),
        0,
        'an unassigned request explains waiting instead of showing a disabled composer',
      );
      await page.getByText('Bạn có thể nhắn tin khi có nhân viên phụ trách.', { exact: true }).waitFor();
      await verifyBottomNavigation();
      await storeTab.click();
      await serviceTab.click();
      await page.getByText('Chưa có nhân viên phụ trách', { exact: true }).waitFor();
      await page.setViewportSize({ width: 320, height: 568 });
      await assertPwaFitsViewport(page);
      await verifyBottomNavigation();
      await page.screenshot({ path: resolve(directory, 'unassigned-chat-320.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(
        await page.locator('[data-toast-layer] [data-state="open"]').count(),
        0,
        'successful fixture reads show no error notice',
      );
      await page
        .getByRole('tabpanel', { name: 'Dịch vụ', exact: true })
        .getByRole('button', { name: 'Đóng', exact: true })
        .click();
      await page.getByRole('button', { name: 'Gọi dịch vụ', exact: true }).click();
      const category = page.getByRole('combobox', { name: 'Thể loại dịch vụ', exact: true });
      const draft = page.getByRole('textbox', { name: /^Nội dung yêu cầu(?:\s*\*)?$/ });
      await draft.waitFor();
      await page.getByRole('button', { name: 'Gửi yêu cầu', exact: true }).click();
      assert.equal(await category.getAttribute('aria-invalid'), 'true');
      assert.equal(await draft.getAttribute('aria-invalid'), 'true');
      assert.equal(
        await page.locator('[data-toast-layer] [data-state="open"]').count(),
        0,
        'required form errors stay beside their controls',
      );
      await category.click();
      assert.equal(await page.getByRole('listbox').count(), 1);
      assert.equal(await page.getByRole('searchbox').count(), 0);
      await page.getByRole('option', { name: 'Dọn phòng', exact: true }).click();
      await draft.fill('Xin thêm khăn, giữ nội dung khi đổi màn');
      await page.getByRole('button', { name: 'Thêm ảnh hoặc video', exact: true }).waitFor();
      const picker = page.getByLabel('Ảnh hoặc video', { exact: true });
      const tinyPng = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
        'base64',
      );
      async function findAttachment(name) {
        const remove = page.getByRole('button', { name: `Bỏ tệp ${name}`, exact: true });
        if (await remove.isVisible()) return;
        await page.getByRole('button', { name: 'Ảnh và video đã chọn', exact: true }).click();
        const gallery = page.getByRole('dialog', { name: 'Ảnh và video đã chọn', exact: true });
        const galleryRemove = gallery.getByRole('button', { name: `Bỏ tệp ${name}`, exact: true });
        const previous = gallery.getByRole('button', { name: 'Tệp trước', exact: true });
        for (let position = 0; position < 10 && (await previous.isEnabled()); position++) await previous.click();
        for (let position = 0; position < 10 && !(await galleryRemove.isVisible()); position++) {
          const next = gallery.getByRole('button', { name: 'Tệp sau', exact: true });
          assert.equal(await next.isEnabled(), true, `retained attachment is reachable: ${name}`);
          await next.click();
        }
        await galleryRemove.waitFor();
        await gallery.getByRole('button', { name: 'Đóng', exact: true }).first().click();
        await gallery.waitFor({ state: 'hidden' });
      }
      await picker.setInputFiles({ name: 'towel.png', mimeType: 'image/png', buffer: tinyPng });
      await findAttachment('towel.png');
      await picker.setInputFiles({ name: 'lamp.png', mimeType: 'image/png', buffer: tinyPng });
      await findAttachment('lamp.png');
      await findAttachment('towel.png');
      await picker.setInputFiles({
        name: 'unsupported.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('not supported'),
      });
      await page
        .getByRole('alert')
        .filter({ hasText: /^Chọn tối đa 10 ảnh\/video/ })
        .waitFor();
      assert.equal(
        await page.locator('[data-toast-layer] [data-state="open"]').count(),
        0,
        'invalid attachments explain their error in the form',
      );
      assert.equal(await page.getByRole('button', { name: 'Bỏ tệp unsupported.pdf', exact: true }).count(), 0);
      await findAttachment('lamp.png');
      await findAttachment('towel.png');
      await page.setViewportSize({ width: 320, height: 568 });
      // With a chosen attachment the form body scrolls on the smallest phone; Send stays reachable by scrolling.
      await assertPwaFitsViewport(page, { allowedScrollRegions: ['[data-testid="new-request-body"]'] });
      await page.screenshot({ path: resolve(directory, 'request-inline-media-validation-320.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await storeTab.click();
      await serviceTab.click();
      assert.equal(await draft.inputValue(), 'Xin thêm khăn, giữ nội dung khi đổi màn');
      assert.equal((await category.innerText()).trim(), 'Dọn phòng');
      await findAttachment('towel.png');
      await findAttachment('lamp.png');
      await page.getByRole('button', { name: 'Quay lại dịch vụ', exact: true }).click();
      await page.getByTestId('request-new-request').waitFor();
      await page.getByRole('button', { name: 'Gọi dịch vụ', exact: true }).click();
      assert.equal(await draft.inputValue(), 'Xin thêm khăn, giữ nội dung khi đổi màn');
      await findAttachment('towel.png');
      await findAttachment('lamp.png');
      await page.getByRole('button', { name: 'Quay lại dịch vụ', exact: true }).click();
      await checkoutTab.click();
      const checkoutPanel = page.getByRole('tabpanel', { name: 'Trả phòng', exact: true });
      const askCheckout = checkoutPanel.getByRole('button', { name: 'Yêu cầu trả phòng', exact: true });
      await askCheckout.waitFor();
      assert.equal(checkoutWrites, 0, 'opening the checkout tab never creates a checkout request');
      await askCheckout.click();
      const confirmation = page.getByRole('dialog', { name: 'Trả phòng', exact: true });
      await confirmation.waitFor();
      assert.equal(checkoutWrites, 0, 'showing confirmation is not a mutation');
      await confirmation.getByRole('button', { name: 'Hủy', exact: true }).last().click();
      await confirmation.waitFor({ state: 'hidden' });
      assert.equal(checkoutWrites, 0, 'cancelling confirmation performs no write');
      // Hủy ends the attempt the confirmation began, once, on the checkout case; it is no checkout write.
      await expect.poll(() => processSteps.abandons).toHaveLength(1);
      const attempt = processSteps.cases.find((item) => item.processId === 'Process_Checkout');
      assert.deepEqual(processSteps.abandons, [
        { caseId: attempt.opened.caseId, reason: 'guest_cancelled', ended: true },
      ]);
      await askCheckout.click();
      await confirmation.getByRole('button', { name: 'Xác nhận trả phòng', exact: true }).click();
      await page
        .getByText('Chưa gửi được yêu cầu trả phòng. Vui lòng kiểm tra kết nối và thử lại.', { exact: true })
        .waitFor();
      assert.equal(checkoutWrites, 1, 'a failed request is not automatically replayed');
      for (const viewport of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        await assertPwaFitsViewport(page);
        await verifyBottomNavigation();
        await page.screenshot({ path: resolve(directory, `checkout-retry-${viewport.width}.png`) });
      }
      await confirmation.getByRole('button', { name: 'Xác nhận trả phòng', exact: true }).click();
      const receipt = checkoutPanel.getByRole('list', { name: 'Tiến độ trả phòng', exact: true });
      const checkoutCard = page.getByTestId('request-checkout');
      await receipt.waitFor();
      assert.equal(
        await checkoutTab.getAttribute('aria-selected'),
        'true',
        'confirmation keeps checkout progress open',
      );
      assert.equal(await checkoutCard.count(), 0, 'checkout does not create a Services list entry');
      assert.equal(checkoutWrites, 2, 'the guest explicitly retries once');
      assert.equal(processSteps.abandons.length, 1, 'confirming reports no further dismissal');
      const asked = processSteps.cases.filter((item) => item.processId === 'Process_Checkout');
      assert.equal(asked.length, 2, 'asking again after Hủy is a fresh case');
      await serviceTab.click();
      assert.equal(await checkoutCard.count(), 0);
      await page.screenshot({ path: resolve(directory, 'services-without-checkout.png') });
      await checkoutTab.click();
      await receipt.waitFor();
      await page.reload();
      await page.goto(url);
      await acceptPwaTerms(page, { stay: true });
      await page.getByTestId('request-new-request').waitFor();
      assert.equal(await checkoutCard.count(), 0, 'reload never inserts checkout into Services');
      await checkoutTab.click();
      await receipt.waitFor();
      assert.equal(checkoutWrites, 2, 'reload reads persisted checkout without another write');
      for (const viewport of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
        { width: 768, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        await assertPwaFitsViewport(page);
        await verifyBottomNavigation();
        await page.screenshot({ path: resolve(directory, `checkout-receipt-${viewport.width}.png`) });
      }
      checkout = { initiatedAt: new Date().toISOString(), triggerSource: 'RECEPTION' };
      await page.reload();
      await checkoutTab.click();
      await checkoutPanel.getByText('Lễ tân đang làm thủ tục trả phòng cho bạn.', { exact: true }).waitFor();
      assert.equal(await checkoutCard.count(), 0, 'reception checkout stays exclusively in its tab');
      checkout = null;
      await page.reload();
      await checkoutTab.click();
      await askCheckout.waitFor();
      assert.equal(checkoutWrites, 2, 'reading reception and cleared state never initiates another checkout');
      await serviceTab.click();
      // Dense collections use the actual viewport instead of a three-card cap.
      tasks.push(
        ...Array.from({ length: 10 }, (_, index) =>
          task(`capacity-${index}`, `2026-01-02T${String(index).padStart(2, '0')}:00:00Z`, `Bổ sung khăn số ${index}`),
        ),
      );
      const expectedIds = [...tasks]
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .map((entry) => `request-${entry.id}`);
      for (const viewport of [
        { width: 320, height: 568 },
        { width: 375, height: 667 },
        { width: 390, height: 844 },
        { width: 768, height: 1024 },
      ]) {
        await page.setViewportSize(viewport);
        await page.reload();
        const rows = page.getByTestId('service-request-rows');
        await rows.getByTestId('request-capacity-9').waitFor();
        // Two animation frames allow ResizeObserver and the capacity render to settle.
        await page.evaluate(
          () =>
            new Promise((resolve) => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve))),
        );
        const cards = rows.locator('[data-testid^="request-"]');
        const firstCount = await cards.count();
        if (viewport.height >= 844) assert.ok(firstCount > 3, 'tall screens show more than three requests');
        const seen = [];
        for (let guard = 0; guard < tasks.length; guard++) {
          await assertPwaFitsViewport(page);
          const bounds = await rows.boundingBox();
          const cardBounds = await cards.evaluateAll((elements) =>
            elements.map((element) => {
              const rect = element.getBoundingClientRect();
              return { id: element.dataset.testid, top: rect.top, bottom: rect.bottom };
            }),
          );
          assert.ok(
            cardBounds.every((card) => card.top >= bounds.y - 1 && card.bottom <= bounds.y + bounds.height + 1),
            'every card fits the measured list slot',
          );
          seen.push(...cardBounds.map((card) => card.id));
          const next = page.getByRole('button', { name: 'Trang sau', exact: true });
          if (!(await next.count()) || (await next.isDisabled())) break;
          await next.click();
        }
        assert.deepEqual(seen, expectedIds, 'pagination visits every request once in newest-first order');
        const previous = page.getByRole('button', { name: 'Trang trước', exact: true });
        while ((await previous.count()) && (await previous.isEnabled())) await previous.click();
        assert.equal(await cards.count(), firstCount, 'capacity remains stable after traversing pages');
        await page.screenshot({ path: resolve(directory, `request-capacity-${viewport.width}.png`) });
        await writeFile(
          resolve(directory, `request-capacity-${viewport.width}.json`),
          JSON.stringify(
            await rows.evaluate((element) => ({
              slot: element.parentElement.getBoundingClientRect().toJSON(),
              rows: element.getBoundingClientRect().toJSON(),
              gap: globalThis.getComputedStyle(element).rowGap,
              cards: [...element.children].map((card) => card.getBoundingClientRect().toJSON()),
            })),
            null,
            2,
          ),
        );
      }
      assert.ok(
        channelReads > 0,
        'unassigned requests can still read the channel containing their original attachments',
      );
      // One request is cut off on purpose.
      await expect.poll(() => [...new Set(reports)]).toEqual(['network']);
      assert.deepEqual(unhandledRoutes, [], 'all browser API reads have explicit contract-shaped fixtures');
      assert.deepEqual(errors, []);
    } catch (error) {
      await page.screenshot({ path: resolve(directory, 'failure.png'), fullPage: true });
      throw error;
    } finally {
      try {
        await page.unrouteAll({ behavior: 'wait' });
      } finally {
        await browser.close();
      }
    }
  },
  120000,
);

it.runIf(enabled)(
  'request content is typed in place and Send stays reachable when the keyboard leaves a short viewport',
  async () => {
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/pwa-housekeeping');
    await mkdir(directory, { recursive: true });
    const browser = await chromium.launch(browserOptions());
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      locale: 'vi-VN',
      isMobile: true,
      hasTouch: true,
    });
    const claims = Buffer.from(
      JSON.stringify({ sub: 'stay', subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString('base64url');
    const origin = process.env.FE_HOUSEKEEPING_BROWSER_URL ?? host.origin;
    const created = [];
    const errors = [];
    const unhandledRoutes = [];
    const createdTask = {
      id: 'typed-request',
      accommodationId: 'hotel',
      roomId: 'room-304',
      reservationId: 'stay',
      category: 'house-keeping',
      content: '',
      status: 'broadcasted',
      createdByStaffId: null,
      origin: 'manual',
      canClaim: false,
      ownerStaffId: null,
      createdAt: '2026-01-01T09:00:00Z',
      updatedAt: '2026-01-01T09:00:00Z',
    };
    page.on('pageerror', (error) => errors.push(error.message));
    // The guest's screens report their moments to the BPMN case endpoints, as the backend answers them.
    const processSteps = createProcessStepFixture({ now: new Date().toISOString() });
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === '/api/notification/guest-web-push/config')
        return route.fulfill({ json: { enabled: false, applicationServerKey: null, subscribed: false } });
      if (path === '/api/notification/guest-web-push/acknowledgements') return route.fulfill({ status: 204 });
      await assertGuestCookieTransport(request);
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
      if (await processSteps.answerRoute(route)) return;
      if (path === '/api/task/accommodations/hotel/tasks') {
        if (request.method() === 'POST') {
          const body = request.postDataJSON();
          created.push(body);
          createdTask.content = body.content;
          return json(createdTask);
        }
        return json({ items: created.length ? [createdTask] : [], page: 0, size: 100, hasNext: false });
      }
      if (path === '/api/task/accommodations/hotel/tasks/typed-request') return json(createdTask);
      if (path === '/api/task/accommodations/hotel/tasks/typed-request/activities')
        return json({ items: [], page: 0, size: 100, hasNext: false });
      if (path === '/api/communication/accommodations/hotel/channels') return json({ items: [], nextAfterId: null });
      if (path === '/api/booking/guest/checkout-request') return route.fulfill({ status: 204 });
      if (path.endsWith('/guest/items') || path.endsWith('/guest/orders'))
        return json({ items: [], page: 0, size: 100, hasNext: false });
      unhandledRoutes.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
    });
    await installGuestSessionFixture(page);
    try {
      await page.goto(`${origin}/#access_token=header.${claims}.signature`);
      await acceptPwaTerms(page, { stay: true });
      await page.getByRole('button', { name: 'Gọi dịch vụ', exact: true }).click();
      const category = page.getByRole('combobox', { name: 'Thể loại dịch vụ', exact: true });
      const draft = page.getByRole('textbox', { name: /^Nội dung yêu cầu(?:\s*\*)?$/ });
      const send = page.getByRole('button', { name: 'Gửi yêu cầu', exact: true });
      await draft.waitFor();
      const insideViewport = async (locator) => {
        const box = await locator.boundingBox();
        const viewport = page.viewportSize();
        return Boolean(
          box &&
          box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= viewport.width &&
          box.y + box.height <= viewport.height,
        );
      };
      await category.click();
      await page.getByRole('option', { name: 'Dọn phòng', exact: true }).click();
      const typed = 'Xin thêm hai khăn tắm và một chai nước suối';
      // 560px is the height a phone leaves while its keyboard is open: the text box must stay a text box.
      for (const [width, height] of [
        [390, 844],
        [390, 560],
        [320, 480],
      ]) {
        await page.setViewportSize({ width, height });
        await draft.fill('');
        await draft.click();
        await draft.pressSequentially(typed);
        assert.equal(await draft.inputValue(), typed);
        assert.equal(
          await draft.evaluate((node) => node === globalThis.document.activeElement),
          true,
          'the guest keeps typing in the same text box',
        );
        assert.equal(await insideViewport(draft), true, `the text box is inside the ${width}x${height} viewport`);
        assert.equal(await page.getByRole('dialog').count(), 0, 'typing opens no popup');
        assert.equal(await page.getByRole('button', { name: 'Nhập nội dung', exact: true }).count(), 0);
        assert.equal(await page.getByText(`${typed.length}/10000`, { exact: true }).count(), 1);
        await send.scrollIntoViewIfNeeded();
        assert.equal(await insideViewport(send), true, `Gửi yêu cầu is reachable by scrolling at ${width}x${height}`);
        await draft.scrollIntoViewIfNeeded();
        assert.equal(await insideViewport(draft), true);
        await page.screenshot({
          animations: 'disabled',
          path: resolve(directory, `request-typing-${width}x${height}.png`),
        });
      }
      await page.setViewportSize({ width: 390, height: 560 });
      await send.scrollIntoViewIfNeeded();
      await send.click();
      await vi.waitFor(() => assert.equal(created.length, 1));
      assert.deepEqual(
        { category: created[0].category, content: created[0].content },
        { category: 'house-keeping', content: typed },
        'Send from the short viewport submits what was typed in place',
      );
      assert.deepEqual(unhandledRoutes, []);
      assert.deepEqual(errors, []);
    } catch (error) {
      await page.screenshot({ path: resolve(directory, 'request-typing-failure.png'), fullPage: true });
      throw error;
    } finally {
      try {
        await page.unrouteAll({ behavior: 'wait' });
      } finally {
        await browser.close();
      }
    }
  },
  120000,
);

it.runIf(enabled)(
  'request detail shows one history entry point, inline media and a vertically scrolling assigned conversation',
  async () => {
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/pwa-housekeeping');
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
    const media = await readFile(resolve('app/console/public/landing-page/pwa.png'));
    const messages = Array.from({ length: 12 }, (_, index) => ({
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
          ? [
              { id: 'photo-1', mediaType: 'image/png', originalFilename: 'room.png', sizeBytes: media.length },
              { id: 'photo-2', mediaType: 'image/png', originalFilename: 'lamp.png', sizeBytes: media.length },
            ]
          : [],
    }));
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
      if (path.includes('/attachments/')) return route.fulfill({ contentType: 'image/png', body: media });
      unhandled.push(path);
      return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
    });
    await installGuestSessionFixture(page);
    const claims = Buffer.from(
      JSON.stringify({ sub: 'stay', subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString('base64url');
    const origin = process.env.FE_HOUSEKEEPING_BROWSER_URL ?? host.origin;
    try {
      await page.goto(`${origin}/#access_token=header.${claims}.signature`);
      await acceptPwaTerms(page, { stay: true });
      await page.getByTestId('request-media-request').click();
      await page.getByRole('button', { name: 'Xem ảnh', exact: true }).waitFor();
      const orbit = page.locator('.di-activity-orbit');
      assert.equal(await orbit.count(), 1, 'only the current active step rotates');
      assert.equal(
        await orbit.evaluate((element) => globalThis.getComputedStyle(element).animationName),
        'di-activity-orbit',
      );
      assert.equal(
        await orbit.evaluate((element) => globalThis.getComputedStyle(element).animationPlayState),
        'running',
      );
      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(await orbit.evaluate((element) => globalThis.getComputedStyle(element).animationName), 'none');
      await page.emulateMedia({ reducedMotion: 'no-preference' });

      assert.equal(await page.getByRole('button', { name: 'Xem lịch sử xử lý', exact: true }).count(), 1);
      assert.equal(await page.getByText('Lịch sử xử lý', { exact: true }).count(), 0, 'no duplicated inline timeline');
      assert.equal(
        await page.getByRole('button', { name: /^Tệp(?: \(\d+\))?$/ }).count(),
        0,
        'attachments are directly visible',
      );
      await page.getByText(task.content, { exact: true }).filter({ visible: true }).waitFor();
      for (const viewport of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        await assertPwaFitsViewport(page, { allowedScrollRegions: ['[role="region"][aria-label="Nội dung yêu cầu"]'] });
        await page.screenshot({ path: resolve(directory, `detail-inline-media-${viewport.width}.png`) });
      }
      await page.getByRole('button', { name: 'Tệp sau', exact: true }).click();
      await page.getByText('Tệp 2/2', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Xem ảnh', exact: true }).click();
      await page.getByRole('button', { name: 'Đóng xem trước', exact: true }).waitFor();
      await page.screenshot({ path: resolve(directory, 'attachment-lightbox-390.png') });
      await page.getByRole('button', { name: 'Đóng xem trước', exact: true }).click();
      await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
      await page.getByRole('textbox', { name: 'Tin nhắn', exact: true }).waitFor();
      const log = page.getByRole('log', { name: 'Tin nhắn', exact: true });
      await log.waitFor();
      assert.equal(await log.getByText(/^Trao đổi \d+:/).count(), 12);
      const messageBounds = await log.getByText(/^Trao đổi \d+:/).evaluateAll((elements) =>
        elements.map((element) => {
          const bounds = element.getBoundingClientRect();
          return { top: bounds.top, bottom: bounds.bottom };
        }),
      );
      for (let index = 1; index < messageBounds.length; index++) {
        assert.ok(
          messageBounds[index].top >= messageBounds[index - 1].bottom,
          'message rows retain natural height without overlapping',
        );
      }
      assert.ok(
        await log.evaluate((element) => element.scrollHeight > element.clientHeight),
        'older messages are reached by vertical scrolling',
      );
      assert.equal(await page.getByRole('button', { name: 'Tin trước', exact: true }).count(), 0);
      for (const viewport of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        await assertPwaFitsViewport(page, { allowedScrollRegions: ['[role="log"]'] });
        await page.screenshot({ path: resolve(directory, `assigned-chat-${viewport.width}.png`) });
      }
      await log.evaluate((element) => {
        element.scrollTop = 0;
      });
      await page.getByText(messages[0].body, { exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: resolve(directory, 'chat-original-media-390.png') });
      assert.deepEqual(unhandled, []);
      assert.deepEqual(errors, []);
    } catch (error) {
      await page.screenshot({ path: resolve(directory, 'request-detail-failure.png'), fullPage: true });
      throw error;
    } finally {
      try {
        await page.unrouteAll({ behavior: 'wait' });
      } finally {
        await browser.close();
      }
    }
  },
  120000,
);
