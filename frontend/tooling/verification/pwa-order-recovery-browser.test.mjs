import { installGuestSessionFixture, assertGuestCookieTransport, guestIdentity } from './pwa-session-fixture.mjs';
import { acceptPwaTerms, assertPwaFitsViewport } from './pwa-browser-controls.mjs';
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

const enabled =
  process.env.FE_ORDER_RECOVERY_BROWSER_TEST === '1' || Boolean(process.env.FE_ORDER_RECOVERY_BROWSER_URL);
let host;
beforeAll(async () => {
  if (enabled && !process.env.FE_ORDER_RECOVERY_BROWSER_URL) host = await startPwaComponentHost();
}, 35_000);
afterAll(async () => host?.stop());

it.runIf(enabled)(
  'offers no shop to a guest of a hotel on an external PMS, even after a reload',
  async () => {
    const origin = process.env.FE_ORDER_RECOVERY_BROWSER_URL ?? host.origin;
    const browser = await chromium.launch(browserOptions());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'vi-VN' });
    const shopRequests = [];
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === '/api/notification/guest-web-push/config')
        return route.fulfill({ json: { enabled: false, applicationServerKey: null, subscribed: false } });
      await assertGuestCookieTransport(request);
      if (path === '/api/booking/guest/checkout-request') return route.fulfill({ status: 204 });
      if (path === '/api/communication/accommodations/hotel/channels')
        return route.fulfill({ json: { items: [], nextAfterId: null } });
      if (path.endsWith('/guest/items') || request.method() === 'POST') shopRequests.push(path);
      return route.fulfill({ json: { items: [], page: 0, size: 100, hasNext: false } });
    });
    await installGuestSessionFixture(page, { identity: { ...guestIdentity, nativePms: false } });
    const claims = Buffer.from(
      JSON.stringify({ sub: 'stay', subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString('base64url');
    try {
      await page.goto(`${origin}/#access_token=header.${claims}.signature`);
      await acceptPwaTerms(page, { stay: true });
      await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).waitFor();
      assert.equal(await page.getByRole('tab', { name: 'Cửa hàng', exact: true }).count(), 0);
      assert.equal(await page.locator('#guest-panel-store').count(), 0);
      await page.reload();
      await acceptPwaTerms(page, { stay: true });
      await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).waitFor();
      assert.equal(await page.getByRole('tab', { name: 'Cửa hàng', exact: true }).count(), 0);
      assert.deepEqual(shopRequests, [], 'external guests never read the catalog or submit an order');
    } finally {
      await browser.close();
    }
  },
  45_000,
);

// Opt-in rendered PWA test with synthetic API responses; not proof of real backend/device delivery.
it.runIf(enabled)(
  'routes confirmed and recovered purchases to Services without duplicating an order',
  async () => {
    const origin = process.env.FE_ORDER_RECOVERY_BROWSER_URL ?? host.origin;
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/pwa-order-recovery');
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
    const token = `header.${claims}.signature`;
    const errors = [];
    const unhandledRoutes = [];
    const requests = [];
    const quotes = [];
    const accepted = new Map();
    let changedCatalog = false;
    let catalogReads = 0;
    let cancellations = 0;
    let failOrderReads = false;
    let rejectedOrderReads = 0;
    let remaining = 10;
    const order = {
      id: 'o1',
      code: 'SO26-1',
      type: 'FNB',
      status: 'NEW',
      settlement: 'ROOM',
      taskId: 't1',
      total: 46000,
      note: 'Ít đá',
      items: [{ itemId: 'cola', itemName: 'Coca', qty: 2, unitPrice: 23000, lineTotal: 46000 }],
      servedAt: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: new Date().toISOString(),
    };
    const orderTask = (value = order) => ({
      id: value.taskId,
      accommodationId: 'hotel',
      roomId: 'room-304',
      reservationId: 'stay',
      category: 'serving',
      content: `Coca × ${value.items[0].qty}`,
      status: value.status === 'CANCELLED' ? 'cancelled_by_guest' : 'broadcasted',
      createdByStaffId: null,
      origin: 'manual',
      canClaim: false,
      ownerStaffId: null,
      createdAt: order.createdAt,
      updatedAt: order.createdAt,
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
      const collection = (items) => json({ items, page: 0, size: 100, hasNext: false });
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
      if (path === '/api/task/accommodations/hotel/tasks') return collection([...accepted.values()].map(orderTask));
      if (path === '/api/task/accommodations/hotel/tasks/t1')
        return json(orderTask([...accepted.values()].find((value) => value.taskId === 't1') ?? order));
      if (path.endsWith('/tasks/t1/activities')) return collection([]);
      if (path.endsWith('/tasks/t1/attachments')) return json([]);
      if (path === '/api/communication/accommodations/hotel/channels') return json({ items: [], nextAfterId: null });
      if (path === '/api/task/accommodations/hotel/tasks/t1/cancel' && request.method() === 'POST') {
        cancellations++;
        remaining = 10;
        for (const [key, value] of accepted)
          accepted.set(key, {
            ...value,
            status: 'CANCELLED',
            cancelledAt: new Date().toISOString(),
            cancelReason: 'Khách hủy',
          });
        return json(orderTask([...accepted.values()].find((value) => value.taskId === 't1') ?? order));
      }
      if (await processSteps.answerRoute(route)) return;
      if (path.endsWith('/guest/items')) {
        catalogReads++;
        return collection(
          changedCatalog
            ? []
            : [
                { id: 'cola', name: 'Coca', type: 'GOODS', group: 'MINIBAR', unit: 'lon', price: 22000, remaining },
                {
                  id: 'water',
                  name: 'Nước suối',
                  type: 'GOODS',
                  group: 'MINIBAR',
                  unit: 'chai',
                  price: 10000,
                  remaining: 20,
                },
                ...Array.from({ length: 6 }, (_, index) => ({
                  id: `catalog-${index}`,
                  name: index === 0 ? 'Đưa đón sân bay' : `Dịch vụ ${index}`,
                  type: 'SERVICE',
                  group: 'OTHER',
                  unit: 'Chuyến',
                  price: 270000,
                  remaining: null,
                })),
              ],
        );
      }
      if (path.endsWith('/guest/orders/preview') && request.method() === 'POST') {
        const body = request.postDataJSON();
        assert.deepEqual(Object.keys(body), ['items'], 'preview takes the documented item/quantity list only');
        quotes.push(body);
        const lines = body.items.map(({ itemId, qty }) => ({
          itemId,
          itemName: itemId === 'cola' ? 'Coca' : 'Nước suối',
          qty,
          unitPrice: itemId === 'cola' ? 23000 : 11000,
          lineTotal: qty * (itemId === 'cola' ? 23000 : 11000),
        }));
        return json({ items: lines, total: lines.reduce((total, line) => total + line.lineTotal, 0) });
      }
      if (path.endsWith('/guest/orders') && request.method() === 'GET') {
        if (failOrderReads) {
          rejectedOrderReads++;
          return route.fulfill({ status: 503, json: { code: 'FIXTURE_ORDER_READ_UNAVAILABLE' } });
        }
        // Simulate an eventually consistent list while the unresolved write is recovered after reload.
        return collection(changedCatalog ? [] : [...accepted.values()]);
      }
      if (path.endsWith('/guest/orders') && request.method() === 'POST') {
        const body = request.postDataJSON();
        const key = request.headers()['idempotency-key'];
        requests.push({
          key,
          items: body.items,
          settlement: body.settlement,
          note: body.note,
          expectedTotal: body.expectedTotal,
        });
        if (!accepted.has(key)) {
          const number = accepted.size + 1;
          accepted.set(key, {
            ...order,
            id: `o${number}`,
            taskId: `t${number}`,
            code: `SO26-${number}`,
            total: body.expectedTotal,
            note: body.note ?? null,
            items: body.items.map(({ itemId, qty }) => ({
              itemId,
              itemName: 'Coca',
              qty,
              unitPrice: 23000,
              lineTotal: qty * 23000,
            })),
          });
        }
        if (requests.length === 1) return route.abort('failed');
        changedCatalog = false;
        failOrderReads = true;
        remaining = 8;
        return json(accepted.get(key));
      }
      unhandledRoutes.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND', message: path } });
    });
    const reports = await recordClientReports(page);
    await installGuestSessionFixture(page);
    try {
      await page.goto(`${origin}/#access_token=${token}`);
      await acceptPwaTerms(page, { stay: true });
      await page.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
      await page.getByRole('button', { name: 'Giỏ hàng (0)', exact: true }).waitFor();
      for (const [width, height, count] of [
        [390, 844, 6],
        [375, 667, 6],
        [320, 568, 4],
        [390, 844, 6],
      ]) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction(
          (expected) => globalThis.document.querySelectorAll('[data-testid^="minimart-item-"]').length === expected,
          count,
        );
        await page.evaluate(
          () => new Promise((done) => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(done))),
        );
        await assertPwaFitsViewport(page);
        const firstCard = await page.getByTestId('minimart-item-cola').boundingBox();
        const toolbar = await page.getByRole('button', { name: 'Giỏ hàng (0)', exact: true }).boundingBox();
        assert.ok(
          firstCard && toolbar && firstCard.y - toolbar.y - toolbar.height >= 7,
          'catalog cards have breathing room below toolbar actions',
        );
        const cards = await page.locator('[data-testid^="minimart-item-"]').evaluateAll((elements) =>
          elements.map((element) => ({
            height: element.getBoundingClientRect().height,
            actionsContained: [...element.querySelectorAll('button')].every((button) => {
              const card = element.getBoundingClientRect();
              const action = button.getBoundingClientRect();
              return (
                action.top >= card.top - 1 &&
                action.bottom <= card.bottom + 1 &&
                action.left >= card.left - 1 &&
                action.right <= card.right + 1
              );
            }),
            units: [...element.querySelectorAll('[data-minimart-copy]')].map((copy) => {
              const unit = copy.lastElementChild.lastElementChild;
              return { width: unit.clientWidth, scroll: unit.scrollWidth };
            }),
          })),
        );
        assert.ok(
          cards.every((card) => card.actionsContained),
          'product actions remain inside their card',
        );
        if (height === 844)
          assert.ok(
            cards.every((card) => Math.abs(card.height - 144) <= 1),
            'tall cards actually use the designed 144px surface',
          );
        assert.ok(
          cards.every((card) => card.units.every((unit) => unit.scroll <= unit.width + 1)),
          'common product units remain fully readable',
        );
      }

      await page.getByRole('button', { name: 'Thêm Coca', exact: true }).click();
      await page.getByRole('button', { name: 'Thêm Coca', exact: true }).click();
      await page.getByRole('button', { name: 'Giỏ hàng (0)', exact: true }).waitFor();
      assert.equal(requests.length, 0, 'selecting a quantity neither commits the cart nor places an order');
      await page.getByRole('button', { name: 'Giỏ hàng (0)', exact: true }).click();
      await page.getByText('Giỏ hàng đang trống', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Quay lại cửa hàng', exact: true }).click();
      await page.getByRole('button', { name: /^Thêm vào giỏ ·/ }).waitFor();
      const navigation = page.getByRole('tablist', { name: 'Dịch vụ tại phòng', exact: true });
      assert.equal(await navigation.getByRole('tab').count(), 3);
      assert.equal(
        await navigation.getByRole('tab', { name: 'Trả phòng', exact: true }).getAttribute('aria-controls'),
        'guest-panel-checkout',
      );
      await navigation.getByRole('tab', { name: 'Dịch vụ', exact: true }).click();
      await navigation.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
      await page.setViewportSize({ width: 320, height: 568 });
      await assertPwaFitsViewport(page);
      const colaBox = await page.getByTestId('minimart-item-cola').boundingBox();
      const waterBox = await page.getByTestId('minimart-item-water').boundingBox();
      assert.ok(
        colaBox && waterBox && Math.abs(colaBox.y - waterBox.y) < 3 && waterBox.x > colaBox.x,
        'the narrow store displays two product cards in one grid row',
      );
      assert.equal(
        await page.locator('[data-toast-layer] [data-state="open"]').count(),
        0,
        'catalog preview has no fixture error notice',
      );
      await page.screenshot({ path: resolve(directory, 'store-grid-selection-retained-320.png') });
      await page.getByRole('button', { name: /^Thêm vào giỏ ·/ }).click();
      await page.getByRole('button', { name: 'Giỏ hàng (2)', exact: true }).waitFor();
      const badge = page.getByTestId('cart-count-badge');
      assert.equal(await badge.innerText(), '2');
      const badgeStyle = await badge.evaluate((element) => {
        const style = globalThis.getComputedStyle(element);
        return { background: style.backgroundColor, foreground: style.color };
      });
      const rgb = badgeStyle.background.match(/\d+/g)?.map(Number);
      assert.ok(rgb && rgb[0] > rgb[1] * 1.5 && rgb[0] > rgb[2] * 1.5, 'cart quantity uses a visibly red badge');
      assert.notEqual(badgeStyle.background, badgeStyle.foreground, 'badge count contrasts with its surface');
      const badgeBox = await badge.boundingBox();
      assert.ok(
        badgeBox && badgeBox.width >= 19.9 && badgeBox.height >= 19.9,
        'quantity badge retains a legible 20px surface rather than collapsing to inline text height',
      );
      const cartBox = await page.getByRole('button', { name: 'Giỏ hàng (2)', exact: true }).boundingBox();
      assert.ok(
        badgeBox &&
          cartBox &&
          badgeBox.x + badgeBox.width / 2 > cartBox.x + cartBox.width / 2 &&
          badgeBox.y + badgeBox.height / 2 < cartBox.y + cartBox.height / 2,
        'quantity badge stays at the upper right rather than replacing the cart icon',
      );
      await page.setViewportSize({ width: 375, height: 667 });
      await page.waitForFunction(
        () => globalThis.document.querySelectorAll('[data-testid^="minimart-item-"]').length === 6,
      );
      await assertPwaFitsViewport(page);
      await page.screenshot({ path: resolve(directory, 'cart-badge-six-products-375.png') });
      await page.setViewportSize({ width: 320, height: 568 });

      assert.equal(
        await page.getByRole('button', { name: 'Đã thêm 2 món vào giỏ.', exact: true }).isDisabled(),
        true,
        'explicit add transfers the selection exactly once and clears it',
      );
      assert.equal(
        await page.getByRole('button', { name: 'Bớt Coca', exact: true }).count(),
        0,
        'adding clears the selected quantity',
      );
      assert.equal(requests.length, 0, 'adding to cart is not placing an order');
      await page.screenshot({ animations: 'disabled', path: resolve(directory, 'store-cart-added-320.png') });
      assert.equal(await page.getByRole('button', { name: /Đơn của tôi/ }).count(), 0);
      assert.equal(await page.getByText('SO26-1', { exact: true }).count(), 0, 'the unsent cart is not an order');
      await page.getByRole('button', { name: 'Giỏ hàng (2)', exact: true }).click();
      await page.getByTestId('cart-line-cola').getByText('46.000 ₫', { exact: true }).waitFor();
      // With the inline note the checkout body scrolls when the screen is short; it never clips its controls.
      const checkoutBody = { allowedScrollRegions: ['[data-testid="minimart-checkout-body"]'] };
      await assertPwaFitsViewport(page, checkoutBody);
      const confirmPurchase = page.getByRole('button', { name: 'Xác nhận mua', exact: true });
      // D1: confirming before a payment method is chosen asks for it and places nothing.
      await confirmPurchase.click();
      await page.getByText('Chọn cách thanh toán để đặt hàng.', { exact: true }).waitFor();
      assert.equal(requests.length, 0, 'no order without a payment method');
      await page.getByRole('button', { name: 'Cách thanh toán', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Cách thanh toán', exact: true })
        .getByRole('button', { name: 'Ghi vào phòng', exact: true })
        .click();
      // The optional note is typed in place on the checkout screen: no summary button, no popup.
      assert.equal(await page.getByRole('button', { name: 'Ghi chú cho nhân viên', exact: true }).count(), 0);
      const note = page.getByRole('textbox', { name: 'Ghi chú (không bắt buộc)', exact: true });
      await note.fill('Ghi chú đầy đủ '.repeat(40).slice(0, 500));
      assert.equal(await page.getByRole('dialog').count(), 0, 'typing the note opens no popup');
      assert.equal(await note.inputValue(), 'Ghi chú đầy đủ '.repeat(40).slice(0, 500));
      await assertPwaFitsViewport(page, checkoutBody);
      await note.fill('Ít đá');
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
      // A short screen, as when the keyboard is open: the note stays in place and the body scrolls to the actions.
      for (const [width, height] of [
        [390, 844],
        [390, 560],
      ]) {
        await page.setViewportSize({ width, height });
        await note.click();
        await note.scrollIntoViewIfNeeded();
        assert.equal(await insideViewport(note), true, `the note is inside the ${width}x${height} viewport`);
        assert.equal(await page.getByRole('dialog').count(), 0);
        await page.screenshot({
          animations: 'disabled',
          path: resolve(directory, `minimart-note-inline-${height}.png`),
        });
        await confirmPurchase.scrollIntoViewIfNeeded();
        assert.equal(await insideViewport(confirmPurchase), true, `Xác nhận mua is reachable at ${width}x${height}`);
      }
      await page.setViewportSize({ width: 320, height: 568 });
      await confirmPurchase.click();
      await page.getByRole('button', { name: 'Thử lại đơn đang chờ', exact: true }).waitFor();
      await assertPwaFitsViewport(page);
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(accepted.size, 1);
      assert.equal(requests.length, 1);
      assert.deepEqual(requests[0].items, [{ itemId: 'cola', qty: 2 }], 'cart quantity survives changing app tabs');
      assert.ok(quotes.length > 0, 'checkout obtained the authoritative backend preview');
      assert.equal(requests[0].expectedTotal, 46000, 'placement confirms the quoted total, not the stale catalog sum');
      assert.equal(await page.getByRole('button', { name: 'Xác nhận mua', exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Xem yêu cầu dịch vụ', exact: true }).click();
      await page.getByTestId('request-t1').waitFor();
      assert.equal(
        await navigation.getByRole('tab', { name: 'Dịch vụ', exact: true }).getAttribute('aria-selected'),
        'true',
      );
      await navigation.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
      await page.getByRole('button', { name: 'Thử lại đơn đang chờ', exact: true }).waitFor();
      assert.equal(requests.length, 1, 'viewing history must not submit or release the unresolved intent');
      changedCatalog = true;
      const retry = page.getByRole('button', { name: 'Thử lại đơn đang chờ', exact: true });
      // Exercise immediate QR navigation during hydration repeatedly, with no artificial ready-state wait.
      for (let reopen = 0; reopen < 4; reopen++) {
        await page.reload();
        await page.goto(`${origin}/#access_token=${token}`);
        await acceptPwaTerms(page, { stay: true });
        await page.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
        await retry.waitFor();
        assert.equal(requests.length, 1, 'reopening must not submit without the guest choosing retry');
      }
      await page.screenshot({ path: resolve(directory, 'pending-390.png'), fullPage: true });
      assert.ok(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth));
      assert.equal(
        await page.evaluate(() =>
          [...Object.values(globalThis.sessionStorage)].some((value) => value.includes('header.')),
        ),
        false,
      );
      for (const width of [320, 768]) {
        await page.setViewportSize({ width, height: 844 });
        assert.ok(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth));
        await page.screenshot({ path: resolve(directory, `pending-${width}.png`), fullPage: true });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      const readsBeforeConfirmation = catalogReads;
      await retry.click();
      await page.getByTestId('request-t1').waitFor();
      assert.equal(
        await navigation.getByRole('tab', { name: 'Dịch vụ', exact: true }).getAttribute('aria-selected'),
        'true',
      );
      assert.equal(requests.length, 2);
      assert.deepEqual(requests[0], requests[1]);
      assert.equal(accepted.size, 1);
      assert.equal(
        await page.evaluate(
          () => Object.keys(globalThis.sessionStorage).filter((key) => key.startsWith('stayflow:guest-order:')).length,
        ),
        0,
      );
      assert.ok(rejectedOrderReads > 0, 'delivery remains visible when the order follow-up read fails');
      assert.equal(await page.getByRole('button', { name: /Đơn của tôi/ }).count(), 0);
      await page.screenshot({ path: resolve(directory, 'recovered-services.png') });
      failOrderReads = false;
      await navigation.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
      await page.getByTestId('minimart-item-cola').getByText('Còn 8', { exact: true }).waitFor();
      assert.ok(catalogReads > readsBeforeConfirmation, 'confirmation refreshes catalog availability');
      await navigation.getByRole('tab', { name: 'Dịch vụ', exact: true }).click();
      await page.getByTestId('request-t1').click();
      assert.deepEqual(unhandledRoutes, [], 'request detail reads have explicit contract fixtures');
      await page.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).click();
      const readsBeforeCancellation = catalogReads;
      await page.getByRole('button', { name: 'Xác nhận hủy', exact: true }).click();
      await page.getByRole('dialog', { name: 'Bạn muốn hủy yêu cầu này?', exact: true }).waitFor({ state: 'hidden' });
      assert.equal(cancellations, 1);
      await page.getByRole('button', { name: 'Đóng', exact: true }).click();
      await navigation.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
      await page.getByTestId('minimart-item-cola').getByText('Còn 10', { exact: true }).waitFor();
      assert.ok(catalogReads > readsBeforeCancellation, 'cancellation refreshes returned stock without a page reload');
      await page.screenshot({ path: resolve(directory, 'cancelled-order-stock-refreshed.png') });
      // A new, normally acknowledged purchase follows the same Services destination.
      await page.getByRole('button', { name: 'Thêm Coca', exact: true }).click();
      await page.getByRole('button', { name: /^Thêm vào giỏ ·/ }).click();
      await page.getByRole('button', { name: 'Giỏ hàng (1)', exact: true }).click();
      await page.getByRole('button', { name: 'Cách thanh toán', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Cách thanh toán', exact: true })
        .getByRole('button', { name: 'Ghi vào phòng', exact: true })
        .click();
      await page.getByRole('button', { name: 'Xác nhận mua', exact: true }).click();
      await page.getByTestId('request-t2').waitFor();
      assert.equal(
        await navigation.getByRole('tab', { name: 'Dịch vụ', exact: true }).getAttribute('aria-selected'),
        'true',
      );
      assert.equal(requests.length, 3);
      assert.notEqual(requests[2].key, requests[1].key, 'a deliberate new purchase gets a new idempotency key');
      assert.equal(accepted.size, 2);
      assert.equal(await page.getByRole('button', { name: /Đơn của tôi/ }).count(), 0);
      await page.screenshot({ path: resolve(directory, 'confirmed-services.png') });
      // The first order is cut off, then an order read is refused with a 503, both on purpose.
      await expect.poll(() => [...new Set(reports)]).toEqual(['network', 'api_5xx']);
      assert.deepEqual(unhandledRoutes, [], 'all browser API reads have explicit contract-shaped fixtures');
      assert.deepEqual(errors, []);
      await page.screenshot({ path: resolve(directory, 'recovered-390.png'), fullPage: true });
    } catch (error) {
      await page.screenshot({ path: resolve(directory, 'failure.png'), fullPage: true }).catch(() => undefined);
      throw error;
    } finally {
      await browser.close();
    }
  },
  120000,
);
