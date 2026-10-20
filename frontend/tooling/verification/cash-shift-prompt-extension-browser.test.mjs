import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { cleanupAll } from './cleanup.mjs';
import { nativeReservationConsoleFixture } from './native-reservation-console-fixture.mjs';
import { listenExtensionFixture } from './socket-relay.mjs';

const hotelPath = '/api/finance/accommodations/hotel/cash-shifts';
const minute = 60_000;

/** A cash shift as the finance API returns it; [by] is the actor id that opened it. */
function cashShift(overrides = {}) {
  const openedAt = new Date(Date.now() - 3 * 3600_000).toISOString();
  return {
    id: 'cash-1',
    businessDate: new Date().toISOString().slice(0, 10),
    sequence: 1,
    modeAtOpen: 'HANDOVER',
    status: 'OPEN',
    openingCash: 1_000_000,
    cashIn: 700_000,
    cashOut: 200_000,
    entryCount: 3,
    expectedCash: 1_500_000,
    countedCash: null,
    variance: null,
    countedDenominations: null,
    closeMethod: null,
    openNote: null,
    handoverNote: null,
    openedBy: { type: 'STAFF', id: 'desk' },
    closedBy: null,
    openedAt,
    closedAt: null,
    overdue: false,
    ...overrides,
  };
}

/**
 * Real Extension build against synthetic HTTP: it proves the prompts follow the cash state on load, who sees which,
 * and that "Để sau" holds until the next open. Accounting itself is proved by the backend tests.
 */
it.runIf(process.env.FE_CASH_SHIFT_PROMPT_EXTENSION_BROWSER_TEST === '1')(
  'Extension asks the person on duty to open and close the cash shift from the cash state',
  async () => {
    const fixture = nativeReservationConsoleFixture();
    fixture.identity.id = 'desk';
    fixture.identity.roleCodes = ['receptionist'];
    fixture.identity.permissionCodes.push(
      'finance.cash_shift.read',
      'finance.cash_shift.open',
      'finance.cash_shift.close',
    );
    const origin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;
    const businessDate = new Date().toISOString().slice(0, 10);
    // What the cash API answers; each scenario sets it, then opens the Extension again.
    const cash = {
      mode: 'HANDOVER',
      shift: null,
      history: [],
      closers: [],
      nativePms: true,
      workShiftEndsInMs: 2 * 3600_000,
      opened: [],
      dutyReads: 0,
    };
    let base;
    await fixture.install({
      on() {},
      async route(_pattern, handler) {
        base = handler;
      },
    });
    const answer = async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      const json = (value, status = 200) => route.fulfill({ json: value, status });
      if (path === '/api/staff/accommodations/hotel/work-shifts/current') {
        cash.dutyReads++;
        return json({
          shift: {
            id: 'work',
            staffId: 'desk',
            accommodationId: 'hotel',
            startedAt: new Date(Date.now() - 4 * 3600_000).toISOString(),
            expectedEndAt: new Date(Date.now() + cash.workShiftEndsInMs).toISOString(),
            endedAt: null,
          },
          serverTime: new Date().toISOString(),
          durationOptions: [4, 8, 12],
        });
      }
      if (path === '/api/booking/accommodations/hotel/reservations/context')
        return json({ nativePms: cash.nativePms, timeZone: fixture.hotel.timeZone });
      if (path === `${hotelPath}/current`) return json({ mode: cash.mode, businessDate, shift: cash.shift });
      if (path === `${hotelPath}/closers-on-duty`) return json(cash.closers);
      if (path === hotelPath && request.method() === 'GET')
        return json({ items: cash.history, page: 0, size: 100, hasNext: false });
      if (path === hotelPath && request.method() === 'POST') {
        const body = request.postDataJSON();
        cash.opened.push(body);
        cash.shift = cashShift({
          openingCash: body.openingCash,
          expectedCash: body.openingCash,
          cashIn: 0,
          cashOut: 0,
        });
        return json(cash.shift, 201);
      }
      return base(route);
    };
    const server = createServer(async (request, response) => {
      response.setHeader('access-control-allow-origin', '*');
      response.setHeader('access-control-allow-headers', '*');
      response.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
      if (request.method === 'OPTIONS') {
        response.writeHead(204).end();
        return;
      }
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = Buffer.concat(chunks).toString();
      await answer({
        request: () => ({
          url: () => `${origin}${request.url}`,
          method: () => request.method,
          postData: () => body,
          postDataJSON: () => JSON.parse(body),
        }),
        fulfill: async ({ json, status = 200 }) => {
          response.writeHead(status, { 'content-type': 'application/json' });
          response.end(json === undefined ? '' : JSON.stringify(json));
        },
      });
    });
    await listenExtensionFixture(server, origin);
    const extension = resolve(process.env.FE_CHECKIN_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
    const shots = resolve(process.env.SHOTS ?? `${tmpdir()}/stayflow-cash-prompt-shots`);
    await mkdir(shots, { recursive: true });
    let context;
    try {
      context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        ...browserOptions(),
        viewport: { width: 390, height: 844 },
        args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
      });
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      const page = await context.newPage();
      page.on('pageerror', (error) => fixture.errors.push(error.message));
      await page.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
      const key =
        'stayflow.session.v1.' +
        Array.from(JSON.stringify([origin, 'global']))
          .map((char) => char.charCodeAt(0).toString(16).padStart(4, '0'))
          .join('');
      await page.evaluate(
        async ({ key, session }) =>
          globalThis.chrome.storage.local.set({
            [key]: JSON.stringify({ version: 1, id: 'fixture-session', savedAt: Date.now(), session }),
          }),
        { key, session: fixture.session },
      );
      await page.clock.install();
      const dialog = () => page.getByRole('dialog');
      /** Opens the Extension again, as a person does each time, with the cash state set by the scenario. */
      const reopen = async () => {
        const before = cash.dutyReads;
        await page.reload();
        await expect.poll(() => cash.dutyReads).toBeGreaterThan(before);
      };
      /** The dialog fades in; the picture is taken once it has settled. */
      const shoot = async (name) => {
        await page.waitForTimeout(700);
        await page.screenshot({ path: resolve(shots, name) });
      };
      const expectNoPrompt = async () => {
        // Past the first reads of the cash state: the room list is up and the cash queries have answered.
        await page.waitForTimeout(1500);
        expect(await dialog().count()).toBe(0);
      };

      // DAILY, no shift yet today: the first person on duty is asked to open it, with the existing form.
      cash.mode = 'DAILY';
      await reopen();
      await dialog().getByText('Mở ca thu ngân', { exact: true }).waitFor();
      await dialog().getByText('Đếm tiền trong két rồi nhập số tiền đầu ca.', { exact: true }).waitFor();
      await shoot('extension-open-390.png');
      await dialog().getByRole('button', { name: 'Mở ca', exact: true }).click();
      expect(cash.opened).toEqual([]);
      await dialog().getByLabel('Tiền đầu ca').first().fill('1000000');
      await dialog().getByRole('button', { name: 'Mở ca', exact: true }).click();
      await expect.poll(() => cash.opened.length).toBe(1);
      expect(cash.opened[0].openingCash).toBe(1_000_000);
      await expect.poll(() => dialog().count()).toBe(0);

      // "Để sau" holds until the next open, and the next open asks again.
      cash.shift = null;
      await reopen();
      await dialog().getByText('Mở ca thu ngân', { exact: true }).waitFor();
      await dialog().getByRole('button', { name: 'Để sau', exact: true }).last().click();
      await expect.poll(() => dialog().count()).toBe(0);
      await reopen();
      await dialog().getByText('Mở ca thu ngân', { exact: true }).waitFor();

      // DAILY whose one shift of the day is already closed: nothing to ask.
      cash.history = [cashShift({ status: 'CLOSED', closedAt: new Date().toISOString(), countedCash: 1_500_000 })];
      await reopen();
      await expectNoPrompt();
      cash.history = [];

      // HANDOVER, no shift: every person on duty without one is asked.
      cash.mode = 'HANDOVER';
      await reopen();
      await dialog().getByText('Mở ca thu ngân', { exact: true }).waitFor();

      // HANDOVER, a colleague still holds the shift: close it first.
      cash.shift = cashShift({ openedBy: { type: 'STAFF', id: 'colleague' } });
      await reopen();
      await dialog().getByText('Cần đóng ca trước', { exact: true }).waitFor();
      await dialog().getByText('Một đồng nghiệp vẫn đang giữ ca thu ngân', { exact: false }).waitFor();
      await dialog().getByText('Phải có trong két: 1.500.000', { exact: false }).waitFor();
      await shoot('extension-close-first-390.png');
      await dialog().getByRole('button', { name: 'Đóng ca', exact: true }).click();
      await page.getByText('Ca thu ngân', { exact: true }).first().waitFor();
      expect(await dialog().count()).toBe(0);

      // An overdue shift of an earlier day (any mode) leads to the same close-first route.
      cash.mode = 'DAILY';
      cash.shift = cashShift({ overdue: true, businessDate: '2020-01-01', openedBy: { type: 'OWNER', id: 'owner' } });
      await reopen();
      await dialog().getByText('Cần đóng ca trước', { exact: true }).waitFor();
      await dialog().getByText('Chủ khách sạn', { exact: false }).waitFor();

      // HANDOVER, the person's own shift and their work shift ends within 15 minutes: close before leaving.
      cash.mode = 'HANDOVER';
      cash.shift = cashShift();
      cash.workShiftEndsInMs = 10 * minute;
      await reopen();
      await dialog().getByText('Sắp hết giờ làm', { exact: true }).waitFor();
      await dialog().getByText('Phải có trong két: 1.500.000', { exact: false }).waitFor();
      expect(await dialog().getByRole('button', { name: 'Còn người vào sau', exact: true }).count()).toBe(0);
      await shoot('extension-closing-390.png');
      await dialog().getByRole('button', { name: 'Đóng ca', exact: true }).click();
      await page.getByText('Ca thu ngân', { exact: true }).first().waitFor();

      // The work shift has more than 15 minutes left: no reminder yet.
      cash.workShiftEndsInMs = 2 * 3600_000;
      await reopen();
      await expectNoPrompt();
      cash.workShiftEndsInMs = 10 * minute;

      // DAILY: only the last person who can close is asked, and may say someone comes in after.
      cash.mode = 'DAILY';
      cash.closers = [{ staffId: 'desk', expectedEndAt: new Date(Date.now() + 10 * minute).toISOString() }];
      await reopen();
      await dialog().getByText('Sắp hết giờ làm', { exact: true }).waitFor();
      await dialog().getByRole('button', { name: 'Còn người vào sau', exact: true }).click();
      await expect.poll(() => dialog().count()).toBe(0);
      // A colleague with the close permission stays on duty after this person: no prompt.
      cash.closers = [
        { staffId: 'desk', expectedEndAt: new Date(Date.now() + 10 * minute).toISOString() },
        { staffId: 'colleague', expectedEndAt: new Date(Date.now() + 3 * 3600_000).toISOString() },
      ];
      await reopen();
      await expectNoPrompt();

      // A wide window keeps the same prompt readable.
      cash.closers = [];
      await page.setViewportSize({ width: 1000, height: 900 });
      await reopen();
      await dialog().getByText('Sắp hết giờ làm', { exact: true }).waitFor();
      await shoot('extension-closing-1000.png');
      await page.setViewportSize({ width: 390, height: 844 });

      // Cash mode off, and a hotel whose PMS keeps its own cash: no popup at all.
      cash.mode = 'OFF';
      await reopen();
      await expectNoPrompt();
      cash.mode = 'HANDOVER';
      cash.shift = null;
      cash.nativePms = false;
      fixture.hotel.pmsProfileId = 'EXTERNAL';
      await reopen();
      await expectNoPrompt();

      // Nothing here wrote anything but the one opening.
      expect(fixture.errors).toEqual([]);
      expect(fixture.unexpected.filter((entry) => !entry.includes('/api/external'))).toEqual([]);
    } finally {
      await cleanupAll(
        () => context?.close(),
        () =>
          new Promise((done) => {
            server.closeAllConnections();
            server.close(done);
          }),
      );
    }
  },
  180_000,
);
