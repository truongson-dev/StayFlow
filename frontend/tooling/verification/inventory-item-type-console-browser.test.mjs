import { cleanupAll } from './cleanup.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

const ZONE = 'Asia/Ho_Chi_Minh';
const itemsPath = '/api/inventory/accommodations/hotel/items';

/*
 * Adding a catalog item asks for its type once, and the type cannot change afterwards. The form therefore explains both
 * types on two radio cards, the unit hint follows the type, and the saved request carries the chosen type.
 */
it.runIf(process.env.FE_INVENTORY_ITEM_TYPE_BROWSER_TEST === '1')(
  'Console add-item form explains goods and services on radio cards and sends the chosen type',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      // Screenshots for review are written only when a directory is given.
      const captureDirectory = process.env.FE_INVENTORY_ITEM_TYPE_CAPTURE_DIR;
      if (captureDirectory) mkdirSync(resolve(captureDirectory), { recursive: true });
      const now = new Date().toISOString(),
        later = new Date(Date.now() + 172800000).toISOString();
      const session = {
        status: 'AUTHENTICATED',
        accessToken: 'fixture-access',
        refreshToken: 'fixture-refresh',
        tokenType: 'Bearer',
        serverTime: now,
        expiresAt: later,
      };
      const identity = {
        type: 'STAFF',
        id: 'staff',
        accommodationId: 'hotel',
        email: 'fixture@example.test',
        name: 'Manager',
        accommodationName: null,
        roomCode: null,
        roleCodes: ['manager'],
        permissionCodes: ['property.accommodation.read', 'inventory.item.read', 'inventory.item.manage'],
      };

      async function open(width) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, locale: 'vi-VN' });
        const errors = [],
          unanswered = [],
          created = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.route('**/api/**', async (route) => {
          const request = route.request();
          const path = new URL(request.url()).pathname;
          const json = (data, status = 200) => route.fulfill({ status, json: data });
          if (path.endsWith('/refresh')) return json({ status: 'AUTHENTICATED', ...session });
          if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
          if (path === '/api/authentication/me') return json(identity);
          if (path === '/api/staff/accommodations/hotel/work-shifts/current')
            return json(staffDutyFixture(identity, now, later));
          if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
          if (path.endsWith('/unread-count')) return json({ count: 0 });
          if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
          if (path === '/api/notification/accommodations/hotel/notifications')
            return json({ items: [], page: 0, size: 100, hasNext: false });
          if (path === '/api/property/accommodations/hotel')
            return json({
              id: 'hotel',
              ownerId: 'owner',
              name: 'Fixture Hotel',
              code: 'HOTEL',
              type: 'hotel',
              address: '12 Trần Phú, Đà Nẵng',
              hotline: '0236 3888 999',
              email: 'hotel@example.test',
              status: 'active',
              deletedAt: null,
              timeZone: ZONE,
              pmsProfileId: 'StayFlow',
              createdAt: now,
              updatedAt: now,
            });
          if (path === itemsPath && request.method() === 'POST') {
            const body = request.postDataJSON();
            created.push(body);
            return json({
              id: 'item',
              code: 'MH-001',
              name: body.name,
              type: body.type,
              group: body.group,
              unit: body.unit ?? 'lần',
              price: body.price,
              hasVat: body.hasVat,
              stock: 0,
              lowThreshold: body.lowThreshold ?? 0,
              low: false,
              isActive: true,
              createdAt: now,
              updatedAt: now,
            });
          }
          if (path === itemsPath) return json({ items: [], page: 0, size: 100, hasNext: false });
          unanswered.push(path);
          return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
        });
        await rememberConsoleSession(page, origin, session);
        await page.goto(`${origin}/hotel/inventory`);
        await page.getByRole('main').getByRole('button', { name: 'Thêm mặt hàng', exact: true }).click();
        return { page, errors, unanswered, created, form: page.getByRole('dialog') };
      }

      const box = async (locator) => (await locator.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
      const shoot = async (page, name) => {
        if (!captureDirectory) return;
        await page.waitForTimeout(500);
        await page.screenshot({ path: resolve(captureDirectory, name) });
      };

      for (const width of [1440, 390]) {
        const { page, errors, unanswered, created, form } = await open(width);
        const group = form.getByRole('radiogroup', { name: 'Loại', exact: true });
        const goods = group.getByRole('radio', { name: 'Hàng hóa', exact: true });
        const service = group.getByRole('radio', { name: 'Dịch vụ', exact: true });
        await goods.waitFor();

        // Both types are explained on their own card, and the choice is final once saved.
        expect(await group.getByRole('radio').count()).toBe(2);
        await expect(goods.getAttribute('aria-checked')).resolves.toBe('true');
        await expect(service.getAttribute('aria-checked')).resolves.toBe('false');
        expect(await goods.innerText()).toContain('Có tồn kho, bán là trừ kho.');
        expect(await goods.innerText()).toContain('VD: nước suối, phô mai');
        expect(await service.innerText()).toContain('Không tính tồn kho.');
        expect(await service.innerText()).toContain('VD: giặt ủi, đưa đón');
        await form.getByText('Lưu xong không đổi được loại.', { exact: true }).waitFor();

        // Side by side while the drawer fits two cards, one column when it does not (the drawer settles first).
        await expect
          .poll(async () => {
            const [first, second] = [await box(goods), await box(service)];
            return width >= 1024
              ? Math.abs(first.y - second.y) < 2 && second.x >= first.x + first.width - 1
              : Math.abs(first.x - second.x) < 2 && second.y >= first.y + first.height - 1;
          })
          .toBe(true);

        // Goods ask for a unit such as chai and a low-stock threshold; a service keeps the default unit and no threshold.
        const unit = form.getByRole('textbox', { name: /^Đơn vị tính/ });
        await expect(unit.getAttribute('aria-required')).resolves.toBe('true');
        await expect(unit.getAttribute('placeholder')).resolves.toBe('Ví dụ: chai, gói, cái');
        await form.getByLabel('Ngưỡng cảnh báo sắp hết', { exact: true }).waitFor();
        await shoot(page, `item-type-${width}-goods.png`);

        // One tab stop, and an arrow key moves the focus and the choice together.
        await goods.focus();
        await page.keyboard.press('ArrowRight');
        await expect(service.getAttribute('aria-checked')).resolves.toBe('true');
        await expect(goods.getAttribute('aria-checked')).resolves.toBe('false');
        expect(await service.evaluate((node) => node === globalThis.document.activeElement)).toBe(true);
        await expect(unit.getAttribute('placeholder')).resolves.toBe('Mặc định: lần');
        await expect(unit.getAttribute('aria-required')).resolves.not.toBe('true');
        expect(await form.getByLabel('Ngưỡng cảnh báo sắp hết', { exact: true }).count()).toBe(0);
        await shoot(page, `item-type-${width}-service.png`);

        await form.getByRole('textbox', { name: /^Tên/ }).fill('Giặt ủi');
        await form.getByRole('textbox', { name: /^Giá bán/ }).fill('50000');
        await form.getByRole('button', { name: 'Lưu', exact: true }).click();
        await form.waitFor({ state: 'detached' });
        expect(created).toHaveLength(1);
        expect(created[0]).toMatchObject({ name: 'Giặt ủi', type: 'SERVICE', price: 50000 });
        expect(created[0]).not.toHaveProperty('lowThreshold');

        // Pressing a card chooses it as well, and goods send the threshold with their type.
        await page.getByRole('main').getByRole('button', { name: 'Thêm mặt hàng', exact: true }).click();
        await service.click();
        await goods.click();
        await expect(goods.getAttribute('aria-checked')).resolves.toBe('true');
        await form.getByRole('textbox', { name: /^Tên/ }).fill('Nước suối');
        await form.getByRole('textbox', { name: /^Giá bán/ }).fill('10000');

        // Saving goods without a unit is refused on the field, and the button stays available to press again.
        const save = form.getByRole('button', { name: 'Lưu', exact: true });
        await save.click();
        await form.getByText('Nhập đơn vị tính.', { exact: true }).waitFor();
        expect(created).toHaveLength(1);
        await expect(save.isEnabled()).resolves.toBe(true);
        await shoot(page, `item-type-${width}-goods-unit-required.png`);

        await unit.fill('chai');
        await save.click();
        await form.waitFor({ state: 'detached' });
        expect(created).toHaveLength(2);
        expect(created[1]).toMatchObject({
          name: 'Nước suối',
          type: 'GOODS',
          unit: 'chai',
          price: 10000,
          lowThreshold: 0,
        });

        expect(
          await page.evaluate(
            () => globalThis.document.documentElement.scrollWidth <= globalThis.document.documentElement.clientWidth,
          ),
        ).toBe(true);
        expect(errors).toEqual([]);
        expect(unanswered).toEqual([]);
        await page.close();
      }
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  240000,
);
