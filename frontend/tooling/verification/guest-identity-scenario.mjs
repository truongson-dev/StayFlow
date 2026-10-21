import { expect } from 'vitest';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

/** Component-browser checks share behavior; each app keeps its actual screen, overlays and runtime. */
export async function verifyGuestIdentity({ page, fixture, app, openStay, reports }) {
  const capture = async (name) => {
    if (!process.env.FE_BROWSER_REPORT_DIR) return;
    await mkdir(process.env.FE_BROWSER_REPORT_DIR, { recursive: true });
    await page.screenshot({
      path: resolve(process.env.FE_BROWSER_REPORT_DIR, `${app}-${name}.png`),
      animations: 'disabled',
    });
  };
  // A refused save marks the first invalid field, then moves focus to it after the next paint. Typing elsewhere
  // before that focus lands would be redirected into the invalid field.
  const refused = async (field) => {
    await expect.poll(() => field.getAttribute('aria-invalid')).toBe('true');
    await expect.poll(() => field.evaluate((element) => element === element.ownerDocument.activeElement)).toBe(true);
  };
  await openStay();
  await page.getByRole('button', { name: 'Xem giấy tờ', exact: true }).click();
  let dialog = page.getByRole('dialog', { name: 'Giấy tờ khách', exact: true });
  await dialog.getByText('050205003191', { exact: true }).waitFor();
  await dialog.getByText('15/08/1992', { exact: true }).waitFor();
  await capture('view');
  expect(fixture.documentReads).toBe(1);
  // Focus changes must not issue another audited GET.
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event('focus')));
  await dialog.getByRole('button', { name: 'Sửa', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Sửa giấy tờ khách', exact: true });
  const save = dialog.getByRole('button', { name: 'Lưu', exact: true });
  expect(await save.isEnabled()).toBe(true);
  await capture('edit');
  await save.click();
  await refused(dialog.getByRole('textbox', { name: 'Lý do sửa', exact: true }));
  expect(fixture.corrections).toHaveLength(0);
  await dialog.getByRole('textbox', { name: 'Số giấy tờ', exact: true }).fill('bad');
  await dialog.getByRole('textbox', { name: 'Lý do sửa', exact: true }).fill('Đối chiếu lại giấy tờ của khách');
  await save.click();
  await refused(dialog.getByRole('textbox', { name: 'Số giấy tờ', exact: true }));
  expect(fixture.corrections).toHaveLength(0);
  await dialog.getByRole('textbox', { name: 'Họ tên', exact: true }).fill('Nguyễn Minh Anh');
  await dialog.getByRole('textbox', { name: 'Số giấy tờ', exact: true }).fill('040205003191');
  await dialog.getByText('Tối đa 200 ký tự. Không nhập số giấy tờ vào lý do sửa.', { exact: true }).waitFor();
  await capture('edit');
  await save.click();
  dialog = page.getByRole('dialog', { name: 'Giấy tờ khách', exact: true });
  await dialog.getByText('040205003191', { exact: true }).waitFor();
  if (app === 'extension') await dialog.getByText(/Vui lòng cập nhật giấy tờ này trong PMS nữa\./).waitFor();
  else expect(await dialog.getByText(/Vui lòng cập nhật giấy tờ này trong PMS nữa\./).count()).toBe(0);
  expect(fixture.documentReads).toBe(1);
  expect(fixture.corrections).toHaveLength(1);
  expect(fixture.corrections[0].reason).toBe('Đối chiếu lại giấy tờ của khách');
  expect(Object.keys(fixture.corrections[0].person).sort()).toEqual(
    ['fullName', 'dateOfBirth', 'gender', 'nationality', 'documentType', 'documentNumber', 'phone', 'address'].sort(),
  );
  const stored = await page.evaluate(async () =>
    JSON.stringify({
      local: Object.entries(globalThis.localStorage),
      session: Object.entries(globalThis.sessionStorage),
      extension: globalThis.chrome?.storage ? await globalThis.chrome.storage.local.get(null) : {},
    }),
  );
  expect(stored).not.toContain('040205003191');
  expect(stored).not.toContain('050205003191');
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  const stay = app === 'console' ? page.getByRole('region', { name: 'Chi tiết lưu trú', exact: true }) : page;
  await stay.getByText('Nguyễn Minh Anh', { exact: true }).waitFor();
  // A close removes the query. Reopening must fetch authoritative data, even on the same person.
  fixture.documentMode = 'purged';
  await page.getByRole('button', { name: 'Xem giấy tờ', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Giấy tờ khách', exact: true });
  await dialog.getByText('Dữ liệu giấy tờ đã được xóa.', { exact: true }).waitFor();
  expect(await dialog.getByRole('button', { name: 'Sửa', exact: true }).count()).toBe(0);
  expect(await dialog.getByRole('button', { name: 'Xóa thông tin khách', exact: true }).count()).toBe(0);
  expect(await dialog.getByText('040205003191', { exact: true }).count()).toBe(0);
  expect(fixture.documentReads).toBe(2);
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  fixture.documentMode = 'unavailable';
  await page.getByRole('button', { name: 'Xem giấy tờ', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Giấy tờ khách', exact: true });
  await dialog.getByText('Chưa tải được giấy tờ.', { exact: true }).waitFor();
  // The app counts the unavailable read as one server failure and sends nothing of the document.
  await expect.poll(() => reports).toEqual(['api_5xx']);
  fixture.documentMode = 'normal';
  await dialog.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await dialog.getByText('040205003191', { exact: true }).waitFor();
  expect(fixture.documentReads).toBe(4);
  // Purge can race an already-open editor. Its failed save must erase the draft and readable copy.
  await dialog.getByRole('button', { name: 'Sửa', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Sửa giấy tờ khách', exact: true });
  await dialog.getByRole('textbox', { name: 'Lý do sửa', exact: true }).fill('Đối chiếu giấy tờ');
  fixture.documentMode = 'purged';
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Giấy tờ khách', exact: true });
  await dialog.getByText('Dữ liệu giấy tờ đã được xóa.', { exact: true }).waitFor();
  expect(await dialog.getByText('040205003191', { exact: true }).count()).toBe(0);
  expect(await dialog.getByRole('textbox').count()).toBe(0);
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  fixture.documentMode = 'normal';
  // The guest's own erasure request: a second popup confirms it, a refusal keeps both dialogs, success shows what is left.
  const beforeErasure = JSON.parse(JSON.stringify(fixture.document));
  await page.getByRole('button', { name: 'Xem giấy tờ', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Giấy tờ khách', exact: true });
  await dialog.getByText('040205003191', { exact: true }).waitFor();
  await dialog.getByRole('button', { name: 'Xóa thông tin khách', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Xóa thông tin khách?', exact: true });
  await confirm.getByText('Dành cho khách yêu cầu xóa thông tin cá nhân của mình.', { exact: true }).waitFor();
  await confirm.getByText('Không thể khôi phục sau khi xóa.', { exact: true }).waitFor();
  expect(fixture.erasures.attempts).toBe(0);
  await capture('erase-confirm');
  await confirm.getByRole('button', { name: 'Hủy', exact: true }).click();
  await confirm.waitFor({ state: 'detached' });
  expect(fixture.erasures.attempts).toBe(0);
  await dialog.getByRole('button', { name: 'Xóa thông tin khách', exact: true }).click();
  fixture.documentMode = 'erase-denied';
  await confirm.getByRole('button', { name: 'Xóa thông tin', exact: true }).click();
  await expect.poll(() => fixture.erasures.attempts).toBe(1);
  await confirm.waitFor();
  expect(await confirm.getByRole('button', { name: 'Xóa thông tin', exact: true }).isEnabled()).toBe(true);
  fixture.documentMode = 'normal';
  await confirm.getByRole('button', { name: 'Xóa thông tin', exact: true }).click();
  await confirm.waitFor({ state: 'detached' });
  dialog = page.getByRole('dialog', { name: 'Giấy tờ khách', exact: true });
  await dialog.getByText('000000000000', { exact: true }).waitFor();
  expect(fixture.erasures).toEqual({ attempts: 2, done: 1 });
  expect(await dialog.getByText('040205003191', { exact: true }).count()).toBe(0);
  expect(await dialog.getByRole('button', { name: 'Sửa', exact: true }).count()).toBe(0);
  expect(await dialog.getByRole('button', { name: 'Xóa thông tin khách', exact: true }).count()).toBe(0);
  await capture('erased');
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  // After retention deleted the data every screen reads the one shared label instead of a name.
  Object.assign(fixture.stays[0].occupants[0], { fullName: null, erased: true });
  await page.reload();
  await openStay();
  await stay.getByText('Đã xóa', { exact: true }).first().waitFor();
  expect(await stay.getByText('Nguyễn Minh Anh', { exact: true }).count()).toBe(0);
  await capture('erased-stay');
  Object.assign(fixture.document, beforeErasure);
  Object.assign(fixture.stays[0].occupants[0], { fullName: 'Nguyễn Minh Anh', erased: false });
  fixture.identity.permissionCodes = fixture.identity.permissionCodes.filter((code) => code !== 'guest.guest.update');
  await page.reload();
  await openStay();
  await page.getByRole('button', { name: 'Xem giấy tờ', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Giấy tờ khách', exact: true });
  await dialog.getByText('040205003191', { exact: true }).waitFor();
  expect(await dialog.getByRole('button', { name: 'Sửa', exact: true }).count()).toBe(0);
  expect(await dialog.getByRole('button', { name: 'Xóa thông tin khách', exact: true }).count()).toBe(0);
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  fixture.identity.permissionCodes = fixture.identity.permissionCodes.filter((code) => code !== 'guest.identity.read');
  await page.reload();
  await openStay();
  expect(await page.getByRole('button', { name: 'Xem giấy tờ', exact: true }).count()).toBe(0);
}
