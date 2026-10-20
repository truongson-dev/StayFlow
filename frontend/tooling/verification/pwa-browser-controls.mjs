import assert from 'node:assert/strict';

/** Verify the actual rendered screen before any action can auto-scroll it into view. */
export async function assertPwaFitsViewport(page, { allowedScrollRegions = [] } = {}) {
  // ResizeObserver and React commit after Playwright's viewport resize resolves.
  await page.waitForFunction(() => {
    const shell = globalThis.document.querySelector('[data-pwa-shell]');
    // The shell fills the layout viewport; an on-screen keyboard shrinks only the visual one and must not resize it.
    return shell && Math.abs(shell.getBoundingClientRect().height - globalThis.innerHeight) < 2;
  });
  await page.evaluate(
    () => new Promise((resolve) => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve))),
  );
  const overflow = await page.evaluate((allowedScrollRegions) => {
    const document = globalThis.document;
    const issues = [];
    const width = globalThis.innerWidth;
    const height = globalThis.innerHeight;
    if (document.documentElement.scrollWidth > width + 1) issues.push('document width');
    if (document.documentElement.scrollHeight > height + 1) issues.push('document height');
    for (const node of document.querySelectorAll('[data-pwa-shell] *, [role="dialog"], [role="dialog"] *')) {
      if (!(node instanceof globalThis.HTMLElement) || !node.getClientRects().length) continue;
      if (node.closest('[role="listbox"], [role="menu"], [data-paged-text-measure]')) continue;
      if (allowedScrollRegions.some((selector) => node.closest(selector))) continue;
      const style = globalThis.getComputedStyle(node);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      if (
        !node.matches('textarea, input') &&
        ['auto', 'scroll'].includes(style.overflowY) &&
        node.scrollHeight > node.clientHeight + 2
      )
        issues.push(`scroll panel: ${node.getAttribute('aria-label') ?? node.className}`);
      if (node.matches('button, input, select, textarea, [role="combobox"], [role="tab"]')) {
        const box = node.getBoundingClientRect();
        if (box.width && box.height && (box.x < -1 || box.y < -1 || box.right > width + 1 || box.bottom > height + 1))
          issues.push(`offscreen control: ${node.getAttribute('aria-label') ?? node.textContent?.trim()}`);
      }
    }
    return issues;
  }, allowedScrollRegions);
  assert.deepEqual(overflow, [], 'screen fits the viewport without scrolling or offscreen controls');
}

/**
 * Shrink only the visual viewport, as an iOS keyboard does (a page scale leaves the layout viewport alone), focus a
 * field and prove the shell kept its full layout height, stayed anchored at the top and the field is on screen.
 * Chromium cannot raise a keyboard, so this verifies the layout contract; the physical keyboard stays device acceptance.
 */
export async function assertFieldStaysVisibleWithShrunkViewport(page, selector, { screenshot } = {}) {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.6 });
    const field = page.locator(selector);
    await field.focus();
    await field.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'nearest' }));
    const state = await page.evaluate((selector) => {
      const shell = globalThis.document.querySelector('[data-pwa-shell]').getBoundingClientRect();
      const box = globalThis.document.querySelector(selector).getBoundingClientRect();
      return {
        layoutHeight: globalThis.innerHeight,
        visualHeight: globalThis.visualViewport.height,
        shellTop: shell.top,
        shellHeight: shell.height,
        fieldTop: box.top,
        fieldBottom: box.bottom,
      };
    }, selector);
    assert.ok(
      state.visualHeight < state.layoutHeight - 100,
      `the visual viewport is smaller than the layout one: ${JSON.stringify(state)}`,
    );
    assert.ok(
      Math.abs(state.shellHeight - state.layoutHeight) < 2 && Math.abs(state.shellTop) < 1,
      `the shell keeps the full layout height at the top of the screen: ${JSON.stringify(state)}`,
    );
    assert.ok(
      state.fieldTop >= 0 && state.fieldBottom <= state.layoutHeight,
      `the focused ${selector} is on screen: ${JSON.stringify(state)}`,
    );
    assert.equal(await field.evaluate((node) => node === globalThis.document.activeElement), true);
  } finally {
    await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
    await session.detach();
  }
  if (screenshot) await page.screenshot({ animations: 'disabled', path: screenshot });
}

const labels = { vi: 'Tiếng Việt', en: 'English', ko: '한국어' };
export const pwaLanguageTrigger = (page) => page.getByRole('button', { name: /^(Ngôn ngữ|Language|언어): / });

/** Exercise the product's language menu rather than bypassing it with browser storage or a native-select API. */
export async function selectPwaLanguage(page, locale) {
  const trigger = pwaLanguageTrigger(page);
  await trigger.click();
  const choice = page.getByRole('menuitemradio', { name: labels[locale], exact: true });
  await choice.click();
  await page.getByRole('button', { name: new RegExp(`^(Ngôn ngữ|Language|언어): ${labels[locale]}$`) }).waitFor();
  assert.equal(await page.getByRole('menu').count(), 0, 'selecting a language closes its popup');
}

/** Agree through the visible control; never seed consent storage in journeys. */
export async function acceptPwaTerms(page, { stay = false } = {}) {
  const checkbox = page.getByRole('checkbox', { name: 'Tôi đồng ý với Điều khoản sử dụng', exact: true });
  if (stay) {
    await Promise.race([checkbox.waitFor(), page.getByRole('tab', { name: 'Dịch vụ', exact: true }).waitFor()]);
    if (!(await checkbox.isVisible())) return;
  } else await checkbox.waitFor();
  if ((await checkbox.getAttribute('aria-checked')) !== 'true') await checkbox.click();
  if (stay) await page.getByRole('button', { name: 'Đồng ý và tiếp tục', exact: true }).click();
}
