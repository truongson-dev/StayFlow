import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';
import { startConsoleHost } from './console-host.mjs';
import { startPwaGateway } from './pwa-host';
import { fixturePassword, mutate, required, runtime, signInWithMailOtp, type LiveRuntime } from './live-fixtures';
import { unwrapApiResult } from '../../packages/shared/api/index';
import { createTaskApi } from '../../packages/entities/task/index';
import { createTaskMutationOptions } from '../../packages/features/create-task/index';
import { claimTaskMutationOptions } from '../../packages/features/claim-task/index';
import { startWorkShiftMutationOptions } from '../../packages/features/start-work-shift/index';
import { manageInventoryItemMutationOptions } from '../../packages/features/manage-inventory-item/index';
import { postInventoryDocumentMutationOptions } from '../../packages/features/post-inventory-document/index';
import { reportingPaths, reportSchema, dashboardSchema } from '../../packages/entities/report/index';
import { catalogItemSchema } from '../../packages/entities/inventory/index';

const hotel = 'dev-hotel-a';
const day = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(Date.now());
const previousDay = (value: string) => new Date(Date.parse(value + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);

/** Real built Console, real API and a disposable seeded PostgreSQL. Never points at a shared instance. */
describe.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))('Dashboard alerts: isolated backend journeys', () => {
  let stop: (() => Promise<void>) | undefined;
  let gateway: Awaited<ReturnType<typeof startPwaGateway>>;
  let browser: Browser;
  let origin: string;
  const clients: LiveRuntime[] = [];
  const prefix = `Alert ${Date.now()}`;
  let owner: LiveRuntime;
  let desk: LiveRuntime;
  let claimed: string;
  let peerTask: string;
  const errors: string[] = [];
  const screenshots = resolve('test-results/ci/dashboard-alerts');

  async function login(actor: 'owner' | 'manager' | 'receptionist' | 'housekeeper' | 'accountant') {
    const client = runtime();
    clients.push(client);
    if (actor === 'accountant') {
      await signInWithMailOtp(client.signIn, {
        type: 'STAFF',
        email: 'ha.bui@songhan.diid.vn',
        password: fixturePassword,
      });
    } else await client.login(actor);
    return client;
  }

  async function pageFor(client: LiveRuntime) {
    unwrapApiResult(
      await client.client.requestVoid('/api/authentication/me/onboarding/CONSOLE', {
        method: 'PUT',
        query: { outcome: 'SKIPPED' },
      }),
    );
    const page = await browser.newPage({
      locale: 'vi-VN',
      viewport: { width: 1440, height: 1000 },
      reducedMotion: 'reduce',
    });
    page.on('pageerror', (error) => errors.push(error.name));
    // A real refresh rotates tokens. Seed once per tab, never overwrite the rotated session on reload.
    await page.addInitScript(
      ({ origin, session }) => {
        if (sessionStorage.getItem('alert-session-seeded')) return;
        sessionStorage.setItem('alert-session-seeded', '1');
        const key =
          'stayflow.session.v1.' +
          Array.from(JSON.stringify([origin, 'console']))
            .map((c) => c.charCodeAt(0).toString(16).padStart(4, '0'))
            .join('');
        localStorage.setItem(key, JSON.stringify({ version: 1, id: 'alert-live', savedAt: Date.now(), session }));
      },
      { origin, session: client.sessionStore.getState().session },
    );
    return page;
  }

  beforeAll(async () => {
    await mkdir(screenshots, { recursive: true });
    owner = await login('owner');
    desk = await login('receptionist');
    const cleaner = await login('housekeeper');
    const create = async (category: 'house-keeping' | 'maintenance', content: string) =>
      mutate(desk.queryClient, createTaskMutationOptions(desk.dependencies()), { category, content });
    const first = await create('house-keeping', prefix + ' claimed');
    claimed = first.id;
    await mutate(cleaner.queryClient, claimTaskMutationOptions(cleaner.dependencies()), first.id);
    const peer = runtime();
    clients.push(peer);
    await signInWithMailOtp(peer.signIn, {
      type: 'STAFF',
      email: 'luc.ngo@songhan.diid.vn',
      password: fixturePassword,
    });
    await mutate(
      peer.queryClient,
      startWorkShiftMutationOptions({
        ...peer.dependencies(),
        getSessionScope: peer.dependencies().getScope,
        now: peer.sessionStore.now,
      }),
      { durationHours: 4 },
    );
    peerTask = (await create('house-keeping', prefix + ' held by another cleaner')).id;
    await mutate(peer.queryClient, claimTaskMutationOptions(peer.dependencies()), peerTask);
    await create('house-keeping', prefix + ' open');
    await create('maintenance', prefix + ' maintenance');
    // More than one server page; category/status filtering must happen before pagination.
    for (let i = 0; i < 21; i++) await create('house-keeping', `${prefix} page ${i}`);
    const host = await startConsoleHost();
    stop = host.stop;
    gateway = await startPwaGateway(Number(new URL(host.origin).port), required('FE_HEADLESS_LIVE_URL'), {
      guest: false,
    });
    const address = gateway.address();
    if (!address || typeof address === 'string') throw new Error('Missing private Console gateway');
    origin = `http://127.0.0.1:${address.port}`;
    browser = await chromium.launch(browserOptions());
  }, 180000);

  afterAll(async () => {
    await browser?.close();
    if (stop) await stop();
    if (gateway) {
      gateway.closeAllConnections();
      await new Promise<void>((done) => gateway.close(() => done()));
    }
    for (const client of clients) await client.dispose();
  }, 30000);

  it.each(['owner', 'manager', 'receptionist', 'accountant', 'housekeeper'] as const)(
    '%s sees exactly the existing task read scope, without mutation controls or cross-hotel access',
    async (actor) => {
      const api = await login(actor);
      const expected = await createTaskApi(api.client).list(hotel, {
        category: 'house-keeping',
        status: 'open',
        size: 20,
      });
      const page = await pageFor(await login(actor));
      const taskReads: string[] = [];
      page.on('request', (request) => {
        if (new URL(request.url()).pathname.includes('/api/task/')) taskReads.push(request.method());
      });
      try {
        await page.goto(`${origin}/hotel/tasks?accommodationId=${hotel}&category=house-keeping&status=open`);
        const main = page.getByRole('main');
        if (actor === 'housekeeper') {
          expect(expected.ok).toBe(true);
          await expect.poll(() => new URL(page.url()).pathname).not.toBe('/hotel/tasks');
          expect(taskReads).toEqual([]);
          const denied = await createTaskApi(api.client).detail(hotel, peerTask);
          expect(denied.ok).toBe(false);
          if (!denied.ok) expect(denied.error.kind === 'http' && denied.error.status).toBe(403);
          const otherHotel = await createTaskApi(api.client).list('dev-hotel-b', { status: 'open' });
          expect(otherHotel.ok).toBe(false);
          if (!otherHotel.ok) expect(otherHotel.error.kind === 'http' && otherHotel.error.status).toBe(403);
          return;
        }
        if (!expected.ok) {
          expect(expected.error.kind === 'http' && expected.error.status).toBe(403);
          await expect
            .poll(
              async () =>
                new URL(page.url()).pathname !== '/hotel/tasks' ||
                (await main.getByText('Bạn không có quyền xem công việc.', { exact: true }).count()) > 0,
            )
            .toBe(true);
          expect(taskReads).toEqual([]);
          return;
        }
        await main.getByRole('table', { name: 'Công việc', exact: true }).waitFor();
        await expect
          .poll(() => main.getByRole('table').getByRole('button').allTextContents())
          .toEqual(expected.data.items.map((task) => task.content));
        expect(await main.getByRole('button', { name: /^(Nhận việc|Giao việc|Hoàn tất|Chỉnh sửa)$/ }).count()).toBe(0);
        if (expected.data.hasNext) {
          const next = unwrapApiResult(
            await createTaskApi(api.client).list(hotel, {
              category: 'house-keeping',
              status: 'open',
              size: 20,
              page: 1,
            }),
          );
          await main.getByRole('button', { name: 'Trang sau', exact: true }).click();
          await main.getByText('Trang 2', { exact: true }).waitFor();
          await page.reload();
          await main.getByText('Trang 2', { exact: true }).waitFor();
          await page.goBack();
          await main.getByText('Trang 1', { exact: true }).waitFor();
          await page.goForward();
          await main.getByText('Trang 2', { exact: true }).waitFor();
          await expect
            .poll(() => main.getByRole('table').getByRole('button').allTextContents(), { timeout: 10000 })
            .toEqual(next.items.map((task) => task.content));
        }
        const otherHotel = await createTaskApi(api.client).list('dev-hotel-b', { status: 'open' });
        expect(otherHotel.ok).toBe(false);
        if (!otherHotel.ok) expect(otherHotel.error.kind === 'http' && otherHotel.error.status).toBe(403);
      } finally {
        await page.close();
      }
    },
    120000,
  );

  it('opens both task cards and authorized detail; normal task menu keeps its unfiltered list', async () => {
    const page = await pageFor(await login('manager'));
    try {
      for (const [label, category] of [
        ['Buồng phòng', 'house-keeping'],
        ['Bảo trì chưa xong', 'maintenance'],
      ] as const) {
        await page.goto(origin + '/hotel/dashboard');
        await page
          .getByRole('main')
          .getByRole('button', { name: new RegExp('^' + label + ' ') })
          .click();
        await expect.poll(() => new URL(page.url()).pathname, { timeout: 10000 }).toBe('/hotel/tasks');
        const api = createTaskApi(owner.client);
        const first = unwrapApiResult(await api.list(hotel, { category, status: 'open', size: 20 })).items[0]!;
        const detail = unwrapApiResult(await api.detail(hotel, first.id));
        expect(detail.category).toBe(category);
        await page.getByRole('button', { name: detail.content, exact: true }).waitFor();
        await page.screenshot({ path: resolve(screenshots, `${category}-list.png`) });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByRole('button', { name: 'Mở menu', exact: true }).waitFor();
        const main = page.getByRole('main');
        const mobileList = main.getByRole('list', { name: 'Công việc', exact: true });
        await mobileList.waitFor();
        await mobileList.getByText(detail.content, { exact: true }).waitFor();
        expect(await main.getByRole('table', { name: 'Công việc', exact: true }).isVisible()).toBe(false);
        const viewport = await mobileList.boundingBox();
        expect(viewport).not.toBeNull();
        expect(viewport!.x).toBeGreaterThanOrEqual(0);
        expect(viewport!.x + viewport!.width).toBeLessThanOrEqual(390);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: resolve(screenshots, `${category}-list-mobile.png`) });
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.getByRole('button', { name: detail.content, exact: true }).click();
        const overlay = page.getByRole('dialog', { name: 'Chi tiết công việc', exact: true });
        await overlay.getByText(detail.content, { exact: true }).waitFor();
        await page.screenshot({ path: resolve(screenshots, `${category}-detail.png`) });
        await page.reload();
        await overlay.getByText(detail.content, { exact: true }).waitFor();
        await page.setViewportSize({ width: 390, height: 844 });
        await overlay.getByRole('button', { name: 'Đóng', exact: true }).waitFor();
        await page.screenshot({ path: resolve(screenshots, `${category}-detail-mobile.png`) });
        await overlay.getByRole('button', { name: 'Đóng', exact: true }).click();
        await expect.poll(() => overlay.count()).toBe(0);
        await page.setViewportSize({ width: 1440, height: 1000 });
      }
      await page.goto(`${origin}/hotel/tasks?accommodationId=${hotel}`);
      await page.getByRole('main').getByRole('table', { name: 'Công việc', exact: true }).waitFor();
      expect(await page.getByRole('button', { name: 'Bỏ bộ lọc từ Tổng quan' }).count()).toBe(0);
      const cleaner = await login('housekeeper');
      const own = unwrapApiResult(await createTaskApi(cleaner.client).detail(hotel, claimed));
      expect(own.ownerStaffId).toBe('dev-housekeeper-a');
    } finally {
      await page.close();
    }
  }, 120000);

  it('uses historical end-day stock on server and in the built report; never substitutes current stock', async () => {
    const today = day(),
      yesterday = previousDay(today);
    const item = async (name: string, type: 'GOODS' | 'SERVICE' = 'GOODS') =>
      mutate(owner.queryClient, manageInventoryItemMutationOptions(owner.dependencies()), {
        kind: 'create',
        input: { name: `${prefix} ${name}`, type, group: 'OTHER', unit: 'chai', price: 1000, lowThreshold: 10 },
      });
    const low = await item('under threshold');
    const at = await item('at threshold');
    const high = await item('above threshold');
    const inactive = await item('inactive');
    await item('service', 'SERVICE');
    await mutate(owner.queryClient, manageInventoryItemMutationOptions(owner.dependencies()), {
      kind: 'update',
      id: inactive.id,
      input: { isActive: false },
    });
    // The seed's catalog predates yesterday, with zero stock and no movements. Do not backdate new API records:
    // the historical adapter correctly excludes items created after the day's cutoff.
    const seeded = unwrapApiResult(
      await owner.client.request(`/api/inventory/accommodations/${hotel}/items/dev-item-a-water`, catalogItemSchema),
    );
    const stocktake = async (date: string, quantities: [string, number][]) => {
      const options = postInventoryDocumentMutationOptions(owner.dependencies());
      const draft = await mutate(owner.queryClient, options, {
        kind: 'create',
        input: { type: 'STOCKTAKE', documentDate: date, lines: quantities.map(([itemId, qty]) => ({ itemId, qty })) },
      });
      await mutate(owner.queryClient, options, { kind: 'post', id: draft.id });
    };
    await stocktake(today, [
      [low.id, 9],
      [at.id, 10],
      [high.id, 11],
      [seeded.id, 20],
    ]);
    const getReport = async (date: string, lowStock?: boolean) =>
      unwrapApiResult(
        await owner.client.request(reportingPaths.report(hotel, 'inventory'), reportSchema, {
          query: { from: date, to: date, lowStock },
        }),
      );
    const history = await getReport(yesterday, true),
      current = await getReport(today, true);
    expect(
      current.rows.filter((row) => String(row.item).startsWith(prefix)).map((row) => [row.item, row.stock]),
    ).toEqual([
      [at.name, 10],
      [low.name, 9],
    ]);
    expect(history.rows.find((row) => row.item === seeded.name)?.stock).toBe(0);
    expect(history.rows.some((row) => String(row.item).startsWith(prefix))).toBe(false);
    expect(current.rows.some((row) => row.item === seeded.name)).toBe(false);
    const dashboard = unwrapApiResult(
      await owner.client.request(reportingPaths.dashboard(hotel), dashboardSchema, { query: { date: yesterday } }),
    );
    expect(dashboard.exceptions.find((exception) => exception.key === 'STOCK_LOW')?.count).toBe(history.rows.length);
    const normal = await getReport(today);
    expect(normal.rows.some((row) => row.item === high.name)).toBe(true);
    expect(normal.rows.some((row) => row.item === inactive.name)).toBe(true);
    const exported = unwrapApiResult(
      await owner.client.requestBlob(reportingPaths.export(hotel, 'inventory'), {
        query: { from: yesterday, to: yesterday, lowStock: true },
      }),
    );
    expect(exported.type).toContain('spreadsheetml');
    expect(exported.size).toBeGreaterThan(1000);
    const page = await pageFor(await login('owner'));
    try {
      await page.goto(`${origin}/hotel/reports?attention=low-stock&accommodationId=${hotel}&date=${yesterday}`);
      const main = page.getByRole('main');
      const table = main.getByRole('table');
      await expect.poll(() => main.getByRole('checkbox', { name: 'Chỉ hàng sắp hết' }).isChecked()).toBe(true);
      await table.getByText(seeded.name, { exact: true }).waitFor();
      await page.screenshot({ path: resolve(screenshots, 'historical-stock.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('button', { name: 'Mở menu', exact: true }).waitFor();
      await page.screenshot({ path: resolve(screenshots, 'historical-stock-mobile.png') });
      expect(await main.getByText(high.name, { exact: true }).count()).toBe(0);
      expect(await main.getByText(inactive.name, { exact: true }).count()).toBe(0);
      await page.reload();
      await table.getByText(seeded.name, { exact: true }).waitFor();
      await page.goto(`${origin}/hotel/reports?attention=low-stock&accommodationId=${hotel}&date=${today}`);
      await table.getByText(at.name, { exact: true }).waitFor();
      await table.getByText(low.name, { exact: true }).waitFor();
      expect(await main.getByText(seeded.name, { exact: true }).count()).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await page.close();
    }
  }, 120000);
});
