import { mkdir } from 'node:fs/promises';
import { chromium, type Locator, type Page } from 'playwright';
import { expect } from 'vitest';
import { browserOptions } from './browser-fixture';
import { chooseCalendarYear, wheelAtRest, wheelRow } from './calendar-year-wheel-controls.mjs';

interface Controls {
  pill: Locator;
  wheel: Locator;
  band: Locator;
  backToYears: Locator;
  next: Locator;
  month: (name: number, year: number) => Locator;
  day: (label: RegExp) => Locator;
  focused: (target: Locator) => Promise<boolean>;
  text: () => Promise<string | null>;
  directory: string;
}

// Start @di/ui preview and point UI_FEEDBACK_URL at it; each scenario opens /date-pickers.html?case=<picker>.
export async function verifyDatePickers(url: string) {
  const browser = await chromium.launch(browserOptions());
  const directory = 'test-results/date-pickers';
  await mkdir(directory, { recursive: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // The pickers read today from the device clock; the fixture's bounds assume 29 October 2026.
    await page.clock.setFixedTime(new Date(2026, 9, 29, 12));
    const wheel = page.getByRole('listbox', { name: 'Danh sách năm', exact: true });
    const controls: Controls = {
      pill: page.getByRole('button', { name: /^Chọn năm và tháng: / }),
      wheel,
      band: wheel.getByRole('option', { selected: true }),
      backToYears: page.getByRole('button', { name: 'Chọn lại năm', exact: true }),
      next: page.getByRole('button', { name: 'Xem tháng sau', exact: true }),
      month: (name, year) => page.getByRole('button', { name: `Tháng ${name} ${year}`, exact: true }),
      day: (label) => page.getByRole('button', { name: label }),
      focused: (target) => target.evaluate((node) => node === document.activeElement),
      text: () => page.getByTestId('result').textContent(),
      directory,
    };
    for (const [name, scenario] of [
      ['birth', birthDate],
      ['stay', popoverStay],
      ['booking', guidedStay],
    ] as const) {
      await page.goto(new URL(`?case=${name}`, url).href);
      await scenario(page, controls);
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}

async function birthDate(
  page: Page,
  { pill, wheel, band, backToYears, month, day, focused, text, directory }: Controls,
) {
  const trigger = page.getByRole('button', { name: /^Ngày sinh/ });
  await trigger.click();
  await pill.click();
  expect(await band.innerText()).toBe('1990');

  // One source for the row height: the stylesheet reads the variable the component sets from YEAR_WHEEL_ROW.
  const row = await wheelRow(wheel);
  expect(row).toBeGreaterThan(0);
  expect(await wheel.evaluate((node) => getComputedStyle(node).getPropertyValue('--row'))).toBe(`${row}px`);
  expect(await wheel.evaluate((node) => getComputedStyle(node).borderTopLeftRadius)).toBe('8px');
  await wheelAtRest(wheel);
  expect((await wheel.evaluate((node) => node.scrollTop)) % row).toBe(0);
  await page.screenshot({ path: `${directory}/birth-wheel.png`, animations: 'disabled' });

  // A tap on a year row chooses it: the months open at once, without "Xong".
  await wheel.getByRole('option', { name: '1988', exact: true }).click();
  await backToYears.waitFor();
  expect(await wheel.count()).toBe(0);
  await month(3, 1988).waitFor();
  await page.screenshot({ path: `${directory}/birth-months.png`, animations: 'disabled' });

  // Escape goes back one step at a time: months, the wheel on the same year, the days on the pill, then closes.
  await page.keyboard.press('Escape');
  await wheel.waitFor();
  expect(await band.innerText()).toBe('1988');
  await page.keyboard.press('Escape');
  await pill.waitFor();
  expect(await wheel.count()).toBe(0);
  expect(await focused(pill)).toBe(true);
  expect(await text()).toBe('1990-12-17');
  await page.keyboard.press('Escape');
  await pill.waitFor({ state: 'detached' });
  expect(await focused(trigger)).toBe(true);

  // A drag moves the list and is never a tap; the keys move the band, Enter and Space choose it.
  await trigger.click();
  await pill.click();
  await wheelAtRest(wheel);
  const box = (await wheel.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + row, { steps: 4 });
  await page.mouse.move(x, y + 2 * row, { steps: 4 });
  await page.mouse.up();
  await wheel.getByRole('option', { name: '1988', exact: true, selected: true }).waitFor();
  expect(await wheel.count()).toBe(1);
  await page.keyboard.press('ArrowDown');
  await wheel.getByRole('option', { name: '1989', exact: true, selected: true }).waitFor();
  expect(await wheel.count()).toBe(1);
  await page.keyboard.press('Enter');
  await month(3, 1989).waitFor();
  await page.keyboard.press('Escape');
  await wheel.waitFor();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await month(3, 1990).waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await pill.waitFor({ state: 'detached' });

  // A drag after keyboard scrolling must keep its new row when CSS snapping is restored.
  await trigger.click();
  await pill.click();
  await page.keyboard.press('PageUp');
  await wheel.getByRole('option', { name: '1980', exact: true, selected: true }).waitFor();
  await page.keyboard.press('ArrowDown');
  await wheel.getByRole('option', { name: '1981', exact: true, selected: true }).waitFor();
  await wheelAtRest(wheel);
  const afterKeys = (await wheel.boundingBox())!;
  const [dragX, dragY] = [afterKeys.x + afterKeys.width / 2, afterKeys.y + afterKeys.height / 2];
  await page.mouse.move(dragX, dragY);
  await page.mouse.down();
  await page.mouse.move(dragX, dragY + row, { steps: 4 });
  await page.mouse.move(dragX, dragY + 2 * row, { steps: 4 });
  await page.mouse.up();
  await wheel.getByRole('option', { name: '1979', exact: true, selected: true }).waitFor();
  expect(await wheel.count()).toBe(1);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await pill.waitFor({ state: 'detached' });

  // Scrolling plus "Xong" still works.
  await trigger.click();
  await chooseCalendarYear(page, 1985, { month: 3 });
  await day(/, 17 tháng 3, 1985$/).click();
  expect(await text()).toBe('1985-03-17');

  // A value that changes from outside moves the calendar to it, and a year past today + 10 stays on the wheel.
  await page.getByRole('button', { name: 'Đặt ngày sinh 2051', exact: true }).click();
  expect(await text()).toBe('2051-06-10');
  await trigger.click();
  expect(await pill.getAttribute('aria-label')).toBe('Chọn năm và tháng: Tháng 6 · 2051');
  await pill.click();
  expect(await band.innerText()).toBe('2051');
  expect(await wheel.getByRole('option').first().innerText()).toBe('1906');
  expect(await wheel.getByRole('option').last().innerText()).toBe('2051');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await pill.waitFor({ state: 'detached' });
}

const activeDay = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');

// A stay starts by 20 February 2027 at the latest and ends any time after: the start's calendar stops there.
async function popoverStay(page: Page, { pill, wheel, month, day, next, text, directory }: Controls) {
  await page.getByRole('button', { name: /^Kỳ lưu trú/ }).click();
  await pill.click();
  expect(await wheel.getByRole('option').allInnerTexts()).toEqual(['2026', '2027']);
  await page.screenshot({ path: `${directory}/stay-wheel.png`, animations: 'disabled' });
  await wheel.getByRole('option', { name: '2027', exact: true }).click();
  expect(await month(2, 2027).isDisabled()).toBe(false);
  expect(await month(3, 2027).isDisabled()).toBe(true);
  expect(await month(12, 2027).isDisabled()).toBe(true);
  await page.screenshot({ path: `${directory}/stay-months.png`, animations: 'disabled' });
  await month(2, 2027).click();
  expect(await next.isDisabled()).toBe(true);
  expect(await day(/, 20 tháng 2, 2027$/).isDisabled()).toBe(false);
  expect(await day(/, 21 tháng 2, 2027$/).isDisabled()).toBe(true);
  // The month pick lands on the last day a start may take, and the keys stop there too.
  expect(await activeDay(page)).toMatch(/, 20 tháng 2, 2027$/);
  await page.keyboard.press('PageDown');
  await page.keyboard.press('ArrowRight');
  expect(await activeDay(page)).toMatch(/, 20 tháng 2, 2027$/);

  // Once the start is pending the end may pass maxStart, and wheel, month and day keep that start.
  await day(/, 10 tháng 2, 2027$/).click();
  await pill.click();
  const years = await wheel.getByRole('option').allInnerTexts();
  expect(years.at(-1)).toBe('2036');
  await wheel.getByRole('option', { name: '2027', exact: true }).click();
  await month(3, 2027).click();
  await day(/, 5 tháng 3, 2027$/).click();
  await pill.waitFor({ state: 'detached' });
  expect(await text()).toBe('2027-02-10 → 2027-03-05');
}

async function guidedStay(page: Page, { pill, wheel, month, day, text, directory }: Controls) {
  const prompt = (name: string) => page.getByText(name, { exact: true });
  await prompt('Chọn ngày nhận phòng').waitFor();
  await pill.click();
  expect(await wheel.getByRole('option').allInnerTexts()).toEqual(['2026', '2027']);
  await wheel.getByRole('option', { name: '2027', exact: true }).click();
  expect(await month(3, 2027).isDisabled()).toBe(true);
  await page.screenshot({ path: `${directory}/guided-months.png`, animations: 'disabled' });
  // Escape steps back inside the inline calendar and never leaves it.
  await page.keyboard.press('Escape');
  await wheel.waitFor();
  await page.keyboard.press('Escape');
  await pill.waitFor();
  await page.keyboard.press('Escape');
  await pill.waitFor();
  expect(await wheel.count()).toBe(0);

  await pill.click();
  await wheel.getByRole('option', { name: '2027', exact: true }).click();
  await month(2, 2027).click();
  expect(await day(/, 21 tháng 2, 2027$/).isDisabled()).toBe(true);
  await day(/, 10 tháng 2, 2027$/).click();
  await prompt('Chọn ngày trả phòng').waitFor();
  await pill.click();
  expect((await wheel.getByRole('option').allInnerTexts()).at(-1)).toBe('2036');
  await wheel.getByRole('option', { name: '2027', exact: true }).click();
  await month(3, 2027).click();
  await day(/, 5 tháng 3, 2027$/).click();
  await prompt('Thời gian lưu trú').waitFor();
  expect(await text()).toBe('2027-02-10 → 2027-03-05');
}
