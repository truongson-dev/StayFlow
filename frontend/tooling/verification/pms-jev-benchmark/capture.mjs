#!/usr/bin/env node
/**
 * LIVE capture of KiotViet Hotel screens for the offline Jev benchmark.
 * Read-only on the PMS: it signs in, navigates, opens detail popups and reads.
 * It never presses a control that saves, pays, deletes or completes anything:
 * the checkout capture opens the "Trả phòng" choice dialog and the edit capture
 * opens the booking tab; both are left by navigating away, nothing is submitted.
 *
 *   KIOTVIET_SHOP=… KIOTVIET_USER=… KIOTVIET_PASSWORD=… \
 *     node tooling/verification/pms-jev-benchmark/capture.mjs --out tooling/verification/pms-jev-benchmark/fixtures/kiotviet
 *
 * Every screen is captured twice: pass a, then pass b in a fresh browser after
 * PMS_JEV_GAP_MS (default 60 s), so screen identity and locators can be compared
 * across time. Output is masked by mask.mjs; the run fails before writing when
 * any original secret or harvested name survives masking or any PII-shaped
 * value is left unregistered.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createMasker, scanPii } from './mask.mjs';
import { KIOTVIET_ORIGIN as ORIGIN, harvestNames, kiotVietShop, openPage as open, shows, signIn } from './kiotviet.mjs';
import { deadlines, launchPmsBrowser, within } from './playwright-port.mjs';

const { values } = parseArgs({ options: { out: { type: 'string' }, only: { type: 'string' } } });
if (!values.out) throw new Error('--out <fixture directory> is required');
const kiotviet = kiotVietShop();
const { shop, user, password, management, reception } = kiotviet;
const gapMs = Number(process.env.PMS_JEV_GAP_MS ?? 60_000);

/** Occupied room whose stay detail, edit and checkout dialogs are captured (seeded test stay). */
const STAY_ROOM = process.env.PMS_JEV_STAY_ROOM ?? 'EXE802';
const roomCard = (page, room) => page.locator(`div.reception-item:has(h1[title="${room}"]) .reception-item-body`);
const visible = (locator) =>
  locator.filter({ visible: true }).first().waitFor({ state: 'visible', timeout: deadlines.navigation });

/** Screens in navigation order. `open` only navigates or opens read-only popups. */
const screens = [
  {
    screen: 'LOGIN',
    open: (page) => open(page, kiotviet.login),
    ready: (page) => visible(page.locator('#Password')),
  },
  {
    screen: 'DASHBOARD',
    open: (page) => open(page, management('dashboard')),
    ready: (page) => shows(page, 'Công suất'),
  },
  {
    screen: 'HOTEL_INFO',
    open: (page) => open(page, management('settings/retailer')),
    ready: (page) => shows(page, 'Tên gian hàng'),
  },
  {
    screen: 'ROOM_TYPES',
    open: (page) => open(page, management('room-classes-rooms')),
    ready: (page) => shows(page, 'Mã hạng phòng'),
  },
  {
    screen: 'ROOMS',
    open: async (page) => {
      await open(page, management('room-classes-rooms'));
      await shows(page, 'Mã hạng phòng');
      await page
        .getByRole('tab', { name: 'Phòng', exact: true })
        .or(page.getByText('Phòng', { exact: true }))
        .last()
        .click();
    },
    ready: (page) => shows(page, 'Tên phòng'),
  },
  {
    screen: 'BOOKINGS',
    open: (page) => open(page, management('orders')),
    ready: (page) => shows(page, 'Mã đặt phòng'),
  },
  {
    screen: 'RECEPTION_MAP',
    open: (page) => open(page, reception),
    ready: (page) => visible(page.locator('div.reception-item')),
  },
  {
    screen: 'STAY_DETAIL',
    open: async (page) => {
      await open(page, reception);
      await visible(roomCard(page, STAY_ROOM));
      await roomCard(page, STAY_ROOM).click();
    },
    ready: (page) => shows(page, `Chi tiết ${STAY_ROOM}`),
  },
  {
    screen: 'CHECKOUT',
    open: async (page) => {
      await open(page, reception);
      await visible(roomCard(page, STAY_ROOM));
      await roomCard(page, STAY_ROOM).click();
      // Opens the checkout choice dialog only; "Trả phòng và thanh toán" is never pressed.
      await page.getByRole('button', { name: 'Trả phòng', exact: true }).first().click();
    },
    ready: (page) => visible(page.getByRole('button', { name: 'Trả phòng và thanh toán' })),
  },
  {
    screen: 'EDIT_BOOKING',
    open: async (page) => {
      await open(page, reception);
      await visible(roomCard(page, STAY_ROOM));
      await roomCard(page, STAY_ROOM).click();
      await page.getByRole('button', { name: 'Sửa đặt phòng', exact: true }).first().click();
    },
    // The POS opens the booking in its own tab ("<room> - <room type>") and keeps it open, so this screen is last in a pass.
    ready: (page) => shows(page, `${STAY_ROOM} - `),
  },
].filter((item) => !values.only || values.only.split(',').includes(item.screen));

async function captureScreen(browser, definition, pass) {
  const { page } = browser;
  await within(deadlines.navigation * 2, `${definition.screen} open`, definition.open(page));
  await within(deadlines.navigation, `${definition.screen} ready`, definition.ready(page));
  const settle = await browser.settle(ORIGIN);
  const observation = await browser.observe(ORIGIN);
  const dom = await browser.dom();
  return { screen: definition.screen, pass, url: page.url(), settle, observation, dom };
}

/**
 * One pass = one fresh browser: the login page signed out, then sign-in and every
 * other screen. A fresh profile per pass also drops POS tabs left open by EDIT_BOOKING.
 */
async function capturePass(pass) {
  const browser = await launchPmsBrowser();
  try {
    const captures = [];
    for (const definition of screens.filter((item) => item.screen === 'LOGIN'))
      captures.push(await captureScreen(browser, definition, pass));
    await signIn(browser.page, kiotviet);
    const names = await harvestNames(browser.page, kiotviet);
    for (const definition of screens.filter((item) => item.screen !== 'LOGIN'))
      captures.push(await captureScreen(browser, definition, pass));
    return { captures, names };
  } finally {
    await browser.close();
  }
}

const out = resolve(values.out);
const first = await capturePass('a');
await new Promise((done) => setTimeout(done, gapMs));
const second = await capturePass('b');
const captures = [...first.captures, ...second.captures];
const names = [...new Set([...first.names, ...second.names])];

const masker = createMasker({
  key: process.env.PMS_JEV_MASK_KEY ?? randomBytes(24).toString('hex'),
  secrets: [shop, user, password],
  names,
});
const masked = captures.map((capture) => masker.mask(capture));
const serialized = JSON.stringify(masked);
if (masker.leaksOriginal(serialized)) throw new Error('Masking left an original value; nothing was written');
const hygiene = scanPii(serialized, masker.pseudonyms()).unregistered;
if (Object.keys(hygiene).length) throw new Error(`Unregistered PII shapes after masking: ${JSON.stringify(hygiene)}`);
for (const capture of masked) {
  await mkdir(join(out, capture.screen), { recursive: true });
  await writeFile(join(out, capture.screen, `${capture.pass}.json`), `${JSON.stringify(capture)}\n`);
}
await writeFile(join(out, 'pii.json'), `${JSON.stringify(masker.pseudonyms(), null, 2)}\n`);
for (const capture of masked)
  console.log(
    `${capture.screen.padEnd(14)} ${capture.pass} settled=${capture.settle.settled} ${capture.settle.settleMs}ms ` +
      `candidates=${capture.observation.frames.reduce((sum, frame) => sum + frame.candidates.length, 0)} ` +
      `frames=${capture.observation.frames.length}`,
  );
console.log(`names masked: ${names.length}; pseudonyms: ${masker.pseudonyms().length}`);
