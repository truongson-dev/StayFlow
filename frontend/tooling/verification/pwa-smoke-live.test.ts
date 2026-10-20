import { acceptPwaTerms } from './pwa-browser-controls.mjs';
import { chooseCalendarYear } from './calendar-year-wheel-controls.mjs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it, onTestFinished } from 'vitest';
import { generateReservationQrMutationOptions } from '../../packages/features/generate-reservation-qr';
import { checkOutStayMutationOptions } from '../../packages/features/check-out-stay';
import { createTaskApi } from '../../packages/entities/task';
import { guestOrderSchema } from '../../packages/entities/guest-minimart';
import { unwrapApiResult } from '../../packages/shared/api';
import {
  accommodationId,
  assertFixtureAlive,
  boundedHttpClient,
  inHouseStay,
  loggedSteps,
  mutate,
  readDatabaseJson,
  required,
  runtime,
} from './live-fixtures';
import { browserOptions } from './browser-fixture';
import { startNext, startPwaGateway, pwaGatewayAddress } from './pwa-host';

const step = loggedSteps('PWA smoke');

// Vitest can time out before the test body's finally runs. Release the owned
// gateway before the next case starts, and keep cleanup idempotent for both paths.
function registerCleanup(
  host: Awaited<ReturnType<typeof startNext>>,
  gateway: Awaited<ReturnType<typeof startPwaGateway>>,
  browser: Awaited<ReturnType<typeof chromium.launch>>,
  dispose: () => Promise<void>,
  saveTrace?: () => Promise<void>,
) {
  let pending: Promise<void> | undefined;
  const cleanup = () =>
    (pending ??= (async () => {
      try {
        await saveTrace?.();
      } finally {
        try {
          await browser.close();
        } finally {
          await host.stop();
          await new Promise<void>((done) => {
            gateway.close(() => done());
            gateway.closeAllConnections();
          });
          await dispose();
        }
      }
    })());
  onTestFinished(cleanup);
  return cleanup;
}

it.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))(
  'guest smoke: QR adoption, real request cancellation and checkout request again after reception cancellation',
  async () => {
    await assertFixtureAlive();
    const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/pwa-smoke');
    await mkdir(directory, { recursive: true });
    const manager = runtime();
    const host = await startNext();
    const gateway = await startPwaGateway(host.port, required('FE_HEADLESS_LIVE_URL'));
    const address = pwaGatewayAddress(gateway);
    if (!address || typeof address === 'string') throw new Error('Missing gateway port');
    const origin = `http://127.0.0.1:${address.port}${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}`;
    console.info('PWA smoke: launching browser');
    const browser = await chromium.launch(browserOptions());
    console.info('PWA smoke: browser ready');
    const context = await browser.newContext({
      locale: 'vi-VN',
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    console.info('PWA smoke: starting trace');
    await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
    console.info('PWA smoke: trace ready');
    let passed = false;
    const cleanup = registerCleanup(
      host,
      gateway,
      browser,
      () => manager.dispose(),
      () => context.tracing.stop(passed ? {} : { path: resolve(directory, 'trace.zip') }),
    );
    try {
      await expect
        .poll(
          async () => {
            try {
              return (await fetch(origin, { signal: AbortSignal.timeout(5000) })).status;
            } catch {
              return 0;
            }
          },
          { timeout: 30_000 },
        )
        .toBe(200);
      await step('login', () => manager.login('manager'));
      const stay = await inHouseStay(manager, 'SMOKE-QR', 'Nguyễn Hoàng Nam', step);
      const qr = await step('QR', () =>
        mutate(
          manager.queryClient,
          generateReservationQrMutationOptions({ ...manager.dependencies(), reservationId: stay.reservationId }),
          undefined,
        ),
      );
      const page = await context.newPage();
      page.setDefaultTimeout(30_000);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.name));
      await step('page open', async () => {
        try {
          await page.goto(`${origin}/${new URL(qr.guestUrl).hash}`);
          await acceptPwaTerms(page, { stay: true });
          await page.reload();
          await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).waitFor();
          expect(new URL(page.url()).hash).toBe('');
          expect(
            (await page.context().cookies()).some(
              (cookie) => cookie.name.startsWith('__Host-stayflow-guest-') && cookie.httpOnly && cookie.secure,
            ),
          ).toBe(true);
        } catch {
          throw new Error('Guest QR navigation failed');
        }
      });
      await page.getByRole('button', { name: 'Gọi dịch vụ', exact: true }).click();
      await page.getByRole('combobox', { name: 'Thể loại dịch vụ', exact: true }).click();
      await page.getByRole('option', { name: 'Dọn phòng', exact: true }).click();
      const content = `CI smoke request ${Date.now()}`;
      await page.getByRole('textbox', { name: /^Nội dung yêu cầu(?:\s*\*)?$/ }).fill(content);
      await page.getByRole('button', { name: 'Gửi yêu cầu', exact: true }).click();
      await page.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).waitFor();
      const tasks = unwrapApiResult(await createTaskApi(manager.client).list(accommodationId));
      const task = tasks.items.find((item) => item.content === content);
      if (!task) throw new Error('Browser-created task is missing from backend');
      await page.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).click();
      await page.getByRole('button', { name: 'Xác nhận hủy', exact: true }).click();
      await expect
        .poll(async () => unwrapApiResult(await createTaskApi(manager.client).detail(accommodationId, task.id)).status)
        .toBe('cancelled_by_guest');
      // Reception cancels while this same guest page stays mounted. The next server poll must clear the receipt.
      await page.getByRole('button', { name: 'Đóng', exact: true }).click();
      await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).click();
      await page.getByRole('tab', { name: 'Trả phòng', exact: true }).click();
      let checkoutRequests = 0;
      page.on('request', (request) => {
        if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/booking/guest/checkout-request')
          checkoutRequests++;
      });
      await page.getByRole('button', { name: 'Yêu cầu trả phòng', exact: true }).click();
      await page.getByRole('button', { name: 'Xác nhận trả phòng', exact: true }).click();
      const receipt = page.getByRole('list', { name: 'Tiến độ trả phòng', exact: true });
      await receipt.waitFor();
      expect(await page.getByTestId('request-checkout').count()).toBe(0);
      await page.getByRole('list', { name: 'Tiến độ trả phòng', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
      await page.getByText('Chờ lễ tân phụ trách', { exact: true }).waitFor();
      expect(await page.getByRole('textbox', { name: 'Tin nhắn', exact: true }).count()).toBe(0);
      await mutate(manager.queryClient, checkOutStayMutationOptions(manager.dependencies()), {
        bookingId: stay.bookingId,
        step: 'cancel',
      });
      await page.getByRole('button', { name: 'Yêu cầu trả phòng', exact: true }).waitFor({ timeout: 30_000 });
      await page.getByRole('button', { name: 'Yêu cầu trả phòng', exact: true }).click();
      await page.getByRole('button', { name: 'Xác nhận trả phòng', exact: true }).click();
      await receipt.waitFor();
      expect(checkoutRequests).toBe(2);
      expect(errors).toEqual([]);
      passed = true;
    } finally {
      await cleanup();
    }
  },
  120_000,
);

it.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))(
  'PWA recovers an actually committed order after losing its response and reloading the guest QR',
  async () => {
    await assertFixtureAlive();
    const manager = runtime();
    const host = await startNext();
    const gateway = await startPwaGateway(host.port, required('FE_HEADLESS_LIVE_URL'));
    const address = pwaGatewayAddress(gateway);
    if (!address || typeof address === 'string') throw new Error('Missing gateway port');
    const origin = `http://127.0.0.1:${address.port}${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}`;
    console.info('PWA smoke: launching browser');
    const browser = await chromium.launch(browserOptions());
    console.info('PWA smoke: browser ready');
    const cleanup = registerCleanup(host, gateway, browser, () => manager.dispose());
    try {
      await expect
        .poll(
          async () => {
            try {
              return (await fetch(origin, { signal: AbortSignal.timeout(5000) })).status;
            } catch {
              return 0;
            }
          },
          { timeout: 30_000 },
        )
        .toBe(200);
      await step('login', () => manager.login('manager'));
      const stay = await inHouseStay(manager, 'ORDER-REPLAY', 'Khách Thử Khôi Phục', step);
      const qr = await step('QR', () =>
        mutate(
          manager.queryClient,
          generateReservationQrMutationOptions({ ...manager.dependencies(), reservationId: stay.reservationId }),
          undefined,
        ),
      );
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        locale: 'vi-VN',
        isMobile: true,
        hasTouch: true,
      });
      page.setDefaultTimeout(30_000);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.name));
      const attempts: { key: string; items: unknown; settlement: unknown; note: unknown; orderId: string }[] = [];
      await page.route('**/api/inventory/**/guest/orders', async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        // The request reaches the packaged Kotlin backend and commits before only the browser's response is lost.
        const response = await route.fetch();
        expect(response.status()).toBe(201);
        const order = guestOrderSchema.parse(await response.json());
        const body = route.request().postDataJSON();
        attempts.push({
          key: route.request().headers()['idempotency-key']!,
          items: body.items,
          settlement: body.settlement,
          note: body.note,
          orderId: order.id,
        });
        if (attempts.length === 1) return route.abort('failed');
        return route.fulfill({ response });
      });
      const openQr = () =>
        step('page open', async () => {
          try {
            await page.goto(`${origin}/${new URL(qr.guestUrl).hash}`);
            await acceptPwaTerms(page, { stay: true });
          } catch {
            throw new Error('Guest QR navigation failed');
          }
        });
      await openQr();
      await page.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
      await page.getByRole('textbox', { name: 'Tìm món hoặc dịch vụ', exact: true }).fill('Giặt ủi');
      await page.getByRole('button', { name: 'Thêm Giặt ủi', exact: true }).click();
      await page.getByRole('button', { name: 'Giỏ hàng (0)', exact: true }).waitFor();
      await page.getByRole('button', { name: /^Thêm vào giỏ ·/ }).click();
      await page.getByRole('button', { name: 'Giỏ hàng (1)', exact: true }).click();
      await page.getByRole('button', { name: 'Xác nhận mua', exact: true }).click();
      await page.getByText('Chọn cách thanh toán để đặt hàng.', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Cách thanh toán', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Cách thanh toán', exact: true })
        .getByRole('button', { name: 'Ghi vào phòng', exact: true })
        .click();
      await page.getByRole('textbox', { name: 'Ghi chú (không bắt buộc)', exact: true }).fill('Giặt riêng đồ trắng');
      expect(attempts).toHaveLength(0);
      await page.getByRole('button', { name: 'Xác nhận mua', exact: true }).click();
      const retry = page.getByRole('button', { name: 'Thử lại đơn đang chờ', exact: true });
      await retry.waitFor();
      expect(attempts).toHaveLength(1);
      const counts = () =>
        readDatabaseJson(
          "SELECT json_build_object('orders',count(*),'tasks',count(DISTINCT task_id)) FROM service_orders WHERE reservation_id=:'stay';",
          { stay: stay.reservationId },
        );
      expect(counts()).toEqual({ orders: 1, tasks: 1 });
      await page.reload();
      await openQr();
      await page.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
      await retry.waitFor();
      expect(attempts).toHaveLength(1);
      await retry.click();
      await expect.poll(() => attempts.length).toBe(2);
      await expect
        .poll(() =>
          page.evaluate(
            () => Object.keys(sessionStorage).filter((key) => key.startsWith('stayflow:guest-order:')).length,
          ),
        )
        .toBe(0);
      expect(attempts[1]).toEqual(attempts[0]);
      expect(counts()).toEqual({ orders: 1, tasks: 1 });
      expect(errors).toEqual([]);
    } finally {
      await cleanup();
    }
  },
  120_000,
);

it.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))(
  'PWA onboarding uses dated hotel availability and reception reads the declared person',
  async () => {
    await assertFixtureAlive();
    const owner = runtime();
    const host = await startNext();
    const gateway = await startPwaGateway(host.port, required('FE_HEADLESS_LIVE_URL'));
    const address = pwaGatewayAddress(gateway);
    if (!address || typeof address === 'string') throw new Error('Missing gateway port');
    const origin = `http://127.0.0.1:${address.port}${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}`;
    console.info('PWA smoke: launching browser');
    const browser = await chromium.launch(browserOptions());
    console.info('PWA smoke: browser ready');
    const cleanup = registerCleanup(host, gateway, browser, () => owner.dispose());
    try {
      await expect
        .poll(
          async () => {
            try {
              return (await fetch(origin, { signal: AbortSignal.timeout(5000) })).status;
            } catch {
              return 0;
            }
          },
          { timeout: 30000 },
        )
        .toBe(200);
      await step('login', () => owner.login('owner'));
      const { createHttpClient } = await import('../../packages/shared/api');
      const { checkinOptionsSchema, checkinGroupPath } = await import('../../packages/entities/checkin-group');
      const { createGuestApi } = await import('../../packages/entities/guest');
      const client = boundedHttpClient(createHttpClient({ baseUrl: required('FE_HEADLESS_LIVE_URL') }));
      const options = await step('hotel options', async () =>
        unwrapApiResult(await client.request(`${checkinGroupPath(accommodationId)}/options`, checkinOptionsSchema)),
      );
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'vi-VN' });
      page.setDefaultTimeout(30_000);
      const label = (date: string) =>
        new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full', timeZone: 'UTC' }).format(
          Date.parse(`${date}T00:00:00Z`),
        );
      const tomorrow = new Date(Date.parse(`${options.today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
      await step('page open', async () => {
        await page.goto(`${origin}/checkin?accommodation=${accommodationId}`);
        await acceptPwaTerms(page);
      });
      await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      await page.getByRole('button', { name: label(options.today), exact: true }).click();
      if (options.today.slice(0, 7) !== tomorrow.slice(0, 7))
        await page.getByRole('button', { name: 'Xem tháng sau', exact: true }).click();
      await page.getByRole('button', { name: label(tomorrow), exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByRole('combobox', { name: 'Mục đích lưu trú', exact: true }).click();
      await page.getByRole('option', { name: 'Du lịch', exact: true }).click();
      // Read the hotel's actual response for the range selected in the browser, never the undated catalog order.
      const availabilityResponse = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          response.ok() &&
          url.pathname.endsWith(`${checkinGroupPath(accommodationId)}/options`) &&
          url.searchParams.get('checkInDate') === options.today &&
          url.searchParams.get('checkOutDate') === tomorrow
        );
      });
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      const availability = checkinOptionsSchema.parse(await (await availabilityResponse).json());
      expect(availability.accommodationName).toBe(options.accommodationName);
      const room = availability.roomTypes.find((type) => type.availableCount !== 0);
      const roomDropdown = page.getByRole('combobox', { name: 'Chọn hạng phòng', exact: true });
      await roomDropdown.click();
      if (room) {
        const choice = page.getByRole('option').filter({ has: page.getByText(room.name, { exact: true }) });
        const countLabel =
          room.availableCount == null
            ? 'Lễ tân xác nhận số phòng trống'
            : room.availableCount === 1
              ? 'Còn 1 phòng'
              : `Còn ${room.availableCount} phòng`;
        await choice.getByText(countLabel, { exact: false }).waitFor();
        expect(await choice.isEnabled()).toBe(true);
        expect(await choice.innerText()).toContain(countLabel);
        await choice.click();
      } else {
        for (const type of availability.roomTypes) {
          const soldOut = page.getByRole('option').filter({ has: page.getByText(type.name, { exact: true }) });
          await soldOut.waitFor();
          expect(await soldOut.isDisabled()).toBe(true);
        }
        await page.getByRole('option', { name: 'Nhờ lễ tân tư vấn', exact: true }).click();
      }
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByRole('combobox', { name: 'Bạn đặt phòng qua đâu?', exact: true }).click();
      await page.getByRole('option', { name: 'Đặt trực tiếp với khách sạn', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByRole('button', { name: 'Nhập tay / dùng hộ chiếu', exact: true }).click();
      await page.locator('#representative-fullName').fill('Khách Kiểm Thử PWA');
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.locator('[data-person-question="birth"]').waitFor();
      await page.getByRole('button', { name: 'Ngày sinh', exact: true }).click();
      await chooseCalendarYear(page, 1990);
      const birthDate = `1990-${options.today.slice(5, 7)}-02`;
      await page.getByRole('button', { name: label(birthDate), exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.locator('[data-person-question="profile"]').waitFor();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.locator('[data-person-question="document"]').waitFor();
      await page.locator('#representative-documentNumber').fill('079190667788');
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.locator('[data-person-question="address"]').waitFor();
      await page.locator('#representative-address').fill('12 Trần Phú, Đà Nẵng');
      await page.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
      await page.getByRole('button', { name: 'Tôi đi một mình', exact: true }).click();
      await page.getByRole('button', { name: 'Hoàn tất và tạo QR', exact: true }).click();
      const qr = page.getByRole('img', { name: /^Mã QR khai báo / });
      await qr.waitFor();
      const code = ((await qr.getAttribute('aria-label')) ?? (await qr.getAttribute('alt')))?.match(
        /[A-Z0-9]{6}$/,
      )?.[0];
      if (!code) throw new Error('Missing declaration receipt code');
      const group = unwrapApiResult(await createGuestApi(owner.client).checkinGroup(accommodationId, code)).group;
      if (room) {
        expect(group.preferredRoomTypeId).toBe(room.id);
        expect(group.preferredRoomTypeName).toBe(room.name);
      } else {
        expect(group.preferredRoomTypeId ?? null).toBeNull();
        expect(group.preferredRoomTypeName ?? null).toBeNull();
      }
      expect(group.people[0]?.person?.fullName).toBe('Khách Kiểm Thử PWA');
      expect(group.people[0]?.person?.dateOfBirth).toBe(birthDate);
      expect(group.people[0]?.person?.documentNumber).toBe('079190667788');
      expect(group.people[0]?.person?.address).toBe('12 Trần Phú, Đà Nẵng');
      expect(group.people[0]?.reservationId).toBeNull();
    } finally {
      await cleanup();
    }
  },
  120000,
);
