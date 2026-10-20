import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

const enabled = process.env.FE_SUBSCRIPTION_GATE_BROWSER_TEST === '1';
const now = new Date().toISOString();
const session = {
  status: 'AUTHENTICATED',
  accessToken: 'fixture-access',
  refreshToken: 'fixture-refresh',
  tokenType: 'Bearer',
  serverTime: now,
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
};
const hotel = {
  id: 'hotel',
  ownerId: 'owner',
  name: 'Khách sạn An Nhiên',
  code: 'ANNHIEN',
  type: 'hotel',
  address: null,
  hotline: null,
  email: null,
  status: 'active',
  deletedAt: null,
  timeZone: 'Asia/Ho_Chi_Minh',
  pmsProfileId: 'StayFlow',
  createdAt: now,
  updatedAt: now,
};
async function fixture(
  page,
  { role = 'OWNER', state = 'SUBSCRIPTION_REQUIRED', hotels = [hotel], failRead = false } = {},
) {
  const type = role === 'OWNER' ? role : 'STAFF';
  const identity = {
    type,
    id: type === 'OWNER' ? 'owner' : 'staff',
    accommodationId: type === 'STAFF' ? 'hotel' : null,
    email: 'person@example.test',
    name: 'An Nhiên',
    accommodationName: null,
    roomCode: null,
    roleCodes: role === 'OWNER' ? [] : [role],
    permissionCodes: [],
    signedInAt: now,
  };
  const reads = [];
  let signedOut = false;
  const unexpected = [];
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = (value, status = 200) => route.fulfill({ json: value, status });
    if (path.endsWith('/refresh')) return json(session);
    if (path === '/api/authentication/sign-out') {
      signedOut = true;
      return route.fulfill({ status: 204 });
    }
    if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
    if (path === '/api/authentication/me') return json(identity);
    if (path === '/api/property/accommodations') return json({ items: hotels, page: 0, size: 100, hasNext: false });
    if (path === '/api/property/accommodations/hotel') return json(hotel);
    if (path.endsWith('/work-shifts/current'))
      return json({ shift: null, serverTime: now, durationOptions: [4, 8, 12] });
    if (/\/api\/authorization\/accommodations\/[^/]+\/me$/.test(path)) {
      reads.push(path);
      if (failRead) return json({ code: 'UNAVAILABLE' }, 503);
      const id = path.split('/')[4];
      return json({
        type,
        id: identity.id,
        accommodationId: id,
        revision: type === 'OWNER' ? null : 1,
        roleCodes: identity.roleCodes,
        permissionCodes: [],
        delegatablePermissionCodes: [],
        requiresWorkShiftCodes: [],
        subscriptionState: id === 'usable' ? 'USABLE' : state,
      });
    }
    if (path === '/api/support/tickets/open-count' || path.endsWith('/unread-count')) return json({ count: 0 });
    if (path.endsWith('/notifications')) return json({ items: [], nextCursor: null });
    if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
    if (path === '/api/subscriptions/plans' || path === '/api/subscriptions/entitlements') return json([]);
    if (path === '/api/subscriptions/assignments') return json([]);
    if (path.endsWith('/payment-qr')) return json({ qr: null });
    if (path === '/api/subscriptions/requests') return json({ items: [], page: 0, size: 50, hasNext: false });
    unexpected.push(`${route.request().method()} ${path}`);
    return json({ code: 'FIXTURE_NOT_FOUND' }, 404);
  });
  return { reads, unexpected, signedOut: () => signedOut };
}

it.runIf(enabled)(
  'blocks on the initial plan read, survives Escape/outside/reload, and allows only the Owner plan recovery',
  async () => {
    const { origin, stop } = await startConsoleHost();
    const browser = await chromium.launch(browserOptions());
    try {
      await mkdir(resolve('test-results'), { recursive: true });
      for (const width of [1440, 390])
        for (const role of ['OWNER', 'manager', 'receptionist'])
          for (const state of ['SUBSCRIPTION_REQUIRED', 'SUBSCRIPTION_EXPIRED']) {
            const page = await browser.newPage({
              locale: 'vi-VN',
              viewport: { width, height: width === 1440 ? 900 : 844 },
              reducedMotion: 'reduce',
            });
            const errors = [];
            page.on('pageerror', (error) => errors.push(error.message));
            const f = await fixture(page, { role, state });
            await rememberConsoleSession(page, origin, session);
            await page.goto(`${origin}/account`);
            const title = state === 'SUBSCRIPTION_REQUIRED' ? 'Cơ sở chưa có gói sử dụng' : 'Gói sử dụng đã hết hạn';
            const dialog = page.getByRole('dialog', { name: title, exact: true });
            await dialog.waitFor();
            await dialog
              .getByText(
                role === 'OWNER'
                  ? 'Các tính năng vận hành đang tạm khóa. Dữ liệu của bạn vẫn được giữ nguyên.'
                  : 'Vui lòng liên hệ quản lý khách sạn để được hỗ trợ.',
                { exact: true },
              )
              .waitFor();
            expect(await dialog.getByRole('button', { name: 'Chọn gói', exact: true }).count()).toBe(
              role === 'OWNER' ? 1 : 0,
            );
            expect(await page.locator('dialog[open]').count()).toBe(1);
            await page.keyboard.press('Escape');
            await page.mouse.click(1, 1);
            expect(await dialog.isVisible()).toBe(true);
            expect(
              await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
            ).toBe(true);
            if (width === 390) {
              const art = await dialog.locator('img').boundingBox();
              const heading = await dialog.getByRole('heading').boundingBox();
              expect(art.y + art.height).toBeLessThanOrEqual(heading.y);
            }
            const animations = await dialog.evaluate((element) => element.getAnimations().length);
            expect(animations).toBe(0);
            expect(decodeURIComponent(await dialog.locator('img').getAttribute('src'))).not.toContain('@keyframes');
            await page.screenshot({ path: resolve(`test-results/subscription-${role}-${state}-${width}.png`) });
            await page.reload();
            await dialog.waitFor();
            expect(f.reads.length).toBeGreaterThanOrEqual(2);
            if (role === 'OWNER') {
              await dialog.getByRole('button', { name: 'Chọn gói', exact: true }).click();
              await dialog.waitFor({ state: 'hidden' });
              await expect.poll(() => new URL(page.url()).pathname).toBe('/owner/subscriptions');
            } else {
              await dialog.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
              await expect.poll(f.signedOut).toBe(true);
              await dialog.waitFor({ state: 'hidden' });
            }
            expect(errors).toEqual([]);
            expect(f.unexpected).toEqual([]);
            await page.close();
          }
    } finally {
      await browser.close();
      await stop();
    }
  },
  180_000,
);

it.runIf(enabled)(
  'shows 404 for unknown paths at both widths, keeps forbidden known paths redirecting and recovers a failed read',
  async () => {
    const { origin, stop } = await startConsoleHost();
    const browser = await chromium.launch(browserOptions());
    try {
      for (const width of [1440, 390]) {
        const page = await browser.newPage({
          locale: 'vi-VN',
          viewport: { width, height: width === 1440 ? 900 : 844 },
          reducedMotion: 'reduce',
        });
        await fixture(page, { state: 'USABLE' });
        await rememberConsoleSession(page, origin, session);
        for (const path of ['/does-not-exist', '/owner/rooms/unknown']) {
          const response = await page.goto(origin + path);
          expect(response.status()).toBe(404);
          await page.getByRole('heading', { name: 'Không tìm thấy trang', exact: true }).waitFor();
          expect(new URL(page.url()).pathname).toBe(path);
          expect(decodeURIComponent(await page.getByRole('main').locator('img').getAttribute('src'))).not.toContain(
            '@keyframes',
          );
          expect(
            await page.getByText('Đường dẫn này không tồn tại hoặc đã được chuyển đi.', { exact: true }).isVisible(),
          ).toBe(true);
        }
        await page.screenshot({ path: resolve(`test-results/not-found-console-${width}.png`) });
        await page.getByRole('button', { name: 'Về trang chính', exact: true }).click();
        await expect.poll(() => new URL(page.url()).pathname).toBe('/owner/subscriptions');
        await page.goto(`${origin}/owner/rooms`);
        await expect.poll(() => new URL(page.url()).pathname).toBe('/owner/subscriptions');
        expect(await page.getByRole('heading', { name: 'Không tìm thấy trang', exact: true }).count()).toBe(0);
        expect(await page.getByRole('dialog', { name: 'Cơ sở chưa có gói sử dụng', exact: true }).count()).toBe(0);
        await page.close();
      }
      const page = await browser.newPage({ locale: 'vi-VN' });
      await fixture(page, { failRead: true });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/account`);
      await page.getByText('Chưa tải được quyền tài khoản.', { exact: true }).waitFor();
      expect(await page.getByRole('dialog').count()).toBe(0);
      await fixture(page, { state: 'SUBSCRIPTION_EXPIRED' });
      await page.getByRole('button', { name: 'Thử lại', exact: true }).last().click();
      await page.getByRole('dialog', { name: 'Gói sử dụng đã hết hạn', exact: true }).waitFor();
    } finally {
      await browser.close();
      await stop();
    }
  },
  120_000,
);

it.runIf(enabled)(
  'reads the newly selected hotel and a direct hotel handoff instead of retaining the previous plan state',
  async () => {
    const { origin, stop } = await startConsoleHost();
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({
        locale: 'vi-VN',
        viewport: { width: 1440, height: 900 },
        reducedMotion: 'reduce',
      });
      const usable = { ...hotel, id: 'usable', name: 'Khách sạn có gói' };
      const f = await fixture(page, { hotels: [usable, hotel] });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/account`);
      await expect.poll(() => f.reads).toContain('/api/authorization/accommodations/usable/me');
      await page.getByRole('button', { name: 'Khách sạn: Khách sạn có gói. Chọn khách sạn khác', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Khách sạn An Nhiên', exact: true }).click();
      await page.getByRole('dialog', { name: 'Cơ sở chưa có gói sử dụng', exact: true }).waitFor();
      expect(f.reads.some((path) => path.includes('/usable/me'))).toBe(true);
      expect(f.reads.some((path) => path.includes('/hotel/me'))).toBe(true);
      // A new app opening with a handoff must use that hotel, even if it is not first in the list.
      await page.goto(`${origin}/owner/downloads?accommodationId=hotel`);
      await page.getByRole('dialog', { name: 'Cơ sở chưa có gói sử dụng', exact: true }).waitFor();
      await page.goto(`${origin}/owner/tickets/hotel/thread`);
      const gate = page.getByRole('dialog', { name: 'Cơ sở chưa có gói sử dụng', exact: true });
      await gate.waitFor();
      await gate.getByRole('button', { name: 'Chọn gói', exact: true }).click();
      await expect.poll(() => new URL(page.url()).searchParams.get('accommodationId')).toBe('hotel');
      await gate.waitFor({ state: 'hidden' });
      expect(f.unexpected).toEqual([]);
    } finally {
      await browser.close();
      await stop();
    }
  },
  90_000,
);
