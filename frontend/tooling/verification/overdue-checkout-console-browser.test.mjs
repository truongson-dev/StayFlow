import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { cleanupAll } from './cleanup.mjs';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { groupBookingDetail, nativeReservationConsoleFixture } from './native-reservation-console-fixture.mjs';
import { isProcessStepRequest } from './process-step-fixture.mjs';

const enabled = process.env.FE_OVERDUE_CHECKOUT_BROWSER_TEST === '1';
const output = resolve(process.env.SHOTS ?? 'test-results/overdue-checkout');

/**
 * A nightly stay due out 26/10 12:00 (Asia/Ho_Chi_Minh) that leaves 28/10 15:00: two nights at their own price, then
 * three late hours by the tiers. Synthetic HTTP, so this proves the fee step's presentation, not the pricing.
 */
const overdue = {
  scheduledCheckOut: '2026-10-26T05:00:00Z',
  departureAt: '2026-10-28T08:00:00Z',
  lateMinutes: 180,
  lateAmount: 300000,
  nights: [
    { date: '2026-10-26', amount: 1000000 },
    { date: '2026-10-27', amount: 1000000 },
  ],
};
const viewports = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

async function withConsoleFixture(run) {
  const { origin, stop } = await startConsoleHost();
  let browser;
  try {
    browser = await chromium.launch(browserOptions());
    const page = await browser.newPage({ viewport: viewports[0], locale: 'vi-VN' });
    const fixture = nativeReservationConsoleFixture();
    await fixture.install(page);
    await rememberConsoleSession(page, origin, fixture.session);
    await mkdir(output, { recursive: true });
    await run({ page, fixture, origin });
    expect(fixture.errors, 'Unexpected browser exceptions').toEqual([]);
    expect(fixture.unexpected, 'Unimplemented fixture requests').toEqual([]);
  } finally {
    await cleanupAll(() => browser?.close(), stop);
  }
}

/** An amount as the Console writes it (`1.000.000 ₫`, a no-break space before the sign), whatever its exact space. */
const money = (digits) => new RegExp(`^${digits.replaceAll('.', '\\.')}\\s*₫$`);

async function expectNoHorizontalOverflow(page, dialog) {
  await expect
    .poll(() => page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth + 1))
    .toBe(true);
  await expect.poll(() => dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
}

/** The fee step of the mock: the overdue section, its rows, the total and the surcharge decision, at both widths. */
async function checkOverdueFeeStep(page, dialog, name) {
  const surcharge = dialog.getByRole('radiogroup', { name: 'Phụ thu trả muộn', exact: true });
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await dialog.getByText('Ở quá giờ trả phòng', { exact: true }).waitFor();
    expect(await dialog.getByText('Chọn tính hoặc miễn phụ thu trả muộn.').count()).toBe(0);
    for (const text of [
      'Dự kiến trả 26/10, 12:00. Khách đi 28/10, 15:00.',
      'Tiền phòng 26/10 · 1 đêm',
      'Tiền phòng 27/10 · 1 đêm',
      'Phụ thu trả muộn · 3 giờ',
      'Tổng ở quá giờ',
    ])
      expect(await dialog.getByText(text, { exact: true }).count(), text).toBe(1);
    expect(await dialog.getByText(money('2.300.000')).count()).toBe(1);
    expect(await dialog.getByText('Phí phát sinh', { exact: true }).count()).toBeGreaterThan(0);
    expect(await surcharge.getByRole('radio').allTextContents()).toEqual(['Tính phụ thu', 'Miễn phụ thu']);
    expect(await dialog.getByText(money('1.000.000')).count()).toBe(2);
    expect(await dialog.getByText(money('300.000')).count()).toBe(1);
    await expectNoHorizontalOverflow(page, dialog);
    await page.screenshot({ animations: 'disabled', path: resolve(output, `${name}-${viewport.width}.png`) });
  }
  await page.setViewportSize(viewports[0]);
  // "Miễn phụ thu" leaves the three hours out of the total and the nights in it.
  await surcharge.getByRole('radio', { name: 'Miễn phụ thu', exact: true }).click();
  await dialog.getByText(money('2.000.000')).waitFor();
  expect(await dialog.getByText(money('2.300.000')).count()).toBe(0);
  await surcharge.getByRole('radio', { name: 'Tính phụ thu', exact: true }).click();
  await dialog.getByText(money('2.300.000')).waitFor();
}

async function openCheckout(page, origin) {
  await page.goto(`${origin}/hotel/reservations`);
  await page
    .getByRole('main')
    .getByRole('button', { name: /^Phòng 101,/ })
    .click();
  const detail = page.getByRole('region', { name: 'Chi tiết lưu trú', exact: true });
  await detail.getByRole('heading', { name: 'Phòng 101', exact: true }).waitFor();
  await detail.getByRole('button', { name: 'Trả phòng', exact: true }).click();
}

it.runIf(enabled)(
  'shows the nights, late hours and total of a stay left past its check-out in the fee step of a stay checkout',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      fixture.preview = {
        ...fixture.preview,
        state: 'REVIEW_REQUIRED',
        inspectionRequired: false,
        policyCode: 'BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED',
        policyParams: { amount: 300000 },
        overdue,
      };
      await openCheckout(page, origin);
      const dialog = page.getByRole('dialog', { name: 'Trả phòng · 101', exact: true });
      await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await checkOverdueFeeStep(page, dialog, 'stay');
      expect(
        fixture.requests.filter(
          ({ method, path }) =>
            method === 'POST' && !path.startsWith('/api/authentication/') && !isProcessStepRequest(path),
        ),
        'Reading the fee step must not write checkout',
      ).toEqual([]);
      // The only thing the dialog reported: the room's case, its opener and the fee step being shown.
      expect(fixture.processSteps.cases.map(({ processId, subject }) => ({ processId, subject }))).toEqual([
        { processId: 'Process_Checkout', subject: { type: 'BOOKING_ROOM', id: 'stay-1' } },
      ]);
      expect(fixture.processSteps.steps.map(({ elementId, lifecycle }) => `${elementId}:${lifecycle}`)).toEqual([
        'Task_ReceptionCheckOutRoom:START',
        'Task_SummarizeCharges:START',
      ]);
    });
  },
  90_000,
);

it.runIf(enabled)(
  'shows the nights, late hours and total of a room left past its check-out in the fee step of a booking checkout',
  async () => {
    await withConsoleFixture(async ({ page, fixture, origin }) => {
      fixture.bookingCheckout = {
        bookingId: 'group-booking',
        bookingStatus: 'CHECKED_IN',
        checkout: {
          id: 'booking-departure',
          triggerSource: 'RECEPTION',
          initiatedAt: fixture.now,
          inspectionRequired: false,
          inspectionSkippedAt: fixture.now,
          inspectionTaskIds: [],
        },
        lateSurcharge: {
          tier: 'TIER_1',
          amount: 300000,
          autoApplyToFolio: false,
          rooms: [{ bookingRoomId: 'booking-room', roomCode: '101', tier: 'TIER_1', amount: 300000, overdue }],
        },
      };
      fixture.handle = async ({ path, method, json }) => {
        if (method === 'GET' && path === '/api/booking/accommodations/hotel/bookings/group-booking') {
          await json(groupBookingDetail(fixture));
          return true;
        }
        if (method === 'GET' && path === '/api/billing/accommodations/hotel/bookings/group-booking/folio') {
          await json(fixture.groupAccount.folio);
          return true;
        }
        return false;
      };
      await openCheckout(page, origin);
      const dialog = page.getByRole('dialog', { name: 'Trả phòng', exact: true });
      await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await checkOverdueFeeStep(page, dialog, 'booking');
      expect(
        fixture.requests.filter(
          ({ method, path }) =>
            method === 'POST' && !path.startsWith('/api/authentication/') && !isProcessStepRequest(path),
        ),
        'Reading the fee step must not write checkout',
      ).toEqual([]);
      // The only thing the dialog reported: the room's case, its opener and the fee step being shown.
      expect(fixture.processSteps.cases.map(({ processId, subject }) => ({ processId, subject }))).toEqual([
        { processId: 'Process_Checkout', subject: { type: 'BOOKING_ROOM', id: 'stay-1' } },
      ]);
      expect(fixture.processSteps.steps.map(({ elementId, lifecycle }) => `${elementId}:${lifecycle}`)).toEqual([
        'Task_ReceptionInitiate:START',
        'Task_SummarizeCharges:START',
      ]);
    });
  },
  90_000,
);
