import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';

it.runIf(Boolean(process.env.UI_DRAWER_URL))(
  'closes clean drawers on backdrop and guards dirty, dragging and pending dismissal',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 1024, height: 600 } });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(process.env.UI_DRAWER_URL!);
      const trigger = page.getByRole('button', { name: 'Thêm thành viên', exact: true });
      await trigger.click();
      const drawer = page.getByRole('dialog', { name: 'Tạo thành viên', exact: true });
      const name = drawer.getByRole('textbox', { name: 'Họ và tên', exact: true });
      expect(await name.evaluate((el) => el === document.activeElement)).toBe(true);
      await page.mouse.click(24, 300);
      expect(await drawer.count()).toBe(0);
      expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(true);
      await trigger.click();
      await name.fill('Nguyễn Văn A');
      const confirm = page.getByRole('dialog', { name: 'Bỏ thông tin chưa lưu và đóng?', exact: true });
      await page.mouse.click(24, 300);
      await confirm.waitFor();
      await confirm.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      expect(await name.inputValue()).toBe('Nguyễn Văn A');
      const box = (await name.boundingBox())!;
      await page.mouse.move(box.x + 30, box.y + 20);
      await page.mouse.down();
      await page.mouse.move(24, 300, { steps: 10 });
      await page.mouse.up();
      expect(await name.inputValue()).toBe('Nguyễn Văn A');
      expect(await drawer.count()).toBe(1);
      expect(await confirm.count()).toBe(0);
      await name.press('Escape');
      await confirm.waitFor();
      await confirm.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      expect(await name.inputValue()).toBe('Nguyễn Văn A');
      await drawer.getByRole('button', { name: 'Hủy', exact: true }).click();
      await confirm.waitFor();
      await confirm.press('Escape');
      expect(await name.inputValue()).toBe('Nguyễn Văn A');
      await drawer.getByRole('button', { name: 'Đóng', exact: true }).click();
      await confirm.getByRole('button', { name: 'Bỏ bản nháp', exact: true }).click();
      expect(await drawer.count()).toBe(0);
      expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(true);
      await trigger.click();
      expect(await name.inputValue()).toBe('');
      await name.fill('Reverted');
      await name.fill('');
      await drawer.getByRole('button', { name: 'Hủy', exact: true }).click();
      expect(await confirm.count()).toBe(0);
      expect(await drawer.count()).toBe(0);
      await trigger.click();
      await drawer.getByRole('combobox', { name: 'Vai trò', exact: true }).click();
      await page.getByRole('option', { name: 'Quản lý', exact: true }).click();
      await drawer.getByRole('button', { name: 'Hủy', exact: true }).click();
      await confirm.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      await drawer.getByRole('button', { name: 'Bắt đầu xử lý', exact: true }).click();
      await page.mouse.click(24, 300);
      expect(await drawer.count()).toBe(1);
      expect(await confirm.count()).toBe(0);
      await drawer.press('Escape');
      expect(await confirm.count()).toBe(0);
      expect(await drawer.getByRole('button', { name: 'Đóng', exact: true }).isDisabled()).toBe(true);
      await drawer.getByRole('button', { name: 'Hoàn tất xử lý', exact: true }).click();
      await drawer.getByRole('button', { name: 'Lưu', exact: true }).click();
      expect(await drawer.count()).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  },
  60_000,
);

it.runIf(Boolean(process.env.UI_DRAWER_URL))(
  'lets a compact count be cleared, typed and adjusted using keyboard at phone width',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 320, height: 600 } });
      await page.goto(process.env.UI_DRAWER_URL!);
      await page.getByRole('button', { name: 'Thêm thành viên', exact: true }).click();
      const count = page.getByRole('spinbutton', { name: 'Số lượng', exact: true });
      await count.fill('');
      expect(await count.inputValue()).toBe('');
      await count.fill('12');
      await count.press('ArrowUp');
      expect(await count.inputValue()).toBe('13');
      await count.press('ArrowDown');
      expect(await count.inputValue()).toBe('12');
      await count.fill('99');
      await count.press('Tab');
      expect(await count.inputValue()).toBe('12');
      const control = count.locator('..');
      expect((await control.boundingBox())!.width).toBeLessThanOrEqual(161);
      // A small count must not reserve a large vertical slot inside a stacked form.
      const field = control.locator('..');
      expect((await field.boundingBox())!.height).toBeLessThanOrEqual(110);
      const hint = page.getByText('Từ 1 đến 20', { exact: true });
      const next = page.getByRole('button', { name: 'Bắt đầu xử lý', exact: true });
      const hintBox = (await hint.boundingBox())!;
      const nextBox = (await next.boundingBox())!;
      expect(nextBox.y - hintBox.y - hintBox.height).toBeLessThanOrEqual(24);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      await page.getByRole('button', { name: 'Tăng số lượng', exact: true }).click();
      expect(await count.inputValue()).toBe('13');
    } finally {
      await browser.close();
    }
  },
  60_000,
);
