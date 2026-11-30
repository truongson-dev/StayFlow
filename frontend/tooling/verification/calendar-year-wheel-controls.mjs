/**
 * The height of one row of the year wheel, read from the page (YEAR_WHEEL_ROW in @di/ui sets it), so a mouse-wheel
 * turn or a drag of n rows moves n years. A row's offsetHeight is its layout box, which its scale does not change.
 */
export function wheelRow(wheel) {
  return wheel.evaluate((node) => node.firstElementChild?.offsetHeight ?? 0);
}

/**
 * Resolves once the year wheel has stopped scrolling. A key or a tap flips the chosen year at once, while the wheel is
 * still gliding (and snapping) to its row: a mouse drag or a screenshot must wait for the last frame.
 */
export async function wheelAtRest(wheel) {
  await wheel.evaluate(
    (node) =>
      new Promise((done) => {
        let last = node.scrollTop;
        let still = 0;
        const frame = () => {
          still = node.scrollTop === last ? still + 1 : 0;
          last = node.scrollTop;
          if (still >= 8) done();
          else globalThis.requestAnimationFrame(frame);
        };
        frame();
      }),
  );
}

/**
 * Takes an open date picker from its day grid to the days of `year`, the way a person does: the header pill opens the
 * year wheel, the mouse wheel scrolls it to `year`, "Xong" opens the months and a month leads back to the days.
 * The month the picker showed is kept unless `month` (1-12) says otherwise. `onStep('years' | 'months')` runs once
 * each of those steps is up, e.g. to take a screenshot.
 */
export async function chooseCalendarYear(page, year, { month, onStep } = {}) {
  const pill = page.getByRole('button', { name: /^Chọn năm và tháng: / });
  const shown = Number(/Tháng (\d+)/.exec((await pill.getAttribute('aria-label')) ?? '')?.[1]);
  const target = month ?? shown;
  await pill.click();
  const wheel = page.getByRole('listbox', { name: 'Danh sách năm', exact: true });
  const chosen = wheel.getByRole('option', { selected: true });
  const current = Number(await chosen.innerText());
  await wheel.hover();
  await page.mouse.wheel(0, (year - current) * (await wheelRow(wheel)));
  await wheel.getByRole('option', { name: String(year), exact: true, selected: true }).waitFor();
  await wheelAtRest(wheel);
  await onStep?.('years');
  await page.getByRole('button', { name: 'Xong', exact: true }).click();
  await page.getByRole('button', { name: 'Chọn lại năm', exact: true }).waitFor();
  await onStep?.('months');
  await page.getByRole('button', { name: `Tháng ${target} ${year}`, exact: true }).click();
  await page.getByRole('button', { name: `Chọn năm và tháng: Tháng ${target} · ${year}`, exact: true }).waitFor();
}
