import { expect } from 'vitest';

/** Back to the window or app: the browser tells the page it is visible, as it does for a tab brought to the front. */
const focusBack = (page) =>
  page.evaluate(() => globalThis.document.dispatchEvent(new globalThis.Event('visibilitychange', { bubbles: true })));

/**
 * A focus asks again unless a read is still on its way, which it joins; so it is sent until one read is seen.
 * `retries` also moves the page's clock, which is what releases the one retry of a failed read.
 */
async function readAgain(page, access, reads, retries = false) {
  const before = access.reads();
  await expect
    .poll(async () => {
      if (access.reads() === before) await focusBack(page);
      else if (retries) await page.clock.fastForward(2_000);
      return access.reads();
    })
    .toBe(before + reads);
}

/**
 * The account's rights are shown again after a refresh, a focus or its own change, never on a timer, and a failed
 * read of them leaves the screen as it is. The page runs on `page.clock`, so no step waits for real time.
 * `access` counts the rights reads of the app and makes them fail; `reports` collects what the app counts of its failures.
 */
export async function verifyAccessRefresh({ page, fixture, access, openStay, reports }) {
  await openStay();
  await page.getByRole('button', { name: 'Xem giấy tờ', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Giấy tờ khách', exact: true })
    .getByRole('button', { name: 'Sửa', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Sửa giấy tờ khách', exact: true });
  const name = dialog.getByRole('textbox', { name: 'Họ tên', exact: true });
  await name.fill('Nguyễn Minh Bình');
  const opened = access.reads();
  expect(opened).toBeGreaterThan(0);

  // However long the dialog stays open, no timer reads the rights again.
  await page.clock.fastForward(95_000);
  expect(access.reads()).toBe(opened);

  // Back to the window: the rights are read once more.
  await readAgain(page, access, 1);
  expect(access.reads()).toBe(opened + 1);

  // The read fails, and so does its one retry: the dialog and its text stay.
  access.fail(true);
  await readAgain(page, access, 2, true);
  await page.clock.fastForward(1_000);
  // Both failed reads are one server failure to count: the app reports a kind once per window.
  await expect.poll(() => reports).toEqual(['api_5xx']);
  expect(await dialog.isVisible()).toBe(true);
  expect(await name.inputValue()).toBe('Nguyễn Minh Bình');
  expect(await page.getByText('Chưa tải được quyền tài khoản.').count()).toBe(0);

  // When the read works again the screen is still the same one.
  access.fail(false);
  await readAgain(page, access, 1);
  await page.clock.fastForward(1_000);
  expect(await name.inputValue()).toBe('Nguyễn Minh Bình');
  // Focus never asks for the audited document again.
  expect(fixture.documentReads).toBe(1);
}
