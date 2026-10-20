import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { expect } from 'vitest';
import { nativeReservationConsoleFixture } from './native-reservation-console-fixture.mjs';

export function stayCheckoutStageFixture() {
  const fixture = nativeReservationConsoleFixture();
  const yesterday = new Date(Date.now() - 3600000).toISOString();
  fixture.stays.forEach((stay, i) => {
    stay.checkoutStage = ['AWAITING_INSPECTION', 'AWAITING_PAYMENT', 'IN_PROGRESS'][i] ?? null;
    stay.overdue = i < 4;
    if (stay.overdue) stay.checkOut = yesterday;
  });
  fixture.handle = ({ path, json }) => {
    if (path.endsWith('/reservations/context')) return json({ nativePms: true, timeZone: fixture.hotel.timeZone });
    return false;
  };
  return fixture;
}

/** Real application and polling with synthetic HTTP facts; this is component-browser evidence. */
export async function checkStayCheckoutStageCards(page, fixture, app) {
  const directory = resolve(process.env.SHOTS ?? `${tmpdir()}/stayflow-stay-stage-shots`);
  await mkdir(directory, { recursive: true });
  const card = (code) => page.getByRole('button', { name: new RegExp(`^Phòng ${code}(,|$)`) });
  const labels = ['Chờ kiểm phòng', 'Chờ thanh toán', 'Đang trả phòng'];
  for (const [i, label] of labels.entries()) {
    const room = card(101 + i);
    await expect.poll(() => room.getByText(label, { exact: true }).count()).toBe(1);
    expect(await room.getByText('Quá giờ trả phòng', { exact: true }).count()).toBe(0);
    expect(await room.getByText('Trả phòng hôm nay', { exact: true }).count()).toBe(0);
    expect(await room.locator('[data-tone="warning"]').count()).toBeGreaterThan(0);
    await room.screenshot({ path: resolve(directory, `${app}-${i + 1}.png`) });
  }
  await page.screenshot({ path: resolve(directory, `${app}-checkout-stages.png`) });
  // Housekeeping result, recorded charges and cleared payment become visible on the next existing list poll.
  for (const [stage, label] of [
    ['IN_PROGRESS', 'Đang trả phòng'],
    ['AWAITING_PAYMENT', 'Chờ thanh toán'],
    ['IN_PROGRESS', 'Đang trả phòng'],
  ]) {
    const reads = fixture.requests.filter((request) => request.path.endsWith('/reservations/managed')).length;
    fixture.stays[0].checkoutStage = stage;
    await page.clock.fastForward(30_100);
    await expect
      .poll(() => fixture.requests.filter((request) => request.path.endsWith('/reservations/managed')).length)
      .toBeGreaterThan(reads);
    await expect.poll(() => card(101).getByText(label, { exact: true }).count()).toBe(1);
  }
  fixture.stays[0].checkoutStage = null;
  await page.clock.fastForward(30_100);
  await expect.poll(() => card(101).getByText('Quá giờ trả phòng', { exact: true }).count()).toBe(1);
  expect(
    fixture.requests.filter((request) => request.method !== 'GET' && !request.path.startsWith('/api/authentication/')),
  ).toEqual([]);
}
