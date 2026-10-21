import { verifyDatePickers } from './date-picker-browser-scenario';
import { verifyInteractionRows } from './interaction-rows-browser-scenario';
import { mkdir } from 'node:fs/promises';
import { chromium, type Locator } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';

async function dismissToasts(toasts: Locator) {
  while (await toasts.count()) {
    const closing = await toasts.first().elementHandle();
    if (!closing) continue;
    await toasts
      .first()
      .getByRole('button', { name: /^(Đóng|Close)$/ })
      .click();
    // A queued notification can replace the closed one, keeping the same count.
    // Wait for this exact node to leave before resolving the next close button.
    await expect.poll(() => closing.evaluate((element) => element.isConnected)).toBe(false);
    await closing.dispose();
  }
}

it.runIf(Boolean(process.env.UI_FEEDBACK_URL))(
  'moves tab focus without changing panels and makes an authorized summary a keyboard action',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 640 } });
      await page.goto(new URL('experience.html', process.env.UI_FEEDBACK_URL!).href);
      const tabs = page.getByRole('tablist', { name: 'Support status' });
      const all = tabs.getByRole('tab', { name: 'All', exact: true });
      const completed = tabs.getByRole('tab', { name: 'Completed', exact: true });
      await all.waitFor();
      expect(await tabs.locator('[tabindex="0"]').count()).toBe(1);
      await all.focus();
      await all.press('ArrowLeft');
      expect(await completed.evaluate((element) => element === document.activeElement)).toBe(true);
      expect(await all.getAttribute('aria-selected')).toBe('true');
      await completed.press('Enter');
      await expect.poll(() => completed.getAttribute('aria-selected')).toBe('true');
      await completed.press('Home');
      expect(await all.evaluate((element) => element === document.activeElement)).toBe(true);
      expect(await completed.getAttribute('aria-selected')).toBe('true');
      await all.press('Space');
      await expect.poll(() => all.getAttribute('aria-selected')).toBe('true');
      await all.press('End');
      await completed.press('ArrowRight');
      expect(await all.evaluate((element) => element === document.activeElement)).toBe(true);
      await all.press('Tab');
      expect(
        await page
          .getByRole('button', { name: 'After tabs' })
          .evaluate((element) => element === document.activeElement),
      ).toBe(true);
      await page.getByRole('button', { name: 'After tabs' }).press('Shift+Tab');
      expect(await all.evaluate((element) => element === document.activeElement)).toBe(true);
      const arrivals = page.getByRole('button', { name: /Arrivals/ });
      await arrivals.focus();
      await arrivals.press('Enter');
      await page.getByRole('status').filter({ hasText: 'Reservations opened' }).waitFor();
      expect(await page.getByRole('button', { name: /No access/ }).count()).toBe(0);
      const email = page.getByRole('textbox', { name: 'Email', exact: true });
      expect(await email.getAttribute('type')).toBe('email');
      expect(await email.getAttribute('autocomplete')).toBe('email');
      expect(await email.getAttribute('autocapitalize')).toBe('off');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    } finally {
      await browser.close();
    }
  },
  60_000,
);

// Start @di/ui preview, set UI_FEEDBACK_URL=http://127.0.0.1:<port>/feedback.html.
it.runIf(Boolean(process.env.UI_FEEDBACK_URL))(
  'keeps feedback actionable above dialogs without shifting layouts',
  async () => {
    await verifyInteractionRows(new URL('interactions.html', process.env.UI_FEEDBACK_URL!).href);
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(process.env.UI_FEEDBACK_URL!);
      await page.getByRole('button', { name: 'Open drawer' }).click();
      const content = page.getByTestId('form-content');
      const before = await content.boundingBox();
      await page.getByRole('button', { name: 'Fail first', exact: true }).click();
      const toast = page.locator('[data-toast-layer] [data-state="open"]');
      // Toasts slide in from the edge; measure one only where it settles.
      const settled = async () => {
        await expect
          .poll(() => toast.evaluate((element) => getComputedStyle(element).transform))
          .toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
        return (await toast.boundingBox())!;
      };
      await toast.getByText('First error', { exact: true }).waitFor();
      expect(await toast.count()).toBe(1);
      expect(await content.boundingBox()).toEqual(before);
      expect(await toast.evaluate((element) => element.closest('dialog') !== null)).toBe(true);
      await page.getByRole('button', { name: 'Fail second', exact: true }).click();
      await toast.getByText('Second error', { exact: true }).waitFor();
      await toast.getByRole('button', { name: 'Retry', exact: true }).click();
      await toast.getByText('Second error', { exact: true }).waitFor();
      expect(await page.getByTestId('retry-count').textContent()).toBe('1');
      expect(await toast.count()).toBe(1);
      const rect = await settled();
      expect(rect.x).toBeGreaterThanOrEqual(16);
      expect(rect.x + rect.width).toBeLessThanOrEqual(305);
      await page.getByRole('button', { name: 'Queue', exact: true }).click();
      await page.getByText('Queued 3', { exact: true }).waitFor();
      expect(await toast.count()).toBe(3);
      await page.getByRole('button', { name: 'Cancel action', exact: true }).click();
      // Closing the drawer removes its request feedback and leaves imperative notifications intact.
      await page.getByRole('button', { name: 'Open drawer' }).waitFor();
      expect(await toast.filter({ hasText: 'Second error' }).count()).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      // The imperative notifications intentionally survive the drawer. Dismiss
      // them before testing a 240px viewport where they cover the selector.
      await dismissToasts(toast);
      await page.setViewportSize({ width: 320, height: 240 });
      await page.getByRole('combobox', { name: 'Choose' }).click();
      const menu = page.getByRole('listbox');
      // A list of more than 12 options opens with its filter field focused (R7-19).
      const search = page.getByRole('searchbox');
      await search.waitFor();
      expect(await search.evaluate((element) => element === document.activeElement)).toBe(true);
      await page.evaluate(async () => {
        await Promise.all(document.getAnimations().map((animation) => animation.finished));
      });
      for (const box of [await search.boundingBox(), await menu.boundingBox()]) {
        expect(box!.y).toBeGreaterThanOrEqual(8);
        expect(box!.y + box!.height).toBeLessThanOrEqual(232);
      }
      await menu.press('End');
      await menu.press('Enter');
      expect(await page.getByRole('combobox').textContent()).toContain('Option 19');
      // Typing narrows the options; arrows and Enter pick among the matches; no match says so instead of a blank list.
      await page.getByRole('combobox', { name: 'Choose' }).click();
      await search.fill('OPTION 1');
      expect(await page.getByRole('option').count()).toBe(11);
      await search.fill('zz');
      expect(await page.getByRole('option').count()).toBe(0);
      expect((await menu.innerText()).trim().length).toBeGreaterThan(0);
      await search.fill('7');
      expect(await page.getByRole('option').allInnerTexts()).toEqual(['Option 7', 'Option 17']);
      await search.press('ArrowDown');
      await search.press('Enter');
      expect(await page.getByRole('combobox').textContent()).toContain('Option 17');
      // A longer tab label takes the room it needs and keeps the 16 px gutter at phone width (R7-pwa-04).
      await page.setViewportSize({ width: 390, height: 640 });
      const tabs = page.getByRole('group', { name: 'Sections' });
      const label = tabs.getByText('Requests (12)', { exact: true });
      await label.scrollIntoViewIfNeeded();
      const { end, lines } = await label.evaluate((element) => {
        const range = element.ownerDocument.createRange();
        range.selectNodeContents(element);
        return {
          end: range.getBoundingClientRect().right,
          lines: new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size,
        };
      });
      expect(lines).toBe(1);
      expect(end).toBeLessThanOrEqual(390 - 16);
      expect(await label.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
      expect(errors).toEqual([]);
      for (const placement of ['top', 'top-right', 'bottom-right']) {
        await page.setViewportSize({ width: 800, height: 640 });
        await page.goto(`${process.env.UI_FEEDBACK_URL!}?placement=${placement}`);
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await toast.getByText('Saved', { exact: true }).waitFor();
        const box = await settled();
        if (placement === 'top') expect(Math.abs(box.x + box.width / 2 - 400)).toBeLessThan(3);
        else expect(Math.abs(box.x + box.width - 784)).toBeLessThan(3);
        if (placement === 'bottom-right') expect(Math.abs(box.y + box.height - 624)).toBeLessThan(3);
        else expect(box.y).toBeLessThan(22);
        await toast.getByRole('button', { name: /^(Đóng|Close)$/ }).click();
        await expect.poll(() => toast.count()).toBe(0);
      }
    } finally {
      await browser.close();
    }
  },
  60_000,
);

it.runIf(Boolean(process.env.UI_FEEDBACK_URL))(
  'overlays bottom feedback without resizing a narrow dialog',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
      await page.goto(`${process.env.UI_FEEDBACK_URL!}?placement=bottom-right`);
      await page.getByRole('button', { name: 'Open dialog', exact: true }).click();
      const dialog = page.getByRole('dialog');
      const content = page.getByTestId('dialog-content');
      const geometry = async () => ({ dialog: await dialog.boundingBox(), content: await content.boundingBox() });
      const before = await geometry();
      const toasts = page.locator('[data-toast-layer] [data-state="open"]');
      await mkdir('../artifacts/feedback-verification', { recursive: true });
      await page.screenshot({ path: '../artifacts/feedback-verification/dialog-before.png' });
      await page.getByRole('button', { name: 'Long feedback', exact: true }).click();
      await toasts.getByRole('button', { name: 'Retry long', exact: true }).waitFor();
      await expect.poll(geometry).toEqual(before);
      expect(await toasts.evaluate((element) => element.closest('dialog') !== null)).toBe(true);
      const settleToasts = async () => {
        await expect
          .poll(() =>
            toasts.evaluateAll((elements) =>
              elements.every((element) =>
                /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/.test(getComputedStyle(element).transform),
              ),
            ),
          )
          .toBe(true);
      };
      await settleToasts();
      await page.screenshot({ path: '../artifacts/feedback-verification/dialog-long-toast.png' });
      await toasts.getByRole('button', { name: 'Retry long', exact: true }).click();
      await expect.poll(() => page.getByTestId('dialog-retry-count').textContent()).toBe('1');
      await dismissToasts(toasts);
      expect(await geometry()).toEqual(before);
      await page.getByRole('button', { name: 'Queue overlays', exact: true }).click();
      await expect.poll(() => toasts.count()).toBe(3);
      expect(await geometry()).toEqual(before);
      await settleToasts();
      await page.screenshot({ path: '../artifacts/feedback-verification/dialog-multiple-toasts.png' });
      await dismissToasts(toasts);
      expect(await geometry()).toEqual(before);
      await page.screenshot({ path: '../artifacts/feedback-verification/dialog-after.png' });
      await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
      await expect.poll(() => dialog.count()).toBe(0);
    } finally {
      await browser.close();
    }
  },
  30_000,
);

it.runIf(Boolean(process.env.UI_FEEDBACK_URL))(
  'update prompt is opt-in, anchored and never shifts an unfinished form',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      for (const width of [320, 480, 1440]) {
        const page = await browser.newPage({ viewport: { width, height: 800 } });
        await page.goto(new URL('updates.html', process.env.UI_FEEDBACK_URL!).href);
        const trigger = page.getByRole('button', { name: /^(Có bản mới|Update available)$/ });
        await trigger.waitFor();
        expect(await page.getByRole('dialog').count()).toBe(0);
        const form = page.getByTestId('content');
        const before = await form.boundingBox();
        await page.getByRole('textbox', { name: 'Unsaved draft' }).fill('Unfinished work');
        await trigger.click();
        const dialog = page.getByRole('dialog');
        await dialog.waitFor();
        expect(await form.boundingBox()).toEqual(before);
        expect(await page.getByRole('status').textContent()).toBe('Applied: 0');
        await expect.poll(() => dialog.evaluate((node) => getComputedStyle(node).opacity)).toBe('1');
        const box = (await dialog.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        await mkdir('../artifacts/app-update-notices', { recursive: true });
        await page.screenshot({ path: `../artifacts/app-update-notices/prompt-${width}.png` });
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        expect(await page.getByRole('textbox', { name: 'Unsaved draft' }).inputValue()).toBe('Unfinished work');
        await trigger.click();
        await dialog.getByRole('button', { name: /^(Tải lại|Reload)$/ }).click();
        expect(await page.getByRole('status').textContent()).toBe('Applied: 1');
        await page.close();
      }
    } finally {
      await browser.close();
    }
  },
  60_000,
);

it.runIf(Boolean(process.env.UI_FEEDBACK_URL))(
  'update notices show one state at a time, a failed check visibly, and a banner closed per release',
  async () => {
    const browser = await chromium.launch(browserOptions());
    const url = (query: string) => new URL(`update-notices.html?${query}`, process.env.UI_FEEDBACK_URL!).href;
    const checkLabel = /^(Kiểm tra cập nhật|Check for updates)$/;
    const current = /^(Đã là bản mới nhất|You have the latest version)$/;
    const failed = /^(Chưa kiểm tra được, thử lại|Couldn't check\. Try again)$/;
    try {
      await mkdir('../artifacts/app-update-notices', { recursive: true });
      for (const width of [320, 480, 1440]) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        await page.goto(url('status=available'));
        const card = page.getByRole('region', { name: /^(Phiên bản & cập nhật|Version & updates)$/ });
        await card.waitFor();
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await page.screenshot({ path: `../artifacts/app-update-notices/available-${width}.png`, fullPage: true });
        expect(await card.getByText(/0\.1\.13 \((bản dựng|build) 1932\)/).count()).toBe(1);
        expect(await card.getByText(current).count()).toBe(0);
        expect(await card.getByText(failed).count()).toBe(0);
        await page.getByRole('button', { name: 'Cập nhật', exact: true }).click();
        expect(await page.getByTestId('applied').textContent()).toBe('Applied: 1');
        await page.getByRole('button', { name: /^(Ẩn thông báo cập nhật|Hide update notice)$/ }).click();
        await expect.poll(() => page.getByRole('button', { name: 'Cập nhật', exact: true }).count()).toBe(0);
        // The card keeps offering the update after the banner is closed.
        await card.getByRole('button', { name: 'Cập nhật ngay', exact: true }).click();
        expect(await page.getByTestId('applied').textContent()).toBe('Applied: 2');
        await page.close();
      }
      const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
      await page.goto(url('status=current&next=failed'));
      const card = page.getByRole('region', { name: /^(Phiên bản & cập nhật|Version & updates)$/ });
      await card.getByText(current).waitFor();
      await card.getByRole('button', { name: checkLabel }).click();
      await card.getByText(failed).waitFor();
      expect(await card.getByText(current).count()).toBe(0);
      expect(await card.getByRole('button', { name: /^(Thử lại|Try again)$/ }).count()).toBe(1);
      await page.screenshot({ path: '../artifacts/app-update-notices/failed-390.png', fullPage: true });
      // The sign-in footer offers the check and shows its outcome only after the press.
      await page.goto(url('status=idle&next=current'));
      const footer = page.getByTestId('footer');
      await footer.getByRole('button', { name: checkLabel }).click();
      await footer.getByText(current).waitFor();
      expect(await footer.getByRole('button', { name: checkLabel }).count()).toBe(0);
      await page.close();
    } finally {
      await browser.close();
    }
  },
  60_000,
);

// The date pickers' year wheel, Escape steps, maxStart bounds and value following, in a real browser (/date-pickers.html).
it.runIf(Boolean(process.env.UI_FEEDBACK_URL))(
  'steps a date picker from days to the year wheel and months, and ends a range start at maxStart',
  async () => {
    await verifyDatePickers(new URL('date-pickers.html', process.env.UI_FEEDBACK_URL!).href);
  },
  90_000,
);
