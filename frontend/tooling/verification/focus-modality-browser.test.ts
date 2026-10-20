import { chromium, type Locator, type Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';

const url = process.env.UI_FOCUS_URL;

async function withPage(run: (page: Page) => Promise<void>) {
  const browser = await chromium.launch(browserOptions());
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(url!);
    await run(page);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}

async function tabTo(page: Page, target: Locator) {
  for (let attempt = 0; attempt < 12; attempt++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error('keyboard never reached the control');
}

/** Width of the painted ring: an outline when the control has one, otherwise the inset box-shadow spread. */
const focusState = (target: Locator) =>
  target.evaluate((el) => {
    const style = getComputedStyle(el);
    const lengths = style.boxShadow.match(/-?[\d.]+px/g) ?? [];
    const inset = parseFloat(lengths[3] ?? '0');
    return {
      focused: el === document.activeElement,
      visible: el.matches(':focus-visible'),
      ring: style.outlineStyle !== 'none' ? parseFloat(style.outlineWidth) : inset,
    };
  });

/**
 * Whether a focused control paints an outline (not an inset shadow) whose inner edge clears its content: the control's
 * box pushed out by the outline offset, corners rounded by its radius plus the offset, must contain every corner of the
 * box around its content.
 */
const ringClearsContent = (target: Locator) =>
  target.evaluate((el) => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    const content = range.getBoundingClientRect();
    const offset = parseFloat(style.outlineOffset);
    const radius = parseFloat(style.borderTopLeftRadius) + offset;
    return {
      outline: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 && offset >= 2,
      inset: style.boxShadow !== 'none',
      corners: [
        [content.left, content.top],
        [content.right, content.top],
        [content.left, content.bottom],
        [content.right, content.bottom],
      ].map(([x = 0, y = 0]) => {
        const cx = Math.min(Math.max(x, rect.left - offset + radius), rect.right + offset - radius);
        const cy = Math.min(Math.max(y, rect.top - offset + radius), rect.bottom + offset - radius);
        return Math.hypot(x - cx, y - cy) <= radius;
      }),
    };
  });

/** A press that did not move focus: the pointer event a browser sends first, then the click it ends in. */
const pointerPress = (target: Locator) =>
  target.evaluate((el) => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
    (el as HTMLElement).click();
  });

interface Overlay {
  name: string;
  trigger: (page: Page) => Locator;
  /** Keys that open it from the focused trigger. */
  open: string;
  /** What a person presses to close it (pointer) and the keys that close it from the keyboard. */
  dismiss: (page: Page) => Locator;
  keys: string[];
}

const overlays: Overlay[] = [
  {
    name: 'ContentDialog',
    trigger: (page) => page.getByRole('button', { name: 'Xem đầy đủ Nước suối', exact: true }),
    open: 'Enter',
    dismiss: (page) => page.getByRole('dialog', { name: 'Thông tin sản phẩm' }).getByRole('button', { name: 'Đóng' }),
    keys: ['Escape'],
  },
  {
    name: 'DesktopOverlay',
    trigger: (page) => page.getByRole('button', { name: 'Mở lớp phủ', exact: true }),
    open: 'Enter',
    dismiss: (page) => page.getByRole('dialog', { name: 'Lớp phủ' }).getByRole('button', { name: 'Đóng' }),
    keys: ['Escape'],
  },
  {
    name: 'MediaViewer',
    trigger: (page) => page.getByRole('button', { name: 'Xem ảnh', exact: true }),
    open: 'Enter',
    dismiss: (page) => page.getByRole('button', { name: 'Đóng ảnh', exact: true }),
    keys: ['Escape'],
  },
  {
    name: 'SelectPopover',
    trigger: (page) => page.getByRole('combobox', { name: 'Chọn mục', exact: true }),
    open: 'Enter',
    dismiss: (page) => page.getByRole('option', { name: 'Mục B', exact: true }),
    keys: ['ArrowDown', 'Enter'],
  },
  {
    name: 'CardActionsMenu',
    trigger: (page) => page.getByRole('button', { name: 'Tùy chọn', exact: true }),
    open: 'Enter',
    dismiss: (page) => page.getByRole('menuitem', { name: 'Xóa', exact: true }),
    keys: ['Escape'],
  },
];

describe.runIf(Boolean(url))('focus rings follow the last input modality', () => {
  describe.each(overlays)('$name', (overlay) => {
    it('gives focus back without a ring after a pointer close', () =>
      withPage(async (page) => {
        const trigger = overlay.trigger(page);
        await tabTo(page, trigger);
        await page.keyboard.press(overlay.open);
        await overlay.dismiss(page).waitFor();
        // The browser still says "keyboard" here (a script-made focus() keeps :focus-visible); only a real pointer press
        // is new information, and it is what the overlay must honour when it closes.
        await pointerPress(overlay.dismiss(page));
        await expect.poll(() => trigger.evaluate((el) => el === document.activeElement)).toBe(true);
        expect((await focusState(trigger)).visible).toBe(false);
        // Some triggers fade their ring out, so wait for the paint rather than catch it mid-transition.
        await expect.poll(async () => (await focusState(trigger)).ring).toBe(0);
        expect(await page.evaluate(() => document.documentElement.dataset.diInput)).toBe('pointer');
      }));

    it('gives focus back with a visible ring after a keyboard close', () =>
      withPage(async (page) => {
        const trigger = overlay.trigger(page);
        await tabTo(page, trigger);
        await page.keyboard.press(overlay.open);
        await overlay.dismiss(page).waitFor();
        for (const key of overlay.keys) await page.keyboard.press(key);
        await expect.poll(() => trigger.evaluate((el) => el === document.activeElement)).toBe(true);
        expect((await focusState(trigger)).visible).toBe(true);
        expect(await page.evaluate(() => document.documentElement.dataset.diInput)).toBe('keyboard');
      }));
  });

  it('retracts a painted ring on pointer input and brings it back on a key press', () =>
    withPage(async (page) => {
      const card = page.getByRole('button', { name: 'Xem đầy đủ Nước suối', exact: true });
      await tabTo(page, card);
      expect((await focusState(card)).ring).toBeGreaterThan(0);
      await card.evaluate((el) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
      expect((await focusState(card)).ring).toBe(0);
      await page.keyboard.press('Shift');
      expect((await focusState(card)).ring).toBe(0);
      await page.keyboard.press('Control+C');
      expect((await focusState(card)).ring).toBe(0);
      await page.keyboard.press('ArrowDown');
      expect((await focusState(card)).ring).toBeGreaterThan(0);
    }));

  it('leaves no ring on the product card after a real tap opens and closes its dialog', async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      const page = await context.newPage();
      await page.goto(url!);
      const card = page.getByRole('button', { name: 'Xem đầy đủ Nước suối', exact: true });
      await card.tap();
      await page.getByRole('dialog', { name: 'Thông tin sản phẩm' }).getByRole('button', { name: 'Đóng' }).tap();
      await expect.poll(() => card.evaluate((el) => el === document.activeElement)).toBe(true);
      const state = await focusState(card);
      expect(state.visible).toBe(false);
      expect(state.ring).toBe(0);
      expect(await page.evaluate(() => document.documentElement.dataset.diInput)).toBe('pointer');
    } finally {
      await browser.close();
    }
  });

  it('keeps the plain card ring off its text without moving the card in the layout', () =>
    withPage(async (page) => {
      const card = page.getByRole('button', { name: 'Xem đầy đủ Nước suối', exact: true });
      await tabTo(page, card);
      expect(await ringClearsContent(card)).toEqual({ outline: true, inset: false, corners: [true, true, true, true] });
      // Nothing about the card's box moved: the 48px touch row at full width, text starting at its edge.
      const box = await card.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const parent = el.parentElement!;
        const padding = getComputedStyle(parent);
        return {
          height: rect.height,
          width: rect.width,
          parentWidth: parent.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight),
          copyLeft: el.querySelector('[data-testid="card-copy"]')!.getBoundingClientRect().left - rect.left,
        };
      });
      expect(box.height).toBe(48);
      expect(box.width).toBe(box.parentWidth);
      expect(box.copyLeft).toBe(0);
    }));

  it('keeps a link ring off its text too', () =>
    withPage(async (page) => {
      const link = page.getByRole('button', { name: 'Xem chi tiết', exact: true });
      await tabTo(page, link);
      expect(await ringClearsContent(link)).toEqual({ outline: true, inset: false, corners: [true, true, true, true] });
    }));
});
