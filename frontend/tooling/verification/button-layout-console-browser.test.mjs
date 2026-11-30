import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { nativeReservationConsoleFixture } from './native-reservation-console-fixture.mjs';
import { cleanupAll } from './cleanup.mjs';

const addRoom = [
  ['vi-VN', 'Thêm phòng'],
  ['en-US', 'Add room'],
  ['ko-KR', '객실 추가'],
];

/** Content box of every visible labelled button against its own edges and padding, measured in the browser. */
function measureButtons() {
  const out = [];
  for (const el of globalThis.document.querySelectorAll('button, [role="button"]')) {
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height || globalThis.getComputedStyle(el).visibility === 'hidden') continue;
    const range = globalThis.document.createRange();
    range.selectNodeContents(el);
    const content = range.getBoundingClientRect();
    if (!content.width) continue;
    const style = globalThis.getComputedStyle(el);
    const paddingLeft = parseFloat(style.paddingLeft);
    const paddingRight = parseFloat(style.paddingRight);
    out.push({
      name: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40),
      paddingLeft,
      paddingRight,
      left: content.left - (box.left + parseFloat(style.borderLeftWidth)),
      right: box.right - parseFloat(style.borderRightWidth) - content.right,
      overflow: el.scrollWidth - el.clientWidth,
    });
  }
  return out;
}

// Real built Console with synthetic HTTP. A Button carrying a CSS-module className once lost its horizontal padding,
// so the label touched the edge; every width and locale must keep the padding and the label inside the button.
it.runIf(process.env.FE_BUTTON_LAYOUT_BROWSER_TEST === '1')(
  'keeps the padding of a Button that carries a className, in every locale and width',
  async () => {
    const host = await startConsoleHost();
    const fixture = nativeReservationConsoleFixture();
    Object.assign(fixture.identity, {
      type: 'OWNER',
      id: 'owner',
      accommodationId: 'hotel',
      email: 'owner@example.test',
      name: 'Owner',
      roleCodes: [],
      permissionCodes: [
        'property.accommodation.read',
        'property.room.read',
        'property.room.create',
        'property.floor.read',
        'property.floor.create',
        'property.room_type.read',
        'property.room_type.create',
        'property.room_status.read',
      ],
    });
    const page_ = (items) => ({ items, page: 0, size: 100, hasNext: false });
    fixture.handle = async ({ path, method, json }) => {
      const reply = async (value) => (await json(value), true);
      if (path === '/api/property/accommodations') return reply(page_([fixture.hotel]));
      if (path.endsWith('/owner'))
        return reply({ name: 'Owner', email: 'owner@example.test', phone: null, active: true });
      if (path.includes('/configuration/')) return reply({ values: [] });
      if (path.startsWith('/api/subscriptions/') && !path.endsWith('/requests')) return reply([]);
      if (method === 'GET') return reply(page_([]));
      return false;
    };
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      for (const [locale, label] of addRoom) {
        for (const width of [1280, 390]) {
          const context = await browser.newContext({ viewport: { width, height: 900 }, locale });
          const page = await context.newPage();
          await fixture.install(page);
          await rememberConsoleSession(page, host.origin, fixture.session);
          await page.goto(`${host.origin}/owner/rooms`);
          const add = page.getByRole('button', { name: label, exact: true });
          await add.waitFor();
          const buttons = await page.evaluate(measureButtons);
          const addBox = buttons.find((button) => button.name === label);
          expect(addBox, `${locale} ${width}: add button measured`).toBeTruthy();
          expect({ locale, width, left: addBox.paddingLeft, right: addBox.paddingRight }).toEqual({
            locale,
            width,
            left: 12,
            right: 12,
          });
          for (const button of buttons) {
            expect(button.overflow, `${locale} ${width}: "${button.name}" overflows its box`).toBeLessThanOrEqual(1);
            expect(button.left, `${locale} ${width}: "${button.name}" left edge`).toBeGreaterThanOrEqual(
              button.paddingLeft - 1,
            );
            expect(button.right, `${locale} ${width}: "${button.name}" right edge`).toBeGreaterThanOrEqual(
              button.paddingRight - 1,
            );
          }
          await context.close();
        }
      }
      expect(fixture.errors).toEqual([]);
      expect(fixture.unexpected).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), host.stop);
    }
  },
  180000,
);
