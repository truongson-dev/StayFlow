import { cleanupAll } from './cleanup.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

const ZONE = 'Asia/Ho_Chi_Minh';
const reads = [
  'property.accommodation.read',
  'inventory.item.read',
  'inventory.supplier.read',
  'inventory.document.read',
];
const create = 'inventory.document.create';
const post = 'inventory.document.post';

/*
 * A stock document says what it does to stock: a receipt is "Nhập kho", an issue "Xuất kho", an adjustment or a
 * stocktake "Cập nhật tồn". The form's primary action saves and applies in one press; a failed apply keeps the saved
 * draft (the next press edits it, never creates a second one); a viewer without the post right can only save drafts.
 * A receipt with money says how it was paid: "Đã trả" with a method or "Trả sau" with a due date, chosen before it is
 * posted, never needed to save a draft.
 */
it.runIf(process.env.FE_INVENTORY_DOCUMENT_BROWSER_TEST === '1')(
  'Console stock documents name the stock effect, save and apply in one press and never duplicate a draft',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const directory = resolve('test-results/inventory-documents');
      await mkdir(directory, { recursive: true });
      const now = new Date().toISOString(),
        later = new Date(Date.now() + 172800000).toISOString();
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(Date.now());
      const session = {
        status: 'AUTHENTICATED',
        accessToken: 'fixture-access',
        refreshToken: 'fixture-refresh',
        tokenType: 'Bearer',
        serverTime: now,
        expiresAt: later,
      };
      const actor = { type: 'STAFF', id: 'staff' };
      const base = { payment: null, note: null, voidReason: null, createdBy: actor };
      // The payment as the backend returns it: the mode, the method of a paid one, the due date of a later one.
      const paymentOf = (payment) =>
        payment ? { mode: payment.mode, method: payment.method ?? null, dueDate: payment.dueDate ?? null } : null;
      const document = (id, code, type, status, total, extra = {}) => ({
        ...base,
        id,
        code,
        type,
        status,
        supplierId: type === 'IN' ? 'supplier' : null,
        documentDate: today,
        total,
        lines: [{ id: `${id}-line`, itemId: 'cheese', qty: 10, unitCost: total / 10, lineTotal: total }],
        postedBy: status === 'POSTED' ? actor : null,
        voidedBy: status === 'VOID' ? actor : null,
        postedAt: status === 'POSTED' ? now : null,
        voidedAt: status === 'VOID' ? now : null,
        createdAt: now,
        updatedAt: now,
        ...extra,
      });
      const seed = () => [
        document('d1', 'PN26-0001', 'IN', 'DRAFT', 250000),
        document('d2', 'PN26-0002', 'IN', 'POSTED', 180000, {
          payment: { mode: 'PAID', method: 'CASH', dueDate: null },
        }),
        document('d3', 'PX26-0001', 'OUT', 'DRAFT', 90000),
        document('d4', 'PX26-0002', 'OUT', 'POSTED', 60000),
        document('d5', 'DC26-0001', 'ADJUST', 'DRAFT', 0),
        document('d6', 'KK26-0001', 'STOCKTAKE', 'POSTED', 0),
        document('d7', 'PN26-0003', 'IN', 'VOID', 40000),
        document('d8', 'KK26-0002', 'STOCKTAKE', 'DRAFT', 0),
      ];

      async function open(permissionCodes, width = 1440, height = 1000) {
        const identity = {
          type: 'STAFF',
          id: 'staff',
          accommodationId: 'hotel',
          email: 'fixture@example.test',
          name: 'Manager',
          accommodationName: null,
          roomCode: null,
          roleCodes: ['manager'],
          permissionCodes,
        };
        const state = {
          documents: seed(),
          serial: 0,
          failPost: null,
          requests: [],
          payments: [],
          errors: [],
          unanswered: [],
        };
        const page = await browser.newPage({ viewport: { width, height }, locale: 'vi-VN' });
        page.on('pageerror', (error) => state.errors.push(error.message));
        await page.route('**/api/**', async (route) => {
          const request = route.request();
          const path = new URL(request.url()).pathname;
          const method = request.method();
          const json = (data, status = 200) => route.fulfill({ status, json: data });
          const paged = (items = []) => json({ items, page: 0, size: 100, hasNext: false });
          if (path.endsWith('/refresh')) return json({ status: 'AUTHENTICATED', ...session });
          if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
          if (path === '/api/authentication/me') return json(identity);
          if (path === '/api/staff/accommodations/hotel/work-shifts/current')
            return json(staffDutyFixture(identity, now, later));
          if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
          if (path.endsWith('/unread-count')) return json({ count: 0 });
          if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
          if (path === '/api/notification/accommodations/hotel/notifications') return paged();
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
          const inventory = '/api/inventory/accommodations/hotel';
          if (path === `${inventory}/items`)
            return paged([
              {
                id: 'cheese',
                code: 'PM',
                name: 'Phô mai',
                type: 'GOODS',
                group: 'FNB',
                unit: 'kg',
                price: 50000,
                hasVat: true,
                stock: 20,
                lowThreshold: 5,
                low: false,
                isActive: true,
                createdAt: now,
                updatedAt: now,
              },
            ]);
          if (path === `${inventory}/suppliers`)
            return paged([
              {
                id: 'supplier',
                code: 'NCC1',
                name: 'Con bò cười',
                phone: null,
                email: null,
                taxCode: null,
                address: null,
                note: null,
                isActive: true,
                payable: 0,
                createdAt: now,
                updatedAt: now,
              },
            ]);
          if (path === `${inventory}/documents` && method === 'GET') {
            const query = new URL(request.url()).searchParams;
            return paged(
              state.documents.filter(
                (item) =>
                  (!query.get('type') || item.type === query.get('type')) &&
                  (!query.get('status') || item.status === query.get('status')),
              ),
            );
          }
          if (path === `${inventory}/documents` && method === 'POST') {
            const body = request.postDataJSON();
            state.requests.push(['create', body.type]);
            state.payments.push(body.payment ?? null);
            const lines = body.lines.map((line, index) => ({
              id: `new-${index}`,
              ...line,
              lineTotal: Math.abs(line.qty) * line.unitCost,
            }));
            state.serial += 1;
            const created = document(`n${state.serial}`, `PN26-100${state.serial}`, body.type, 'DRAFT', 0, {
              supplierId: body.supplierId ?? null,
              payment: paymentOf(body.payment),
              lines,
              total: lines.reduce((sum, line) => sum + line.lineTotal, 0),
            });
            state.documents.unshift(created);
            return json(created, 201);
          }
          const target = path.match(/^\/api\/inventory\/accommodations\/hotel\/documents\/([^/]+)(\/post)?$/);
          const found = target && state.documents.find((item) => item.id === target[1]);
          if (found && !target[2] && method === 'PATCH') {
            state.requests.push(['update', found.id]);
            const { lines = [], ...header } = request.postDataJSON();
            state.requests.at(-1).push(header.recounted === true);
            state.payments.push(header.payment ?? null);
            if ('payment' in header) header.payment = paymentOf(header.payment);
            Object.assign(found, header, {
              lines: lines.map((line, index) => ({
                id: `${found.id}-${index}`,
                ...line,
                lineTotal: Math.abs(line.qty) * line.unitCost,
              })),
            });
            found.total = found.lines.reduce((sum, line) => sum + line.lineTotal, 0);
            return json(found);
          }
          if (found && target[2] && method === 'POST') {
            state.requests.push(['post', found.id]);
            if (state.failPost) return json({ code: state.failPost, message: 'refused' }, 409);
            found.status = 'POSTED';
            return json(found);
          }
          state.unanswered.push(`${method} ${path}`);
          return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
        });
        await rememberConsoleSession(page, origin, session);
        await page.goto(`${origin}/hotel/inventory`);
        const main = page.getByRole('main');
        await main.getByRole('tab', { name: 'Phiếu kho', exact: true }).click();
        await main.getByText('PN26-0001', { exact: true }).waitFor();
        return { page, main, state };
      }

      const text = (page) => page.evaluate(() => globalThis.document.body.innerText);
      const noSideScroll = (page) =>
        page.evaluate(
          () => globalThis.document.documentElement.scrollWidth <= globalThis.document.documentElement.clientWidth,
        );
      async function fillLine(page, drawer, qty, cost) {
        await drawer.getByRole('combobox', { name: 'Mặt hàng dòng 1', exact: true }).click();
        await page.getByRole('option', { name: 'Phô mai (kg)', exact: true }).click();
        await drawer.getByRole('textbox', { name: 'Số lượng dòng 1', exact: true }).fill(qty);
        await drawer.getByRole('textbox', { name: 'Đơn giá dòng 1', exact: true }).fill(cost);
      }

      // A manager reads each document's stock effect by type; the filter speaks in steps, not in accounting.
      const manager = await open([...reads, create, post, 'inventory.document.void']);
      const { page, main, state } = manager;
      const row = (code) => main.getByRole('row').filter({ hasText: code });
      const wanted = {
        'PN26-0001': 'Chưa nhập kho',
        'PN26-0002': 'Đã nhập kho',
        'PX26-0001': 'Chưa xuất kho',
        'PX26-0002': 'Đã xuất kho',
        'DC26-0001': 'Chưa cập nhật tồn',
        'KK26-0001': 'Đã cập nhật tồn',
        'PN26-0003': 'Đã hủy',
      };
      for (const [code, status] of Object.entries(wanted)) await row(code).getByText(status, { exact: true }).waitFor();
      // No row carries its own button: the action stays in the row's menu.
      expect(await main.getByRole('table').getByRole('button', { name: 'Nhập kho', exact: true }).count()).toBe(0);
      await main.getByRole('combobox', { name: 'Trạng thái', exact: true }).click();
      for (const label of ['Mọi trạng thái', 'Chưa xử lý', 'Đã xử lý', 'Đã hủy'])
        await page.getByRole('option', { name: label, exact: true }).waitFor();
      expect(await page.getByRole('option').count()).toBe(4);
      await page.keyboard.press('Escape');
      await page.screenshot({ path: resolve(directory, 'list.png') });

      // A document's detail says how it was paid; one with no payment reads "—".
      await row('PN26-0002').getByRole('button', { name: 'Thao tác cho PN26-0002' }).click();
      await page.getByRole('menuitem', { name: 'Xem chi tiết', exact: true }).click();
      await page.getByRole('dialog').getByText('Đã trả · Tiền mặt', { exact: true }).waitFor();
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'detached' });

      // The row's menu names the same action and its confirm says the stock effect, never "ghi sổ".
      await row('PX26-0001').getByRole('button', { name: 'Thao tác cho PX26-0001' }).click();
      expect(await page.getByRole('menuitem', { name: 'Ghi sổ' }).count()).toBe(0);
      await page.getByRole('menuitem', { name: 'Xuất kho', exact: true }).click();
      const confirm = page.getByRole('dialog');
      await confirm.getByText('Xuất kho phiếu PX26-0001?', { exact: true }).waitFor();
      expect(await confirm.getByRole('button', { name: 'Xuất kho', exact: true }).count()).toBe(1);
      expect(await text(page)).not.toMatch(/ghi sổ/i);
      await confirm.getByRole('button', { name: 'Xuất kho', exact: true }).click();
      await confirm.waitFor({ state: 'detached' });
      expect(state.requests).toEqual([['post', 'd3']]);
      await row('PX26-0001').getByText('Đã xuất kho', { exact: true }).waitFor();
      state.requests.length = 0;

      // The form: the primary action is named by the type and the footer reads Hủy, Lưu nháp, action.
      await main.getByRole('button', { name: 'Tạo phiếu kho', exact: true }).click();
      const drawer = page.getByRole('dialog');
      await drawer.getByText('Tạo phiếu kho', { exact: true }).first().waitFor();
      const footer = async () =>
        (await drawer.getByRole('button').allInnerTexts()).filter((name) =>
          ['Hủy', 'Lưu nháp', 'Nhập kho', 'Xuất kho', 'Cập nhật tồn'].includes(name),
        );
      expect(await footer()).toEqual(['Hủy', 'Lưu nháp', 'Nhập kho']);
      for (const [type, action] of [
        ['Phiếu xuất', 'Xuất kho'],
        ['Phiếu điều chỉnh', 'Cập nhật tồn'],
        ['Phiếu kiểm kê', 'Cập nhật tồn'],
        ['Phiếu nhập', 'Nhập kho'],
      ]) {
        await drawer.getByRole('combobox', { name: 'Loại phiếu', exact: true }).click();
        await page.getByRole('option', { name: type, exact: true }).click();
        expect(await footer(), type).toEqual(['Hủy', 'Lưu nháp', action]);
      }
      // No money, no payment section: a receipt worth 0 records nothing, and there is no third choice.
      const payment = drawer.getByRole('group', { name: 'Thanh toán', exact: true });
      expect(await drawer.getByRole('heading', { name: 'Thanh toán', exact: true }).count()).toBe(0);
      await page.screenshot({ path: resolve(directory, 'form-zero.png') });
      await fillLine(page, drawer, '10', '25.000');
      await drawer.getByText('Tổng: 250.000 ₫', { exact: true }).waitFor();
      await drawer.getByRole('heading', { name: 'Thanh toán', exact: true }).waitFor();
      expect(await drawer.getByRole('radio').allInnerTexts()).toEqual(['Đã trả', 'Trả sau']);
      for (const name of ['Đã trả', 'Trả sau'])
        expect(await drawer.getByRole('radio', { name, exact: true }).getAttribute('aria-checked')).toBe('false');
      expect(await drawer.getByText('Ghi công nợ cho nhà cung cấp').count()).toBe(0);
      expect(await text(page)).not.toMatch(/ghi sổ/i);

      // Posting with money and no choice says so on "Thanh toán"; nothing is sent.
      await drawer.getByRole('button', { name: 'Nhập kho', exact: true }).click();
      await payment.getByText('Chọn Đã trả hoặc Trả sau để nhập kho.').waitFor();
      expect(state.requests).toEqual([]);

      // Trả sau shows its due date a week after the document date and needs a supplier.
      const due = new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'UTC',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(new Date(`${today}T00:00:00Z`).getTime() + 7 * 86400000);
      await drawer.getByRole('radio', { name: 'Trả sau', exact: true }).click();
      await drawer.getByText('Hạn trả', { exact: true }).waitFor();
      await drawer.getByText(due, { exact: true }).waitFor();
      await drawer.getByText('Tự vào Công nợ khi nhập kho.', { exact: true }).waitFor();
      await payment.getByText('Chọn Đã trả hoặc Trả sau để nhập kho.').waitFor({ state: 'detached' });
      await drawer.getByRole('button', { name: 'Nhập kho', exact: true }).click();
      await drawer
        .getByText('Trả sau cần nhà cung cấp. Chọn nhà cung cấp hoặc chuyển sang Đã trả.', { exact: true })
        .waitFor();
      expect(state.requests).toEqual([]);
      await drawer.getByRole('combobox', { name: 'Nhà cung cấp', exact: true }).click();
      await page.getByRole('option', { name: 'Con bò cười', exact: true }).click();
      await drawer
        .getByText('Trả sau cần nhà cung cấp. Chọn nhà cung cấp hoặc chuyển sang Đã trả.', { exact: true })
        .waitFor({ state: 'detached' });
      await page.screenshot({ path: resolve(directory, 'form-later.png') });

      // Đã trả shows the way it was paid and says the cash book follows; the due date is not asked.
      await drawer.getByRole('radio', { name: 'Đã trả', exact: true }).click();
      await drawer.getByRole('combobox', { name: 'Cách trả', exact: true }).waitFor();
      await drawer.getByText('Tiền mặt', { exact: true }).waitFor();
      await drawer.getByText('Tự ghi vào sổ quỹ khi nhập kho.', { exact: true }).waitFor();
      expect(await drawer.getByText('Hạn trả', { exact: true }).count()).toBe(0);
      expect(await drawer.getByRole('radio', { name: 'Đã trả', exact: true }).getAttribute('aria-checked')).toBe(
        'true',
      );
      await page.screenshot({ path: resolve(directory, 'form-paid.png') });

      // Saved but not applied: the error is shown, the draft is kept and the next press edits it.
      state.failPost = 'INVENTORY_STOCK_NEGATIVE';
      await drawer.getByRole('button', { name: 'Nhập kho', exact: true }).click();
      await drawer.getByText('Tồn kho không đủ cho thao tác này.').first().waitFor();
      await drawer.getByText('Sửa phiếu PN26-1001').waitFor();
      await drawer
        .getByText('Đã lưu nháp phiếu PN26-1001 nhưng chưa xong. Sửa nếu cần rồi bấm lại "Nhập kho".')
        .waitFor();
      expect(state.requests).toEqual([
        ['create', 'IN'],
        ['post', 'n1'],
      ]);
      expect(state.payments).toEqual([{ mode: 'PAID', method: 'CASH' }]);
      state.failPost = null;
      await drawer.getByRole('button', { name: 'Nhập kho', exact: true }).click();
      await drawer.waitFor({ state: 'detached' });
      expect(state.requests.filter(([kind]) => kind === 'create')).toHaveLength(1);
      expect(state.requests.slice(2)).toEqual([
        ['update', 'n1', false],
        ['post', 'n1'],
      ]);
      await row('PN26-1001').getByText('Đã nhập kho', { exact: true }).waitFor();

      // A stale stocktake keeps its recount path: the draft stays open and the recount goes with the next press.
      state.requests.length = 0;
      await row('KK26-0002').getByRole('button', { name: 'Thao tác cho KK26-0002' }).click();
      await page.getByRole('menuitem', { name: 'Sửa phiếu', exact: true }).click();
      const recount = page.getByRole('dialog');
      state.failPost = 'INVENTORY_STOCKTAKE_STALE';
      await recount.getByRole('button', { name: 'Cập nhật tồn', exact: true }).click();
      await recount
        .getByText(
          'Kho đã phát sinh thay đổi sau lần kiểm đếm. Phiếu chưa cập nhật tồn; hãy đếm lại trước khi tiếp tục.',
        )
        .first()
        .waitFor();
      state.failPost = null;
      await recount.getByRole('checkbox', { name: 'Tôi đã kiểm đếm lại toàn bộ mặt hàng trong phiếu' }).click();
      await recount.getByRole('button', { name: 'Cập nhật tồn', exact: true }).click();
      await recount.waitFor({ state: 'detached' });
      expect(state.requests).toEqual([
        ['update', 'd8', false],
        ['post', 'd8'],
        ['update', 'd8', true],
        ['post', 'd8'],
      ]);
      await row('KK26-0002').getByText('Đã cập nhật tồn', { exact: true }).waitFor();

      // After a failed post the draft is saved: Hủy closes it without asking to discard, until it is edited again.
      state.requests.length = 0;
      state.failPost = 'INVENTORY_STOCK_NEGATIVE';
      await main.getByRole('button', { name: 'Tạo phiếu kho', exact: true }).click();
      const failed = page.getByRole('dialog');
      await fillLine(page, failed, '4', '10.000');
      await failed.getByRole('radio', { name: 'Đã trả', exact: true }).click();
      await failed.getByRole('button', { name: 'Nhập kho', exact: true }).click();
      await failed.getByText('Sửa phiếu PN26-1002').waitFor();
      await failed.getByRole('button', { name: 'Hủy', exact: true }).click();
      await failed.waitFor({ state: 'detached' });
      expect(await page.getByText('Bỏ thông tin chưa lưu và đóng?').count()).toBe(0);
      await row('PN26-1002').getByText('Chưa nhập kho', { exact: true }).waitFor();
      await row('PN26-1002').getByRole('button', { name: 'Thao tác cho PN26-1002' }).click();
      await page.getByRole('menuitem', { name: 'Sửa phiếu', exact: true }).click();
      const reopened = page.getByRole('dialog');
      await reopened.getByRole('textbox', { name: 'Số lượng dòng 1', exact: true }).fill('5');
      await reopened.getByRole('button', { name: 'Nhập kho', exact: true }).click();
      await reopened.getByText('Tồn kho không đủ cho thao tác này.').first().waitFor();
      await reopened.getByRole('textbox', { name: 'Số lượng dòng 1', exact: true }).fill('6');
      await reopened.getByRole('button', { name: 'Hủy', exact: true }).click();
      await page.getByText('Bỏ thông tin chưa lưu và đóng?').waitFor();
      await page.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
      await reopened.getByRole('button', { name: 'Hủy', exact: true }).waitFor();
      state.failPost = null;
      expect(state.requests.filter(([kind]) => kind === 'create')).toHaveLength(1);
      await reopened.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
      await reopened.waitFor({ state: 'detached' });

      // "Lưu nháp" saves and leaves the stock alone, with no payment chosen yet and none asked for.
      state.requests.length = 0;
      state.payments.length = 0;
      await main.getByRole('button', { name: 'Tạo phiếu kho', exact: true }).click();
      await fillLine(page, page.getByRole('dialog'), '3', '10.000');
      await page.getByRole('dialog').getByRole('button', { name: 'Lưu nháp', exact: true }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      expect(state.requests).toEqual([['create', 'IN']]);
      expect(state.payments).toEqual([null]);
      await row('PN26-1003').getByText('Chưa nhập kho', { exact: true }).waitFor();
      expect(state.errors).toEqual([]);
      expect(state.unanswered).toEqual([]);
      await page.close();

      // Without the post right the form only saves drafts, with "Lưu nháp" as the primary action.
      const writer = await open([...reads, create]);
      await writer.main.getByRole('button', { name: 'Tạo phiếu kho', exact: true }).click();
      const writerDrawer = writer.page.getByRole('dialog');
      await writerDrawer.getByText('Tạo phiếu kho', { exact: true }).first().waitFor();
      expect(
        (await writerDrawer.getByRole('button').allInnerTexts()).filter((name) =>
          ['Hủy', 'Lưu nháp', 'Nhập kho', 'Xuất kho', 'Cập nhật tồn'].includes(name),
        ),
      ).toEqual(['Hủy', 'Lưu nháp']);
      await fillLine(writer.page, writerDrawer, '2', '5.000');
      await writerDrawer.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
      await writerDrawer.waitFor({ state: 'detached' });
      expect(writer.state.requests).toEqual([['create', 'IN']]);
      expect(writer.state.errors).toEqual([]);
      await writer.page.close();

      // At phone width the line wraps instead of scrolling the page.
      const narrow = await open([...reads, create, post], 390, 900);
      await narrow.main.getByRole('button', { name: 'Tạo phiếu kho', exact: true }).click();
      const narrowDrawer = narrow.page.getByRole('dialog');
      await fillLine(narrow.page, narrowDrawer, '10', '25.000');
      await narrowDrawer.getByRole('radio', { name: 'Trả sau', exact: true }).click();
      await narrowDrawer.getByText('Tự vào Công nợ khi nhập kho.', { exact: true }).scrollIntoViewIfNeeded();
      expect(await noSideScroll(narrow.page)).toBe(true);
      await narrow.page.screenshot({ path: resolve(directory, 'form-narrow.png') });
      expect(narrow.state.errors).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  240000,
);
