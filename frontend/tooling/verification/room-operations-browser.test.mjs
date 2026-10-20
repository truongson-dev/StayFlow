import { cleanupAll } from './cleanup.mjs';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { emptyDashboardFixture } from './reporting-dashboard-fixture.mjs';
import { OPEN_TICKET_COUNT_PATH, openTicketCountFixture } from './support-ticket-count-fixture.mjs';

// Rendered production Console with synthetic HTTP. Property/Task integration owns real cleaning-cycle effects.
it.runIf(process.env.FE_ROOM_OPERATIONS_BROWSER_TEST === '1')(
  'protects room drafts and pending saves, and explicitly retries operational conflicts with refreshed room data',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    let finishSave;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN' });
      const now = new Date().toISOString();
      const later = new Date(Date.now() + 172800000).toISOString();
      const session = {
        status: 'AUTHENTICATED',
        accessToken: 'fixture-access',
        refreshToken: 'fixture-refresh',
        tokenType: 'Bearer',
        serverTime: now,
        expiresAt: later,
      };
      const identity = {
        type: 'OWNER',
        id: 'owner',
        accommodationId: null,
        email: 'owner@example.test',
        name: 'Owner',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
      };
      const hotel = {
        id: 'hotel',
        ownerId: 'owner',
        name: 'Fixture Hotel',
        code: 'HOTEL',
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
      const catalog = (id, code, name) => ({
        id,
        accommodationId: hotel.id,
        code,
        name,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });
      let room = {
        ...catalog('room', '101', 'Phòng ban đầu'),
        floorId: 'floor',
        roomTypeId: 'type',
        roomStatusId: 'ready',
      };
      const statuses = [
        ['ready', 'READY', 'Sẵn sàng'],
        ['dirty', 'DIRTY', 'Cần dọn'],
        ['maintenance', 'MAINTENANCE', 'Bảo trì'],
        ['occupied', 'OCCUPIED', 'Đang có khách'],
      ].map(([id, code, name], index) => ({ ...catalog(id, code, name), description: null, sortOrder: index }));
      const saves = [];
      const operations = [];
      const errors = [];
      const unexpected = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const collection = '/api/property/accommodations/hotel';
      await page.route('**/api/**', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname;
        const json = (value) => route.fulfill({ json: value });
        const list = (items) => json({ items, page: 0, size: 100, hasNext: false });
        if (path.endsWith('/refresh')) return json(session);
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/authorization/accommodations/hotel/me')
          return json({
            type: 'OWNER',
            id: 'owner',
            accommodationId: 'hotel',
            revision: null,
            roleCodes: [],
            permissionCodes: [
              'property.room.read',
              'property.room.create',
              'property.room.update',
              'property.room.delete',
              'property.floor.read',
              'property.room_type.read',
              'property.room_status.read',
              'reporting.dashboard.read',
            ],
            delegatablePermissionCodes: [],
          });

        if (path === '/api/property/accommodations') return list([hotel]);
        if (path === collection) return json(hotel);
        if (path === `${collection}/rooms/room/operational-status`) {
          operations.push(request.postDataJSON());
          if (operations.length === 1) {
            room = { ...room, roomStatusId: 'maintenance', updatedAt: later };
            return route.fulfill({ status: 409, json: { code: 'PROPERTY_CONFLICT' } });
          }
          room = { ...room, roomStatusId: request.postDataJSON().statusId };
          return json(room);
        }
        if (path === `${collection}/rooms/room` && request.method() === 'PUT') {
          saves.push(request.postDataJSON());
          await new Promise((done) => {
            finishSave = done;
          });
          room = { ...room, ...request.postDataJSON() };
          return json(room);
        }
        if (path === `${collection}/rooms/room`) return json(room);
        if (path === `${collection}/rooms`) return list([room]);
        if (path === `${collection}/floors`) return list([{ ...catalog('floor', 'F1', 'Tầng 1'), sortOrder: 1 }]);
        if (path === `${collection}/room-types`)
          return list([
            {
              ...catalog('type', 'STD', 'Tiêu chuẩn'),
              standardAdult: 2,
              standardChildren: 0,
              maxAdult: 2,
              maxChildren: 1,
            },
          ]);
        if (path === `${collection}/room-statuses`) return list(statuses);
        if (path.endsWith('/dashboard')) return route.fulfill({ json: emptyDashboardFixture() });
        if (path === OPEN_TICKET_COUNT_PATH) return json(openTicketCountFixture(new URL(request.url())));
        if (path.endsWith('/unread-count')) return json({ count: 0 });
        if (path === '/api/notification/accommodations/hotel/notifications') return list([]);
        if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
        unexpected.push(`${request.method()} ${path}`);
        return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
      });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/owner/rooms`);
      // PMS tabs share the Console fix: no vertical gutter between selected underline and divider.
      const tabs = page.getByRole('main').getByRole('tablist').first();
      await tabs.waitFor();
      expect(
        await tabs.evaluate((list) => {
          const selected = list.querySelector('[role="tab"][aria-selected="true"]');
          const gap = list.parentElement.getBoundingClientRect().bottom - selected.getBoundingClientRect().bottom;
          return gap >= 0 && gap <= 1.5 && list.offsetHeight === list.clientHeight;
        }),
      ).toBe(true);

      const edit = page.getByRole('dialog', { name: 'Chỉnh sửa phòng 101', exact: true });
      const discard = page.getByRole('dialog', { name: 'Bỏ thông tin chưa lưu và đóng?', exact: true });
      const open = async (name) => {
        const trigger = page.getByRole('button', { name: 'Tùy chọn phòng 101', exact: true });
        // The menu closes on any scroll, and a scroll event is dispatched on the frame after the scroll itself, so
        // bring the trigger into view and let that event fire before pressing it.
        await trigger.scrollIntoViewIfNeeded();
        await page.evaluate(
          () => new Promise((done) => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(done))),
        );
        await trigger.click();
        await page.getByRole('menuitem', { name, exact: true }).click();
      };

      // A pristine form closes directly; every dirty close affordance asks first and preserves its draft on stay.
      await open('Chỉnh sửa phòng');
      await page.keyboard.press('Escape');
      await edit.waitFor({ state: 'detached' });
      await open('Chỉnh sửa phòng');
      await edit.getByRole('textbox', { name: 'Tên phòng', exact: true }).fill('Bản nháp còn nguyên');
      await page.mouse.click(10, 10);
      expect(await edit.isVisible()).toBe(true);
      await discard.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      await discard.waitFor({ state: 'detached' });
      expect(await edit.getByRole('textbox', { name: 'Tên phòng', exact: true }).inputValue()).toBe(
        'Bản nháp còn nguyên',
      );
      for (const close of [
        () => page.keyboard.press('Escape'),
        () => edit.getByRole('button', { name: 'Đóng', exact: true }).click(),
        () => edit.getByRole('button', { name: 'Hủy', exact: true }).click(),
      ]) {
        await close();
        await discard.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
        await discard.waitFor({ state: 'detached' });
        expect(await edit.getByRole('textbox', { name: 'Tên phòng', exact: true }).inputValue()).toBe(
          'Bản nháp còn nguyên',
        );
      }
      expect(saves).toHaveLength(0);
      expect(operations).toHaveLength(0);
      expect(await edit.getByRole('combobox', { name: /Trạng thái phòng/ }).isDisabled()).toBe(true);
      await edit.getByRole('button', { name: 'Lưu phòng', exact: true }).click();
      await expect.poll(() => saves.length).toBe(1);
      await edit.getByRole('button', { name: 'Đang lưu…', exact: true }).waitFor();
      await page.keyboard.press('Escape');
      await edit.getByRole('button', { name: 'Đóng', exact: true }).click();
      await page.mouse.click(10, 10);
      expect(await edit.isVisible()).toBe(true);
      expect(await discard.count()).toBe(0);
      expect(await edit.getByRole('button', { name: 'Đang lưu…', exact: true }).getAttribute('aria-disabled')).toBe(
        'true',
      );
      finishSave();
      await edit.waitFor({ state: 'detached' });
      expect(saves).toEqual([
        { code: '101', name: 'Bản nháp còn nguyên', floorId: 'floor', roomTypeId: 'type', roomStatusId: 'ready' },
      ]);
      expect(operations).toHaveLength(0);

      // Discard really drops local changes and never sends a catalog/operational request.
      await open('Chỉnh sửa phòng');
      await edit.getByRole('textbox', { name: 'Tên phòng', exact: true }).fill('Không lưu bản này');
      await page.keyboard.press('Escape');
      await discard.getByRole('button', { name: 'Bỏ bản nháp', exact: true }).click();
      await edit.waitFor({ state: 'detached' });
      await open('Chỉnh sửa phòng');
      expect(await edit.getByRole('textbox', { name: 'Tên phòng', exact: true }).inputValue()).toBe(
        'Bản nháp còn nguyên',
      );
      await page.keyboard.press('Escape');
      await edit.waitFor({ state: 'detached' });

      // Operational writes use their own endpoint/reason/version; a conflict never auto-replays the action.
      await open('Đổi trạng thái vận hành');
      const operational = page.getByRole('dialog', { name: 'Đổi trạng thái phòng 101', exact: true });
      const choices = operational.getByRole('combobox', { name: /Trạng thái mới/ });
      await choices.click();
      expect(await page.getByRole('option', { name: 'Đang có khách', exact: true }).count()).toBe(0);
      await page.getByRole('option', { name: 'Cần dọn dẹp', exact: true }).click();
      await operational.getByRole('textbox', { name: /Lý do thay đổi/ }).fill('Dọn sau bảo trì');
      await operational
        .getByText('Hệ thống sẽ tạo công việc dọn phòng và lưu lý do thay đổi.', { exact: true })
        .waitFor();
      await page.keyboard.press('Escape');
      await discard.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      const confirm = operational.getByRole('button', { name: 'Xác nhận thay đổi', exact: true });
      await confirm.click();
      await expect.poll(() => operations.length).toBe(1);
      // The person retries only after the refusal is on screen, not while the first save is still settling.
      await operational
        .getByText('Dữ liệu đã thay đổi hoặc đang được sử dụng. Vui lòng làm mới và kiểm tra lại.', { exact: true })
        .waitFor();
      await expect.poll(() => confirm.getAttribute('aria-disabled')).not.toBe('true');
      expect(await operational.getByRole('textbox', { name: /Lý do thay đổi/ }).inputValue()).toBe('Dọn sau bảo trì');
      expect(operations).toEqual([{ statusId: 'dirty', expectedUpdatedAt: now, reason: 'Dọn sau bảo trì' }]);
      await confirm.click();
      await operational.waitFor({ state: 'detached' });
      expect(operations).toEqual([
        { statusId: 'dirty', expectedUpdatedAt: now, reason: 'Dọn sau bảo trì' },
        { statusId: 'dirty', expectedUpdatedAt: later, reason: 'Dọn sau bảo trì' },
      ]);
      expect(saves).toHaveLength(1);
      expect(errors).toEqual([]);
      expect(unexpected).toEqual([]);
    } finally {
      finishSave?.();
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);

// A new hotel has no floor or room type: the room drawer creates them in place, with the catalogs' editors, and keeps
// the draft. Each link follows the catalog's own create permission.
it.runIf(process.env.FE_ROOM_OPERATIONS_BROWSER_TEST === '1')(
  'creates a floor and a room type from the room drawer behind their create permissions, keeping the room draft',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN' });
      const now = new Date().toISOString();
      const later = new Date(Date.now() + 172800000).toISOString();
      const session = {
        status: 'AUTHENTICATED',
        accessToken: 'fixture-access',
        refreshToken: 'fixture-refresh',
        tokenType: 'Bearer',
        serverTime: now,
        expiresAt: later,
      };
      const identity = {
        type: 'OWNER',
        id: 'owner',
        accommodationId: null,
        email: 'owner@example.test',
        name: 'Owner',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
      };
      const hotel = {
        id: 'hotel',
        ownerId: 'owner',
        name: 'Fixture Hotel',
        code: 'HOTEL',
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
      const catalog = (id, code, name) => ({
        id,
        accommodationId: hotel.id,
        code,
        name,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });
      const statuses = [['ready', 'READY', 'Sẵn sàng']].map(([id, code, name], index) => ({
        ...catalog(id, code, name),
        description: null,
        sortOrder: index,
      }));
      const reading = [
        'property.room.read',
        'property.room.create',
        'property.floor.read',
        'property.room_type.read',
        'property.room_status.read',
        'reporting.dashboard.read',
      ];
      let permissions = reading;
      const rooms = [];
      const floors = [];
      const roomTypes = [];
      const roomPosts = [];
      const floorPosts = [];
      const roomTypePosts = [];
      const errors = [];
      const unexpected = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const collection = '/api/property/accommodations/hotel';
      await page.route('**/api/**', async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const method = request.method();
        const json = (value) => route.fulfill({ json: value });
        const list = (items) => json({ items, page: 0, size: 100, hasNext: false });
        if (path.endsWith('/refresh')) return json(session);
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/authorization/accommodations/hotel/me')
          return json({
            type: 'OWNER',
            id: 'owner',
            accommodationId: 'hotel',
            revision: null,
            roleCodes: [],
            permissionCodes: permissions,
            delegatablePermissionCodes: [],
          });
        if (path === '/api/property/accommodations') return list([hotel]);
        if (path === collection) return json(hotel);
        if (path === `${collection}/rooms` && method === 'POST') {
          const body = request.postDataJSON();
          roomPosts.push(body);
          const created = { ...catalog(`room-${rooms.length + 1}`, body.code, body.name), ...body };
          rooms.push(created);
          return json(created);
        }
        if (path === `${collection}/rooms`) return list(rooms);
        if (path === `${collection}/floors` && method === 'POST') {
          const body = request.postDataJSON();
          floorPosts.push(body);
          // The first save is refused: the editor shows it and the room draft is left alone.
          if (floorPosts.length === 1) return route.fulfill({ status: 409, json: { code: 'PROPERTY_CONFLICT' } });
          const created = { ...catalog(`floor-${floors.length + 1}`, body.code, body.name), sortOrder: body.sortOrder };
          floors.push(created);
          return json(created);
        }
        if (path === `${collection}/floors`) return list(floors);
        if (path === `${collection}/room-types` && method === 'POST') {
          const body = request.postDataJSON();
          roomTypePosts.push(body);
          const created = { ...catalog(`type-${roomTypes.length + 1}`, body.code, body.name), ...body };
          roomTypes.push(created);
          return json(created);
        }
        if (path === `${collection}/room-types`) return list(roomTypes);
        if (path === `${collection}/room-statuses`) return list(statuses);
        if (path.endsWith('/dashboard')) return route.fulfill({ json: emptyDashboardFixture() });
        if (path === OPEN_TICKET_COUNT_PATH) return json(openTicketCountFixture(new URL(request.url())));
        if (path.endsWith('/unread-count')) return json({ count: 0 });
        if (path === '/api/notification/accommodations/hotel/notifications') return list([]);
        if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
        unexpected.push(`${method} ${path}`);
        return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
      });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/owner/rooms`);

      const add = page.getByRole('main').getByRole('button', { name: 'Thêm phòng', exact: true });
      const drawer = page.getByRole('dialog', { name: 'Thêm phòng', exact: true });
      const floorDialog = page.getByRole('dialog', { name: 'Thêm tầng', exact: true });
      const typeDialog = page.getByRole('dialog', { name: 'Thêm hạng phòng', exact: true });
      const discard = page.getByRole('dialog', { name: 'Bỏ thông tin chưa lưu và đóng?', exact: true });
      const code = drawer.getByRole('textbox', { name: /^Số phòng/ });
      const name = drawer.getByRole('textbox', { name: 'Tên phòng', exact: true });
      const floorSelect = drawer.getByRole('combobox', { name: /^Tầng/ });
      const typeSelect = drawer.getByRole('combobox', { name: /^Hạng phòng/ });
      const floorLink = drawer.getByRole('button', { name: 'Tạo tầng mới', exact: true });
      const typeLink = drawer.getByRole('button', { name: 'Tạo hạng phòng mới', exact: true });
      const draft = async () => [await code.inputValue(), await name.inputValue()];

      // Each link follows the permission the catalog uses for its own "Thêm" button.
      const links = async () => {
        await add.click();
        await drawer.waitFor();
        const shown = [await floorLink.count(), await typeLink.count()];
        await page.keyboard.press('Escape');
        await drawer.waitFor({ state: 'detached' });
        return shown;
      };
      await add.waitFor();
      expect(await links()).toEqual([0, 0]);
      for (const [granted, shown] of [
        [['property.floor.create'], [1, 0]],
        [['property.room_type.create'], [0, 1]],
        [
          ['property.floor.create', 'property.room_type.create'],
          [1, 1],
        ],
      ]) {
        permissions = [...reading, ...granted];
        await page.reload();
        await add.waitFor();
        expect(await links()).toEqual(shown);
      }

      // Both links sit directly under their select, before the next field.
      await add.click();
      await drawer.waitFor();
      await code.fill('101');
      await name.fill('Phòng thử');
      const box = async (locator) => locator.boundingBox();
      const [floorBox, floorLinkBox, typeBox, typeLinkBox] = [
        await box(floorSelect),
        await box(floorLink),
        await box(typeSelect),
        await box(typeLink),
      ];
      expect(floorLinkBox.y).toBeGreaterThanOrEqual(floorBox.y + floorBox.height);
      expect(floorLinkBox.y + floorLinkBox.height).toBeLessThanOrEqual(typeBox.y);
      expect(typeLinkBox.y).toBeGreaterThanOrEqual(typeBox.y + typeBox.height);
      expect(await floorSelect.innerText()).toContain('Chọn tầng');
      expect(await typeSelect.innerText()).toContain('Chọn hạng phòng');

      // The editor opens over the drawer; a pristine one closes with Escape alone and leaves the drawer as it was.
      await floorLink.click();
      await floorDialog.waitFor();
      // A centred dialog, not a second drawer: the room form stays in view behind it.
      const dialogBox = await floorDialog.boundingBox();
      const viewport = page.viewportSize();
      expect(Math.abs(dialogBox.x + dialogBox.width / 2 - viewport.width / 2)).toBeLessThan(2);
      expect(dialogBox.height).toBeLessThan(viewport.height);
      expect(await drawer.isVisible()).toBe(true);
      expect(await draft()).toEqual(['101', 'Phòng thử']);
      await page.keyboard.press('Escape');
      await floorDialog.waitFor({ state: 'detached' });
      expect(await drawer.isVisible()).toBe(true);
      expect(await draft()).toEqual(['101', 'Phòng thử']);

      // The real floor editor and its validation: nothing is sent while the draft has problems.
      await floorLink.click();
      await floorDialog.getByRole('button', { name: 'Lưu tầng', exact: true }).click();
      await floorDialog.getByText('Nhập mã tầng, ví dụ T3.', { exact: true }).waitFor();
      expect(floorPosts).toHaveLength(0);

      // A refused save stays in the editor, shows its error and never touches the room draft.
      await floorDialog.getByRole('textbox', { name: /^Mã tầng/ }).fill('T3');
      await floorDialog.getByRole('textbox', { name: /^Tên tầng/ }).fill('Tầng 3');
      await floorDialog.getByRole('button', { name: 'Lưu tầng', exact: true }).click();
      await expect.poll(() => floorPosts.length, { timeout: 5000 }).toBe(1);
      await floorDialog
        .getByText('Dữ liệu đã thay đổi hoặc đang được sử dụng. Vui lòng làm mới và kiểm tra lại.', { exact: true })
        .waitFor();
      expect(await drawer.isVisible()).toBe(true);
      expect(await draft()).toEqual(['101', 'Phòng thử']);
      expect(await floorSelect.innerText()).toContain('Chọn tầng');

      // The retry saves: the editor closes, the floor list refreshes and the new floor is selected in the room form.
      await floorDialog.getByRole('button', { name: 'Lưu tầng', exact: true }).click();
      await floorDialog.waitFor({ state: 'detached' });
      expect(floorPosts).toEqual([
        { code: 'T3', name: 'Tầng 3', sortOrder: 1 },
        { code: 'T3', name: 'Tầng 3', sortOrder: 1 },
      ]);
      await expect.poll(() => floorSelect.innerText()).toContain('Tầng 3');
      expect(await drawer.isVisible()).toBe(true);
      expect(await draft()).toEqual(['101', 'Phòng thử']);

      // The codes of the hotel's floors reach the editor, and a typed draft is only discarded on purpose.
      await floorLink.click();
      await floorDialog.getByRole('textbox', { name: /^Mã tầng/ }).fill('T3');
      await floorDialog.getByRole('textbox', { name: /^Tên tầng/ }).fill('Tầng trùng mã');
      await floorDialog.getByRole('button', { name: 'Lưu tầng', exact: true }).click();
      await floorDialog
        .getByText('Mã này đã được dùng, kể cả ở tầng đã ngừng sử dụng. Hãy chọn mã khác.', { exact: true })
        .waitFor();
      expect(floorPosts).toHaveLength(2);
      await page.keyboard.press('Escape');
      await discard.getByRole('button', { name: 'Bỏ bản nháp', exact: true }).click();
      await floorDialog.waitFor({ state: 'detached' });
      expect(await floorSelect.innerText()).toContain('Tầng 3');
      expect(await draft()).toEqual(['101', 'Phòng thử']);

      // The room type goes the same way and is selected next to the floor.
      await typeLink.click();
      await typeDialog.waitFor();
      expect(await draft()).toEqual(['101', 'Phòng thử']);
      await typeDialog.getByRole('textbox', { name: /^Mã hạng phòng/ }).fill('DLX');
      await typeDialog.getByRole('textbox', { name: /^Tên hạng phòng/ }).fill('Deluxe hướng biển');
      await typeDialog.getByRole('button', { name: 'Lưu hạng phòng', exact: true }).click();
      await typeDialog.waitFor({ state: 'detached' });
      expect(roomTypePosts).toEqual([
        { code: 'DLX', name: 'Deluxe hướng biển', standardAdult: 2, standardChildren: 0, maxAdult: 2, maxChildren: 0 },
      ]);
      await expect.poll(() => typeSelect.innerText()).toContain('Deluxe hướng biển');
      expect(await floorSelect.innerText()).toContain('Tầng 3');
      expect(await draft()).toEqual(['101', 'Phòng thử']);

      // The room is saved with the floor and the room type that were just created.
      await drawer.getByRole('button', { name: 'Lưu phòng', exact: true }).click();
      await drawer.waitFor({ state: 'detached' });
      expect(roomPosts).toEqual([
        { code: '101', name: 'Phòng thử', floorId: 'floor-1', roomTypeId: 'type-1', roomStatusId: 'ready' },
      ]);
      expect(errors).toEqual([]);
      expect(unexpected).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);

// Current hotel authorization, rather than old identity role claims, selects the manager workspace.
it.runIf(process.env.FE_ROOM_OPERATIONS_BROWSER_TEST === '1')(
  'manager uses Owner hotel administration and loses it immediately when the current role is removed',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN' });
      const now = new Date().toISOString();
      const later = new Date(Date.now() + 172800000).toISOString();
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
        id: 'manager',
        accommodationId: 'hotel',
        email: 'manager@example.test',
        name: 'Hotel Manager',
        accommodationName: null,
        roomCode: null,
        roleCodes: ['manager'],
        permissionCodes: [],
      };
      let roles = ['manager'];
      const hotel = {
        id: 'hotel',
        ownerId: 'owner',
        name: 'Own Hotel',
        code: 'HOTEL',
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
      const unexpected = [];
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (value) => route.fulfill({ json: value });
        const empty = () => json({ items: [], page: 0, size: 100, hasNext: false });
        if (path.endsWith('/refresh')) return json(session);
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/authorization/accommodations/hotel/me')
          return json({
            type: 'STAFF',
            id: 'manager',
            accommodationId: 'hotel',
            revision: roles.includes('manager') ? 1 : 2,
            roleCodes: roles,
            permissionCodes: roles.includes('manager')
              ? [
                  'property.accommodation.read',
                  'property.room.read',
                  'property.room.create',
                  'property.floor.read',
                  'property.room_type.read',
                  'property.room_status.read',
                  'staff.account.read',
                  'communication.channel.read',
                  'analytic.process.monitor',
                ]
              : ['property.accommodation.read'],
            delegatablePermissionCodes: [],
            requiresWorkShiftCodes: [],
          });
        if (path === '/api/staff/accommodations/hotel/work-shifts/current')
          return json({ shift: null, serverTime: now, durationOptions: [4, 8, 12] });
        if (path === '/api/property/accommodations/hotel') return json(hotel);
        if (/^\/api\/property\/accommodations\/hotel\/(rooms|room-types|room-statuses|floors)$/.test(path))
          return empty();
        if (path.endsWith('/dashboard')) return route.fulfill({ json: emptyDashboardFixture() });
        if (path === OPEN_TICKET_COUNT_PATH) return json(openTicketCountFixture(new URL(route.request().url())));
        if (path.endsWith('/unread-count')) return json({ count: 0 });
        if (path === '/api/notification/accommodations/hotel/notifications') return empty();
        if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
        unexpected.push(path);
        return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
      });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/owner/rooms`);
      const navigation = page.getByRole('navigation');
      for (const name of ['Phòng', 'Thành viên', 'Kênh liên lạc', 'Vận hành', 'Cấu hình khách sạn', 'Ticket hỗ trợ'])
        await navigation.getByRole('button', { name, exact: true }).waitFor();
      await page.getByRole('main').getByRole('button', { name: 'Thêm phòng', exact: true }).waitFor();
      expect(await navigation.getByRole('button', { name: 'Đối tác', exact: true }).count()).toBe(0);
      expect(await page.getByText('Chưa vào ca', { exact: true }).count()).toBe(0);
      const main = page.getByRole('main');
      await main.getByText('Chưa có phòng', { exact: true }).waitFor();
      await main.getByRole('button', { name: 'Theo tầng', exact: true }).click();
      await main.getByText('Chưa có phòng', { exact: true }).waitFor();
      const search = main.getByRole('textbox', { name: 'Tìm phòng, tầng, hạng phòng', exact: true });
      await search.fill('KHONG_CO_PHONG_NAY');
      await main.getByText('Không có kết quả phù hợp', { exact: true }).waitFor();
      await main.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click();
      await main.getByText('Chưa có phòng', { exact: true }).waitFor();
      // The identity deliberately still advertises manager: only the fresh tenant role must decide access.
      roles = ['receptionist'];
      await page.reload();
      await page.waitForURL(`${origin}/account`);
      expect(await page.getByRole('navigation').getByRole('button', { name: 'Thành viên', exact: true }).count()).toBe(
        0,
      );
      expect(unexpected).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);

/**
 * Opens `/owner/rooms` of one hotel on a fresh page of the shared browser, with synthetic HTTP. `rejectRate` makes the
 * price list write answer 403 until it is turned off; every write is recorded.
 */
async function roomTypeFormScenario(browser, origin, { pmsProfileId = 'StayFlow', granted = [], viewport }) {
  const page = await browser.newPage({ viewport: viewport ?? { width: 1280, height: 900 }, locale: 'vi-VN' });
  const now = new Date().toISOString();
  const later = new Date(Date.now() + 172800000).toISOString();
  const session = {
    status: 'AUTHENTICATED',
    accessToken: 'fixture-access',
    refreshToken: 'fixture-refresh',
    tokenType: 'Bearer',
    serverTime: now,
    expiresAt: later,
  };
  const identity = {
    type: 'OWNER',
    id: 'owner',
    accommodationId: null,
    email: 'owner@example.test',
    name: 'Owner',
    accommodationName: null,
    roomCode: null,
    roleCodes: [],
    permissionCodes: [],
  };
  const hotel = {
    id: 'hotel',
    ownerId: 'owner',
    name: 'Fixture Hotel',
    code: 'HOTEL',
    type: 'hotel',
    address: null,
    hotline: null,
    email: null,
    status: 'active',
    deletedAt: null,
    timeZone: 'Asia/Ho_Chi_Minh',
    pmsProfileId,
    createdAt: now,
    updatedAt: now,
  };
  const catalog = (id, code, name) => ({
    id,
    accommodationId: hotel.id,
    code,
    name,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
  const statuses = [{ ...catalog('ready', 'READY', 'Sẵn sàng'), description: null, sortOrder: 0 }];
  const permissions = [
    'property.room.read',
    'property.room.create',
    'property.floor.read',
    'property.room_type.read',
    'property.room_type.create',
    'property.room_type.update',
    'property.room_status.read',
    'reporting.dashboard.read',
    ...granted,
  ];
  const roomTypes = [];
  const writes = { typePosts: [], typePuts: [], ratePuts: [] };
  const control = { rejectRate: false };
  const errors = [];
  const unexpected = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const collection = '/api/property/accommodations/hotel';
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const json = (value) => route.fulfill({ json: value });
    const list = (items) => json({ items, page: 0, size: 100, hasNext: false });
    if (path.endsWith('/refresh')) return json(session);
    if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
    if (path === '/api/authentication/me') return json(identity);
    if (path === '/api/authorization/accommodations/hotel/me')
      return json({
        type: 'OWNER',
        id: 'owner',
        accommodationId: 'hotel',
        revision: null,
        roleCodes: [],
        permissionCodes: permissions,
        delegatablePermissionCodes: [],
      });
    if (path === '/api/property/accommodations') return list([hotel]);
    if (path === collection) return json(hotel);
    if (path === `${collection}/room-types` && method === 'POST') {
      const body = request.postDataJSON();
      writes.typePosts.push(body);
      const created = { ...catalog(`type-${roomTypes.length + 1}`, body.code, body.name), ...body };
      roomTypes.push(created);
      return json(created);
    }
    if (/\/room-types\/[^/]+$/.test(path) && method === 'PUT') {
      const body = request.postDataJSON();
      writes.typePuts.push({ id: path.split('/').pop(), body });
      const index = roomTypes.findIndex((type) => type.id === path.split('/').pop());
      roomTypes[index] = { ...roomTypes[index], ...body };
      return json(roomTypes[index]);
    }
    if (path === `${collection}/room-types`) return list(roomTypes);
    if (path === `${collection}/rooms`) return list([]);
    if (path === `${collection}/floors`) return list([{ ...catalog('floor', 'F1', 'Tầng 1'), sortOrder: 1 }]);
    if (path === `${collection}/room-statuses`) return list(statuses);
    if (/^\/api\/pricing\/accommodations\/hotel\/room-type-rates\/[^/]+$/.test(path) && method === 'PUT') {
      const body = request.postDataJSON();
      writes.ratePuts.push({ id: path.split('/').pop(), body });
      if (control.rejectRate) return route.fulfill({ status: 403, json: { code: 'AUTHORIZATION_FORBIDDEN' } });
      const type = roomTypes.find((item) => item.id === path.split('/').pop());
      return json({
        roomTypeId: type.id,
        roomTypeCode: type.code,
        roomTypeName: type.name,
        roomTypeActive: true,
        rate: { ...body, updatedAt: now },
      });
    }
    if (path.endsWith('/dashboard')) return route.fulfill({ json: emptyDashboardFixture() });
    if (path === OPEN_TICKET_COUNT_PATH) return json(openTicketCountFixture(new URL(request.url())));
    if (path.endsWith('/unread-count')) return json({ count: 0 });
    if (path === '/api/notification/accommodations/hotel/notifications') return list([]);
    if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
    unexpected.push(`${method} ${path}`);
    return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND' } });
  });
  await rememberConsoleSession(page, origin, session);
  await page.goto(`${origin}/owner/rooms`);
  await page.getByRole('tab', { name: /^Hạng phòng/ }).click();
  return { page, writes, control, errors, unexpected, roomTypes };
}

const roomRate = { priceDay: 800000, priceOvernight: 450000, priceFirstHour: 150000, priceExtraHour: 50000 };
const roomTypeDraft = { code: 'DLX', name: 'Deluxe hướng biển' };

// A room type without a price cannot be booked, so a new one is created and priced in the same form.
it.runIf(process.env.FE_ROOM_OPERATIONS_BROWSER_TEST === '1')(
  'asks for the capacity and the four prices of a new room type, saves both and retries only the prices after a refusal',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const { page, writes, control, errors, unexpected } = await roomTypeFormScenario(browser, origin, {
        granted: ['pricing.rate.update'],
      });
      const drawer = page.getByRole('dialog', { name: 'Thêm hạng phòng', exact: true });
      const field = (name) => drawer.getByRole('textbox', { name: new RegExp(`^${name}`) });
      const focusedCode = field('Mã hạng phòng').and(drawer.locator(':focus'));
      const save = drawer.getByRole('button', { name: 'Lưu hạng phòng', exact: true });
      await page.getByRole('button', { name: 'Thêm hạng phòng', exact: true }).first().click();
      await drawer.waitFor();

      // Capacity: two plain columns of text fields, each required, with the one line that explains the maximum.
      await drawer.getByRole('heading', { name: 'Sức chứa', exact: true }).waitFor();
      await drawer.getByText('Tối đa là số khách khi kê thêm giường, nệm phụ.', { exact: true }).waitFor();
      const capacity = ['Người lớn tiêu chuẩn', 'Trẻ em tiêu chuẩn', 'Người lớn tối đa', 'Trẻ em tối đa'];
      const values = async (labels) => Promise.all(labels.map((label) => field(label).inputValue()));
      expect(await values(capacity)).toEqual(['2', '0', '2', '0']);
      const [first, second, third] = await Promise.all(capacity.slice(0, 3).map((label) => field(label).boundingBox()));
      expect(second.x).toBeGreaterThan(first.x + first.width);
      expect(second.y).toBe(first.y);
      expect(third.x).toBe(first.x);
      expect(third.y).toBeGreaterThan(first.y);
      const prices = ['Giá theo ngày', 'Giá qua đêm', 'Giá giờ đầu', 'Giá mỗi giờ tiếp theo'];
      await drawer.getByText('Đơn vị VND. Có giá thì hạng phòng mới đặt được.', { exact: true }).waitFor();
      for (const label of prices) expect(await field(label).getAttribute('placeholder')).toBe('Ví dụ: 500000');

      // Nothing is locked while the form is incomplete: Save explains every empty field and sends nothing.
      expect(await save.getAttribute('aria-disabled')).not.toBe('true');
      await save.click();
      await drawer.getByText('Nhập mã hạng phòng, ví dụ DLX.', { exact: true }).waitFor();
      expect(await drawer.getByText('Nhập số tiền nguyên, không âm (VND).', { exact: true }).count()).toBe(4);
      expect(writes.typePosts).toEqual([]);
      // Let the invalid submit finish moving focus before filling another field.
      await focusedCode.waitFor();

      // Raising a standard capacity lifts its maximum; a maximum under it, or text that is no count, names its field.
      await field('Người lớn tiêu chuẩn').fill('4');
      await expect.poll(() => values(capacity)).toEqual(['4', '0', '4', '0']);
      await field('Người lớn tối đa').fill('3');
      await save.click();
      await drawer
        .getByText('Sức chứa tối đa không được nhỏ hơn sức chứa tiêu chuẩn. Tăng lên ít nhất 4.', { exact: true })
        .waitFor();
      await focusedCode.waitFor();
      await field('Trẻ em tối đa').fill('1,5');
      await drawer.getByText('Nhập số khách là số nguyên từ 0 trở lên, ví dụ 2.', { exact: true }).waitFor();
      expect(writes.typePosts).toEqual([]);
      await field('Người lớn tiêu chuẩn').fill('2');
      await field('Người lớn tối đa').fill('3');
      await field('Trẻ em tối đa').fill('1');

      await field('Mã hạng phòng').fill(roomTypeDraft.code);
      await field('Tên hạng phòng').fill(roomTypeDraft.name);
      await field('Giá theo ngày').fill('800000');
      await field('Giá qua đêm').fill('450000');
      await field('Giá giờ đầu').fill('150000');
      await field('Giá mỗi giờ tiếp theo').fill('50000');

      // The room type is saved, its prices are refused: the drawer stays, says so and locks the saved room type.
      control.rejectRate = true;
      await save.click();
      await drawer.getByText('Bạn không có quyền thực hiện thao tác này.', { exact: true }).waitFor();
      await drawer
        .getByText('Hạng phòng Deluxe hướng biển đã được tạo, chỉ còn giá chưa lưu được. Bấm Lưu để thử lại.', {
          exact: true,
        })
        .waitFor();
      const savedType = {
        ...roomTypeDraft,
        standardAdult: 2,
        standardChildren: 0,
        maxAdult: 3,
        maxChildren: 1,
      };
      expect(writes.typePosts).toEqual([savedType]);
      expect(writes.ratePuts).toEqual([{ id: 'type-1', body: roomRate }]);
      expect(await field('Mã hạng phòng').isDisabled()).toBe(true);
      expect(await field('Người lớn tối đa').isDisabled()).toBe(true);
      expect(await field('Giá theo ngày').isDisabled()).toBe(false);

      // The retry sends the prices again and nothing else: no second room type, no code clash with the first.
      control.rejectRate = false;
      await save.click();
      await drawer.waitFor({ state: 'detached' });
      expect(writes.typePosts).toEqual([savedType]);
      expect(writes.typePuts).toEqual([]);
      expect(writes.ratePuts).toEqual([
        { id: 'type-1', body: roomRate },
        { id: 'type-1', body: roomRate },
      ]);
      await page.getByRole('main').getByText('Deluxe hướng biển', { exact: true }).waitFor();

      // Editing a room type never asks for prices: only the capacity and the name are open.
      await page.getByRole('button', { name: 'Tùy chọn hạng phòng Deluxe hướng biển', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Chỉnh sửa hạng phòng', exact: true }).click();
      const edit = page.getByRole('dialog', { name: 'Chỉnh sửa hạng phòng Deluxe hướng biển', exact: true });
      await edit.waitFor();
      expect(await edit.getByRole('heading', { name: 'Giá phòng', exact: true }).count()).toBe(0);
      expect(await edit.getByRole('textbox', { name: /^Giá theo ngày/ }).count()).toBe(0);
      const editField = (name) => edit.getByRole('textbox', { name: new RegExp(`^${name}`) });
      expect(await Promise.all(capacity.map((label) => editField(label).inputValue()))).toEqual(['2', '0', '3', '1']);
      await editField('Trẻ em tiêu chuẩn').fill('2');
      expect(await editField('Trẻ em tối đa').inputValue()).toBe('2');
      await edit.getByRole('button', { name: 'Lưu hạng phòng', exact: true }).click();
      await edit.waitFor({ state: 'detached' });
      expect(writes.typePuts).toEqual([{ id: 'type-1', body: { ...savedType, standardChildren: 2, maxChildren: 2 } }]);
      expect(writes.ratePuts).toHaveLength(2);
      expect(writes.typePosts).toHaveLength(1);

      expect(errors).toEqual([]);
      expect(unexpected).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);

it.runIf(process.env.FE_ROOM_OPERATIONS_BROWSER_TEST === '1')(
  'asks for no price where StayFlow keeps none or the viewer may not set one, and keeps the form in one column on a phone',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      // An external PMS prices its own stays, even for a viewer who may set prices; so does a missing permission.
      for (const scenario of [
        { pmsProfileId: 'EXTERNAL', granted: ['pricing.rate.update'] },
        { pmsProfileId: 'StayFlow', granted: [] },
      ]) {
        const { page, writes, errors, unexpected } = await roomTypeFormScenario(browser, origin, scenario);
        const drawer = page.getByRole('dialog', { name: 'Thêm hạng phòng', exact: true });
        await page.getByRole('button', { name: 'Thêm hạng phòng', exact: true }).first().click();
        await drawer.waitFor();
        await drawer.getByRole('heading', { name: 'Sức chứa', exact: true }).waitFor();
        expect(await drawer.getByRole('heading', { name: 'Giá phòng', exact: true }).count()).toBe(0);
        expect(await drawer.getByRole('textbox', { name: /^Giá/ }).count()).toBe(0);
        await drawer.getByRole('textbox', { name: /^Mã hạng phòng/ }).fill(roomTypeDraft.code);
        await drawer.getByRole('textbox', { name: /^Tên hạng phòng/ }).fill(roomTypeDraft.name);
        await drawer.getByRole('button', { name: 'Lưu hạng phòng', exact: true }).click();
        await drawer.waitFor({ state: 'detached' });
        expect(writes.typePosts).toHaveLength(1);
        expect(writes.ratePuts).toEqual([]);
        expect(errors).toEqual([]);
        expect(unexpected).toEqual([]);
        await page.close();
      }

      // On a phone each pair stacks into one column and nothing scrolls sideways.
      const { page, errors, unexpected } = await roomTypeFormScenario(browser, origin, {
        granted: ['pricing.rate.update'],
        viewport: { width: 390, height: 844 },
      });
      const drawer = page.getByRole('dialog', { name: 'Thêm hạng phòng', exact: true });
      await page.getByRole('button', { name: 'Thêm hạng phòng', exact: true }).first().click();
      await drawer.waitFor();
      // The drawer slides in; measure the columns only once it has come to rest.
      await drawer.evaluate((dialog) =>
        Promise.all(dialog.getAnimations({ subtree: true }).map((animation) => animation.finished)),
      );
      const box = (name) => drawer.getByRole('textbox', { name: new RegExp(`^${name}`) }).boundingBox();
      for (const [left, right] of [
        ['Người lớn tiêu chuẩn', 'Trẻ em tiêu chuẩn'],
        ['Người lớn tối đa', 'Trẻ em tối đa'],
        ['Giá theo ngày', 'Giá qua đêm'],
        ['Giá giờ đầu', 'Giá mỗi giờ tiếp theo'],
      ]) {
        const [a, b] = await Promise.all([box(left), box(right)]);
        expect(b.x).toBe(a.x);
        expect(b.y).toBeGreaterThan(a.y);
        expect(a.x + a.width).toBeLessThanOrEqual(390);
      }
      expect(await page.locator('html').evaluate((root) => root.scrollWidth <= root.clientWidth)).toBe(true);
      expect(errors).toEqual([]);
      expect(unexpected).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);

it.runIf(process.env.FE_ROOM_OPERATIONS_BROWSER_TEST === '1')(
  'prices a room type created from the room drawer, keeping the room draft and selecting the new type',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const { page, writes, errors, unexpected } = await roomTypeFormScenario(browser, origin, {
        granted: ['pricing.rate.update'],
      });
      await page
        .getByRole('tab', { name: /^Phòng/ })
        .first()
        .click();
      await page.getByRole('main').getByRole('button', { name: 'Thêm phòng', exact: true }).click();
      const drawer = page.getByRole('dialog', { name: 'Thêm phòng', exact: true });
      const typeDialog = page.getByRole('dialog', { name: 'Thêm hạng phòng', exact: true });
      await drawer.getByRole('textbox', { name: /^Số phòng/ }).fill('101');
      await drawer.getByRole('button', { name: 'Tạo hạng phòng mới', exact: true }).click();
      await typeDialog.waitFor();
      await typeDialog.getByRole('textbox', { name: /^Mã hạng phòng/ }).fill(roomTypeDraft.code);
      await typeDialog.getByRole('textbox', { name: /^Tên hạng phòng/ }).fill(roomTypeDraft.name);
      for (const [label, price] of [
        ['Giá theo ngày', '800000'],
        ['Giá qua đêm', '450000'],
        ['Giá giờ đầu', '150000'],
        ['Giá mỗi giờ tiếp theo', '50000'],
      ])
        await typeDialog.getByRole('textbox', { name: new RegExp(`^${label}`) }).fill(price);
      await typeDialog.getByRole('button', { name: 'Lưu hạng phòng', exact: true }).click();
      await typeDialog.waitFor({ state: 'detached' });
      expect(writes.ratePuts).toEqual([{ id: 'type-1', body: roomRate }]);
      await expect
        .poll(() => drawer.getByRole('combobox', { name: /^Hạng phòng/ }).innerText())
        .toContain('Deluxe hướng biển');
      expect(await drawer.getByRole('textbox', { name: /^Số phòng/ }).inputValue()).toBe('101');
      expect(errors).toEqual([]);
      expect(unexpected).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);
