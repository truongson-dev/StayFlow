/* global document */
import { deadlines } from './playwright-port.mjs';

/** KiotViet Hotel test shop: origin, screen URLs and the manager sign-in. Credentials come only from the environment. */
export const KIOTVIET_ORIGIN = 'https://hotel.kiotviet.vn';

export function kiotVietShop() {
  const shop = process.env.KIOTVIET_SHOP;
  const user = process.env.KIOTVIET_USER;
  const password = process.env.KIOTVIET_PASSWORD;
  if (!shop || !user || !password) throw new Error('KIOTVIET_SHOP, KIOTVIET_USER and KIOTVIET_PASSWORD are required');
  return {
    shop,
    user,
    password,
    login: `${KIOTVIET_ORIGIN}/login`,
    management: (path) => `${KIOTVIET_ORIGIN}/mhqlv2/${shop}/p/${path}`,
    reception: `${KIOTVIET_ORIGIN}/${shop}/pos/#/reservation`,
  };
}

/** Signs in through "Quản lý" and waits until the login page is left. Typing only; nothing is saved in the PMS. */
export async function signIn(page, { login, shop, user, password }) {
  await page.goto(login, { waitUntil: 'domcontentloaded', timeout: deadlines.navigation });
  for (const [selector, value] of [
    ['#Retailer', shop],
    ['#UserName', user],
    ['#Password', password],
  ]) {
    await page.locator(selector).click();
    await page.locator(selector).pressSequentially(value, { delay: 30 });
  }
  await page.locator('input[name="quan-ly"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: deadlines.navigation });
}

export async function openPage(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: deadlines.navigation });
}

/** Rendered text, compared in NFC: some KiotViet screens render decomposed (NFD) Vietnamese. */
export const shows = (page, text) =>
  page.waitForFunction(
    (expected) => document.body?.innerText.normalize('NFC').includes(expected),
    text.normalize('NFC'),
    {
      timeout: deadlines.navigation,
    },
  );

/** Person names shown by the test shop: customers grid and "<name> vừa …" activity lines. */
export async function harvestNames(page, { management }) {
  const names = new Set();
  await openPage(page, management('customers'));
  await shows(page, 'Mã khách hàng');
  for (let index = 0; index < 20; index++) {
    await page.waitForTimeout(1500);
    for (const name of await page.locator('tr.k-master-row').evaluateAll((rows) =>
      rows.map((row) => {
        const cells = [...row.querySelectorAll('td')].map((cell) => cell.innerText.trim());
        const code = cells.findIndex((text) => /^KH\d+$/u.test(text));
        return code >= 0 ? cells[code + 1] : '';
      }),
    ))
      if (name) names.add(name);
    // Pager buttons: first, previous, next, last.
    const next = page.locator('.bk-pagination-btn').nth(2);
    if (!(await next.count()) || (await next.isDisabled())) break;
    await next.click();
  }
  await openPage(page, management('dashboard'));
  await shows(page, 'Hoạt động gần đây');
  await page.waitForTimeout(2000);
  for (const line of await page.locator('body *').evaluateAll((elements) =>
    elements.map((element) =>
      [...element.childNodes]
        .filter((node) => node.nodeType === 3)
        .map((node) => node.textContent)
        .join(' ')
        .replace(/\s+/gu, ' ')
        .trim(),
    ),
  )) {
    const match = /^(.{2,40}?) vừa /u.exec(line);
    if (match) names.add(match[1]);
  }
  names.delete('Khách lẻ');
  return [...names];
}
