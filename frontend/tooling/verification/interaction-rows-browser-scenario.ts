import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { expect } from 'vitest';
import { browserOptions } from './browser-fixture';

// Start @di/ui preview and point UI_INTERACTIONS_URL to /interactions.html.
export async function verifyInteractionRows(url: string) {
  const browser = await chromium.launch(browserOptions());
  const directory = 'test-results/interaction-rows';
  await mkdir(directory, { recursive: true });
  try {
    const page = await browser.newPage();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(url);
      const row = page.getByRole('button', { name: 'Staff row', exact: true });
      await row.waitFor();
      await page.mouse.move(0, 0);
      const before = await row.boundingBox();
      const resting = await row.evaluate((element) => getComputedStyle(element).backgroundColor);
      await row.hover();
      expect(await row.boundingBox()).toEqual(before);
      expect(await row.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(resting);
      expect(await row.evaluate((element) => getComputedStyle(element).paddingLeft)).toBe('12px');
      await page.screenshot({ path: `${directory}/row-hover-${width}.png` });
      const task = page.getByRole('button', { name: 'Open task', exact: true });
      await task.getByText('Hoàn tất', { exact: true }).hover();
      expect(await task.evaluate((element) => element.matches(':hover'))).toBe(true);
      await page.screenshot({ path: `${directory}/task-progress-hover-${width}.png` });
      await task.getByText('Hoàn tất', { exact: true }).click();
      expect(await page.getByRole('status').textContent()).toBe('Task');
      await page.getByRole('button', { name: 'Task actions' }).click();
      await page.getByRole('menuitem', { name: 'Edit task' }).click();
      expect(await page.getByRole('status').textContent()).toBe('Edit');
      await page.getByRole('button', { name: 'History', exact: true }).click();
      expect(await page.getByRole('status').textContent()).toBe('History');
      const notification = page.getByRole('button', { name: 'Open notification', exact: true });
      expect(await notification.count()).toBe(1);
      await notification.hover();
      await page.screenshot({ path: `${directory}/notification-hover-${width}.png` });
      await notification.click({ position: { x: 20, y: 20 } });
      expect(await page.getByRole('status').textContent()).toBe('Notification');
      expect(await page.locator('button button').count()).toBe(0);
      expect(await page.getByRole('button', { name: 'Static task' }).count()).toBe(0);
      await row.focus();
      await page.keyboard.press('Tab');
      expect(await task.evaluate((element) => element === document.activeElement)).toBe(true);
      expect(await task.evaluate((element) => getComputedStyle(element).boxShadow)).not.toBe('none');
      await page.screenshot({ path: `${directory}/keyboard-focus-${width}.png` });
      await page.keyboard.press('Enter');
      expect(await page.getByRole('status').textContent()).toBe('Task');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  } finally {
    await browser.close();
  }
}
