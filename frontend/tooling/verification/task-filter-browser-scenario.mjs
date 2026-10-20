import assert from 'node:assert/strict';
import { resolve } from 'node:path';
export async function verifyTaskFilter(page, directory) {
  await page.getByRole('button', { name: 'Nhân viên', exact: true }).click();
  const open = () => page.getByRole('button', { name: 'Lọc yêu cầu, công việc', exact: true }).click();
  await page.getByRole('button', { name: 'Nhân viên', exact: true }).click();
  await page.screenshot({ path: resolve(directory, 'dispatch-staff-tab.png') });
  await page.getByRole('button', { name: 'Lọc nhân viên', exact: true }).click();
  const staff = page.getByRole('dialog', { name: 'Lọc nhân viên', exact: true });
  assert.equal(await staff.getByRole('combobox', { name: 'Trạng thái công việc' }).isDisabled(), true);
  await staff.getByRole('combobox', { name: 'Ca làm' }).selectOption('on-duty');
  await staff.getByRole('combobox', { name: 'Trạng thái công việc' }).selectOption('busy');
  await staff.getByRole('combobox', { name: 'Ca làm' }).selectOption('off-duty');
  assert.equal(await staff.getByRole('combobox', { name: 'Trạng thái công việc' }).inputValue(), 'all');
  assert.equal(await staff.getByRole('combobox', { name: 'Trạng thái công việc' }).isDisabled(), true);
  await page.screenshot({ path: resolve(directory, 'staff-filter-390.png'), animations: 'disabled' });
  await staff.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  await page.getByRole('button', { name: 'Bỏ lọc ca làm', exact: true }).click();
  await page.getByRole('button', { name: 'Công việc', exact: true }).click();
  const panel = page.locator('#operations-page');
  await page.getByText('Yêu cầu & công việc', { exact: true }).waitFor();
  const bounds = await panel.boundingBox();
  assert.ok(bounds && bounds.height > 200, 'Work fills the content pane');
  assert.equal(await page.getByRole('button', { name: 'Lọc nhân viên', exact: true }).count(), 0);
  const originalViewport = page.viewportSize();
  for (const width of [390, 320, 480]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await panel.evaluate((element) => element.scrollWidth <= element.clientWidth), true);
    assert.equal(await page.getByRole('button', { name: /^Trả phòng [\d…]/ }).count(), 0);
    assert.equal(await page.getByRole('button', { name: /^Thu tiền/ }).count(), 0);
    await page.screenshot({ path: resolve(directory, `work-feed-${width}.png`), animations: 'disabled' });
  }
  await page.setViewportSize(originalViewport);
  await open();
  await page.screenshot({ path: resolve(directory, 'task-filter-compact-390.png'), animations: 'disabled' });
  const dialog = page.getByRole('dialog', { name: 'Lọc yêu cầu, công việc' });
  assert.equal(
    await dialog.getByRole('radiogroup', { name: 'Nguồn yêu cầu', exact: true }).getByRole('radio').count(),
    3,
  );
  assert.match(await dialog.getByRole('button', { name: 'Chọn trạng thái', exact: true }).innerText(), /Đang mở/);
  await dialog.getByRole('button', { name: 'Chọn trạng thái', exact: true }).click();
  await dialog.getByRole('checkbox', { name: 'Đang xử lý', exact: true }).click();
  await dialog.getByRole('checkbox', { name: 'Cần điều phối', exact: true }).click();
  assert.equal(await dialog.getByRole('checkbox', { checked: true }).count(), 2);
  await dialog.getByRole('radio', { name: 'Nội bộ', exact: true }).click();
  const requested = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname.endsWith('/tasks') &&
      url.searchParams.get('source') === 'internal' &&
      url.searchParams.get('statuses') === 'broadcasted,force_assigned' &&
      !url.searchParams.has('status')
    );
  });
  await dialog.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  await requested;
  await open();
  assert.match(
    await dialog.getByRole('button', { name: 'Chọn trạng thái', exact: true }).innerText(),
    /Chờ nhận.*Đã phân công/,
  );
  await dialog.getByRole('button', { name: 'Chọn trạng thái', exact: true }).click();
  await page.setViewportSize({ width: 320, height: 568 });
  const apply = dialog.getByRole('button', { name: 'Áp dụng', exact: true });
  const close = dialog.getByRole('button', { name: 'Đóng', exact: true });
  await apply.click({ trial: true });
  await close.click({ trial: true });
  const before = { apply: await apply.boundingBox(), close: await close.boundingBox() };
  await dialog.getByRole('button', { name: 'Mọi ngày', exact: true }).scrollIntoViewIfNeeded();
  const after = { apply: await apply.boundingBox(), close: await close.boundingBox() };
  assert.deepEqual(after, before, 'header and footer stay fixed while body scrolls');
  assert.ok(after.apply.y + after.apply.height <= 568);
  await page.screenshot({ path: resolve(directory, 'task-filter-320-scroll.png'), animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Mọi ngày', exact: true }).click({ position: { x: 90, y: 15 } });
  await page.getByRole('button', { name: 'Xem tháng sau', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await dialog.isVisible(), true, 'Escape only closes calendar, preserving filter draft');
  await dialog.getByRole('button', { name: 'Mọi ngày', exact: true }).click();
  const calendar = page.getByRole('dialog', { name: 'Ngày tạo', exact: true });
  const day = calendar.getByRole('button').filter({ hasText: /^15$/ });
  await day.click();
  await day.click();
  const dated = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname.endsWith('/tasks') &&
      url.searchParams.has('createdFrom') &&
      url.searchParams.has('createdUntil') &&
      url.searchParams.get('source') === 'internal'
    );
  });
  await apply.click();
  await dated;
  await page.getByRole('button', { name: 'Bỏ lọc ngày tạo', exact: true }).click();
  await open();

  await dialog.getByRole('button', { name: 'Đặt lại', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await dialog.getByRole('button', { name: 'Chọn trạng thái', exact: true }).scrollIntoViewIfNeeded();
  assert.match(await dialog.getByRole('button', { name: 'Chọn trạng thái', exact: true }).innerText(), /Đang mở/);
  await dialog.getByText('Nguồn yêu cầu', { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: resolve(directory, 'task-filter-390.png'), animations: 'disabled' });
  await apply.click();
  await open();
  assert.equal(await dialog.getByRole('radio', { name: 'Tất cả', exact: true }).getAttribute('aria-checked'), 'true');
  await dialog.getByRole('radio', { name: 'Nội bộ', exact: true }).click();
  await close.click();
  await open();
  assert.equal(
    await dialog.getByRole('radio', { name: 'Tất cả', exact: true }).getAttribute('aria-checked'),
    'true',
    'X discards draft',
  );
  await close.click();
  await page
    .getByRole('navigation', { name: 'Vận hành' })
    .getByRole('button', { name: 'Lưu trú', exact: true })
    .click();
}
