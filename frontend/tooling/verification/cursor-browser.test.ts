import { chromium, type Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { auditCursors } from './cursor-audit';

// Start @di/ui preview, set UI_CURSOR_URL=http://127.0.0.1:<port>/cursor.html.
const url = process.env.UI_CURSOR_URL;
const scope = '[data-testid=cursor-fixture]';

async function withPage(run: (page: Page) => Promise<void>) {
  const browser = await chromium.launch(browserOptions());
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1800 } });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(url!);
    await page.waitForSelector(scope);
    await run(page);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}

const cursorOf = (page: Page, name: string) =>
  page
    .getByText(name, { exact: true })
    .first()
    .evaluate((element) => {
      const control = element.closest('button,[role=button],[aria-disabled],input,label') ?? element;
      return getComputedStyle(control).cursor;
    });

describe.runIf(Boolean(url))('shared control cursors', () => {
  it('every control of the shared UI shows the cursor of what a click does', async () => {
    await withPage(async (page) => {
      expect(await auditCursors(page, scope)).toEqual([]);
    });
  });

  it('names the cursor on the controls people meet most', async () => {
    await withPage(async (page) => {
      expect(await cursorOf(page, 'Primary')).toBe('pointer');
      expect(await cursorOf(page, 'Pressable row')).toBe('pointer');
      expect(await cursorOf(page, 'Disabled primary')).toBe('not-allowed');
      expect(await cursorOf(page, 'Disabled row')).toBe('not-allowed');
      expect(await cursorOf(page, 'Checkbox label')).toBe('pointer');
      expect(await cursorOf(page, 'Disabled checkbox label')).toBe('not-allowed');
      expect(await cursorOf(page, 'Radio A')).toBe('pointer');
      expect(await cursorOf(page, 'Disabled radio A')).toBe('not-allowed');
      expect(await page.locator('#cursor-text').evaluate((el) => getComputedStyle(el).cursor)).toBe('text');
    });
  });

  it('a radio choice is a round mark with its text, not a bordered button box', async () => {
    await withPage(async (page) => {
      const style = await page.getByRole('radio', { name: 'Radio A', exact: true }).evaluate((el) => {
        const { borderTopWidth, backgroundColor, paddingLeft } = getComputedStyle(el);
        return { borderTopWidth, backgroundColor, paddingLeft };
      });
      expect(style).toEqual({ borderTopWidth: '0px', backgroundColor: 'rgba(0, 0, 0, 0)', paddingLeft: '0px' });
    });
  });

  it('the audit reports a control whose cursor disagrees with its press', async () => {
    await withPage(async (page) => {
      await page.evaluate((root) => {
        const stray = document.createElement('button');
        stray.textContent = 'Wrong cursor';
        stray.style.cursor = 'default';
        document.querySelector(root)!.append(stray);
      }, scope);
      const findings = await auditCursors(page, scope);
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({ problem: 'wrong-cursor', expected: 'pointer', actual: 'default' });
    });
  });

  it('a disabled control stays hit-testable but does not react to the pointer', async () => {
    await withPage(async (page) => {
      const disabled = page.getByTestId('disabled-inner');
      const look = () =>
        disabled.evaluate((el) => {
          const style = getComputedStyle(el);
          return [style.backgroundColor, style.opacity, style.color].join('|');
        });
      const before = await look();
      await disabled.hover({ force: true });
      expect(await look()).toBe(before);
      await disabled.click({ force: true });
      // Its own handler stays silent; the click still reaches the row around it, as it did before this control showed a cursor.
      expect(await page.getByTestId('pressed').textContent()).toBe('outer');
      const row = page.getByText('Disabled row', { exact: true });
      const rowLook = () => row.evaluate((el) => getComputedStyle(el.closest('[aria-disabled]')!).backgroundColor);
      const rowBefore = await rowLook();
      await row.hover({ force: true });
      expect(await rowLook()).toBe(rowBefore);
    });
  });
});
