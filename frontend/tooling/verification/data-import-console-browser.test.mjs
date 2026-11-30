import { cleanupAll } from './cleanup.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { Buffer } from 'node:buffer';
import { resolve } from 'node:path';
import { mkdir, readFile } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { recordClientReports } from './client-reports.mjs';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

/*
 * Hotel settings offer "Import Excel" only to a hotel on StayFlow PMS whose viewer may import at least one sheet (a plan
 * without stock leaves the items and suppliers out, not the whole feature). The dialog
 * walks both ways in (fill the template / a file from another system): choose, template, upload, reading, preview with
 * rows to add, change and rows with a reason, importing, done. Nothing is sent to the backend but the file and, at the
 * end, the previewed rows. Each screen is checked at 1440 and 390 px without sideways scrolling.
 */
const PERMISSIONS = [
  'property.accommodation.read',
  'property.floor.read',
  'property.floor.create',
  'property.floor.update',
  'property.room_type.read',
  'property.room_type.create',
  'property.room_type.update',
  'property.room.read',
  'property.room.create',
  'property.room.update',
  'property.room_status.read',
  'pricing.rate.read',
  'pricing.rate.update',
  'inventory.item.read',
  'inventory.item.manage',
  'inventory.supplier.read',
  'inventory.supplier.manage',
];
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

it.runIf(process.env.FE_DATA_IMPORT_BROWSER_TEST === '1')(
  'Console hotel settings import a catalog from Excel through preview, with the right gating',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
      const errors = [],
        unanswered = [],
        sent = [];
      page.on('pageerror', (error) => errors.push(error.message));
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
        permissionCodes: PERMISSIONS,
      };
      let pmsProfileId = 'StayFlow';
      const reportOf = (overrides) => ({
        applied: false,
        add: 24,
        change: 6,
        unchanged: 0,
        error: 2,
        errors: [
          {
            sheet: 'ROOMS',
            row: 12,
            code: 'DATA_IMPORT_REFERENCE_MISSING',
            column: 'ROOM_ROOM_TYPE',
            params: { value: 'DLY' },
          },
          { sheet: 'ROOM_TYPES', row: 3, code: 'DATA_IMPORT_REQUIRED_VALUE', column: 'PRICE_OVERNIGHT' },
        ],
        rows: Array.from({ length: 30 }, (_, index) => ({
          sheet: 'FLOORS',
          number: index + 1,
          cells: { FLOOR_CODE: `T${index + 1}`, FLOOR_NAME: `Tầng ${index + 1}` },
        })),
        readRows: [
          ...Array.from({ length: 30 }, (_, index) => ({
            sheet: 'FLOORS',
            number: index + 1,
            cells: { FLOOR_CODE: `T${index + 1}`, FLOOR_NAME: `Tầng ${index + 1}` },
          })),
          { sheet: 'ROOMS', number: 12, cells: { ROOM_CODE: '112', ROOM_ROOM_TYPE: 'DLY' } },
        ],
        skipped: [{ name: 'Mặt hàng', code: 'DATA_IMPORT_SHEET_NOT_ALLOWED' }],
        ...overrides,
      });
      // Each hold gets fresh promises: one resolved by an earlier width would let the next width's request through
      // at once, and the waiting screen it should show would only flash.
      let releasePreview, releaseApply, previewHeld, applyHeld;
      let hold = false;
      const holdNext = () => {
        previewHeld = new Promise((done) => {
          releasePreview = done;
        });
        applyHeld = new Promise((done) => {
          releaseApply = done;
        });
        hold = true;
      };
      let understandingDown = false;
      let readFileDown = false;
      let previewOverrides = {};
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        if (path.endsWith('/refresh')) return json({ status: 'AUTHENTICATED', ...session });
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/staff/accommodations/hotel/work-shifts/current')
          return json(staffDutyFixture(identity, now, later));
        if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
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
            timeZone: 'Asia/Ho_Chi_Minh',
            pmsProfileId,
            createdAt: now,
            updatedAt: now,
          });
        if (path.endsWith('/unread-count')) return json({ count: 0 });
        if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
        if (path === '/api/notification/accommodations/hotel/notifications')
          return json({ items: [], page: 0, size: 100, hasNext: false });
        if (path === '/api/dataimport/accommodations/hotel/template') {
          sent.push('template');
          const file = process.env.FE_DATA_IMPORT_TEMPLATE_FILE;
          return route.fulfill({
            status: 200,
            contentType: XLSX,
            body: file ? await readFile(file) : Buffer.from('PK'),
          });
        }
        if (path === '/api/dataimport/accommodations/hotel/preview') {
          const body = route.request().postData() ?? '';
          sent.push(body.includes('name="source"') && body.includes('EXTERNAL') ? 'preview-external' : 'preview');
          if (hold) await previewHeld;
          if (body.includes('EXTERNAL') && understandingDown)
            return json({ code: 'DATA_IMPORT_UNDERSTANDING_UNAVAILABLE', message: 'unavailable' }, 503);
          return json(reportOf(previewOverrides));
        }
        if (path === '/api/dataimport/accommodations/hotel/read-file') {
          sent.push(`read-file ${route.request().postData()}`);
          if (readFileDown) return json({ code: 'DATA_IMPORT_UNAVAILABLE', message: 'unavailable' }, 503);
          return route.fulfill({ status: 200, contentType: XLSX, body: Buffer.from('PK') });
        }
        if (path === '/api/dataimport/accommodations/hotel/apply') {
          sent.push(`apply ${route.request().postData()}`);
          if (hold) await applyHeld;
          return json(reportOf({ applied: true, add: 24, change: 6, error: 0, errors: [], rows: [] }));
        }
        if (path.startsWith('/api/')) {
          unanswered.push(path);
          return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
        }
        return route.continue();
      });
      const reports = await recordClientReports(page);
      await rememberConsoleSession(page, origin, session);
      const shots = process.env.FE_DATA_IMPORT_SHOTS ?? resolve('test-results/data-import-browser');
      await mkdir(shots, { recursive: true });
      const noSidewaysScroll = async () =>
        expect(
          await page.evaluate(
            () => globalThis.document.documentElement.scrollWidth > globalThis.document.documentElement.clientWidth,
          ),
        ).toBe(false);
      const readFileText = 'Thiếu dữ liệu? Tải file đã đọc, điền các ô tô màu rồi tải lên lại.';
      const readFileButton = 'Tải file đã đọc';
      const main = page.getByRole('main');
      const dialog = page.getByRole('dialog');

      // Hotels on an external PMS never see the entry.
      pmsProfileId = 'EXTERNAL';
      await page.goto(`${origin}/hotel/settings`);
      await main.getByRole('heading', { name: /^Thông tin khách sạn/ }).waitFor();
      expect(await main.getByRole('heading', { name: /^Nhập dữ liệu/ }).count()).toBe(0);
      pmsProfileId = 'StayFlow';

      for (const [width, height] of [
        [1440, 900],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height });
        await page.goto(`${origin}/hotel/settings`);
        if (width === 1440) {
          // A viewer with no catalog right does not see the entry; one whose plan lacks stock still does.
          identity.permissionCodes = PERMISSIONS.filter((code) => !code.startsWith('inventory.'));
          await page.reload();
          await main.getByRole('heading', { name: /^Nhập dữ liệu/ }).waitFor();
          identity.permissionCodes = ['property.accommodation.read'];
          await page.reload();
          await main.getByRole('heading', { name: /^Thông tin khách sạn/ }).waitFor();
          expect(await main.getByRole('heading', { name: /^Nhập dữ liệu/ }).count()).toBe(0);
          identity.permissionCodes = PERMISSIONS;
          await page.reload();
        }
        await main.getByRole('heading', { name: /^Nhập dữ liệu/ }).click();
        await page.screenshot({ path: resolve(shots, `0-settings-${width}.png`) });
        await main.getByRole('button', { name: 'Import Excel', exact: true }).click();

        // 1. Choose the way in.
        await dialog.getByText('Bạn muốn nhập theo cách nào?', { exact: true }).waitFor();
        await dialog.getByText('Tự nhập vào file mẫu', { exact: true }).waitFor();
        await dialog.getByText('Đã có file từ hệ thống khác', { exact: true }).waitFor();
        await page.waitForTimeout(500);
        await page.screenshot({ path: resolve(shots, `1-choose-${width}.png`) });
        await noSidewaysScroll();
        await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();

        // 2. Template: download it.
        await dialog.getByRole('heading', { name: 'Tải file mẫu' }).waitFor();
        await page.waitForTimeout(500);
        await page.screenshot({ path: resolve(shots, `2-template-${width}.png`) });
        await noSidewaysScroll();
        const download = page.waitForEvent('download');
        await dialog.getByRole('button', { name: 'Tải file mẫu', exact: true }).click();
        expect((await download).suggestedFilename()).toBe('stayflow-mau-nhap-du-lieu.xlsx');
        await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();

        // 3. Upload: pressing on with no file explains instead of locking the button.
        await dialog.getByRole('heading', { name: 'Tải file lên' }).waitFor();
        await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
        await page.getByText('Hãy chọn một file Excel (.xlsx) để tải lên.').first().waitFor();
        await page.waitForTimeout(500);
        await page.screenshot({ path: resolve(shots, `3-upload-empty-${width}.png`) });
        await dialog.locator('input[type=file]').setInputFiles({
          name: 'khach-san.xlsx',
          mimeType: XLSX,
          buffer: Buffer.from('PK-fixture'),
        });
        await dialog.getByText('khach-san.xlsx', { exact: true }).waitFor();
        await page.waitForTimeout(500);
        await page.screenshot({ path: resolve(shots, `3-upload-${width}.png`) });
        await noSidewaysScroll();

        // 4. Reading (held) then the preview.
        holdNext();
        await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
        await dialog.getByText('Chưa có gì được lưu. Bạn sẽ được xem trước kết quả.').waitFor();
        await page.waitForTimeout(500);
        await page.screenshot({ path: resolve(shots, `4-reading-${width}.png`) });
        await noSidewaysScroll();
        releasePreview();
        await dialog.getByText('Kiểm tra trước khi nhập. Chưa có gì được lưu.').waitFor();
        await dialog.getByText('Hạng phòng DLY chưa có', { exact: true }).waitFor();
        await dialog.getByText('Giá qua đêm bị trống', { exact: true }).waitFor();
        await dialog
          .getByText('Không nhập sheet Mặt hàng vì tài khoản hoặc gói hiện tại chưa cho phép.', { exact: true })
          .waitFor();
        await page.waitForTimeout(500);
        await page.screenshot({ path: resolve(shots, `5-preview-${width}.png`) });
        await noSidewaysScroll();
        // The StayFlow template needs no completing file: its rows are fixed in the file itself.
        expect(await dialog.getByText(readFileText).count()).toBe(0);
        expect(await dialog.getByRole('button', { name: readFileButton }).count()).toBe(0);
        // Going back keeps the chosen file.
        await dialog.getByRole('button', { name: 'Quay lại', exact: true }).click();
        await dialog.getByText('khach-san.xlsx', { exact: true }).waitFor();
        hold = false;
        await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
        await dialog.getByText('Kiểm tra trước khi nhập. Chưa có gì được lưu.').waitFor();

        // 5. Import all valid rows (held), then done.
        holdNext();
        await dialog.getByRole('button', { name: 'Nhập 30 dòng', exact: true }).click();
        await dialog.getByText('Đang nhập dữ liệu…').waitFor();
        await page.waitForTimeout(500);
        await page.screenshot({ path: resolve(shots, `6-importing-${width}.png`) });
        releaseApply();
        await dialog.getByText('Đã nhập xong', { exact: true }).waitFor();
        await dialog.getByText('Đã thêm mới 24 dòng và cập nhật 6 dòng.').waitFor();
        await page.waitForTimeout(500);
        await page.screenshot({ path: resolve(shots, `7-done-${width}.png`) });
        await noSidewaysScroll();
        await dialog.getByRole('button', { name: 'Xong', exact: true }).click();
        await dialog.waitFor({ state: 'detached' });
        hold = false;

        // The other way in: a file from another system sends it as EXTERNAL and reads in the second step.
        await main.getByRole('button', { name: 'Import Excel', exact: true }).click();
        await dialog.getByText('Đã có file từ hệ thống khác', { exact: true }).click();
        await page.waitForTimeout(400);
        await page.screenshot({ path: resolve(shots, `1b-choose-external-${width}.png`) });
        await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
        await dialog.getByRole('heading', { name: 'Tải file lên' }).waitFor();
        await dialog.locator('input[type=file]').setInputFiles({
          name: 'he-thong-khac.xlsx',
          mimeType: XLSX,
          buffer: Buffer.from('PK-fixture'),
        });
        // The other system's file cannot be read right now: a clear way out, and the file stays chosen.
        understandingDown = true;
        await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
        await page
          .getByText(/chọn cách "Tự nhập vào file mẫu"/)
          .first()
          .waitFor();
        await dialog.getByText('he-thong-khac.xlsx', { exact: true }).waitFor();
        await page.waitForTimeout(500);
        await page.screenshot({ path: resolve(shots, `8-unavailable-${width}.png`) });
        understandingDown = false;
        await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
        await dialog.getByText('Kiểm tra trước khi nhập. Chưa có gì được lưu.').waitFor();

        // A file from another system with rows to complete offers the file of what was read, placed between the
        // summary cards and the error list; its failure shows on the preview, which stays, and can be tried again.
        await dialog.getByText(readFileText, { exact: true }).waitFor();
        const strip = dialog.getByRole('button', { name: readFileButton, exact: true });
        const box = async (locator) => locator.boundingBox();
        const cardsBox = await box(dialog.getByText('Có lỗi', { exact: true }));
        const stripBox = await box(dialog.getByText(readFileText, { exact: true }));
        const listBox = await box(dialog.getByText('Hạng phòng DLY chưa có', { exact: true }));
        expect(cardsBox.y).toBeLessThan(stripBox.y);
        expect(stripBox.y).toBeLessThan(listBox.y);
        if (width === 390) {
          // Narrow: the button wraps below the sentence instead of squeezing it.
          expect((await box(strip)).y).toBeGreaterThan(stripBox.y);
        } else {
          expect((await box(strip)).x).toBeGreaterThan(stripBox.x);
        }
        await page.waitForTimeout(500);
        await page.screenshot({ path: resolve(shots, `9-preview-gaps-${width}.png`) });
        await noSidewaysScroll();
        readFileDown = true;
        await strip.click();
        await page.getByText('Chưa tải được file đã đọc. Vui lòng thử lại.').first().waitFor();
        await dialog.getByText('Kiểm tra trước khi nhập. Chưa có gì được lưu.').waitFor();
        await dialog.getByRole('button', { name: 'Nhập 30 dòng', exact: true }).waitFor();
        await page.screenshot({ path: resolve(shots, `9b-read-file-failed-${width}.png`) });
        readFileDown = false;
        const gapsFile = page.waitForEvent('download');
        await strip.click();
        expect((await gapsFile).suggestedFilename()).toBe('stayflow-du-lieu-da-doc.xlsx');
        await noSidewaysScroll();

        // A sheet left out for a missing column is reason enough, even with no refused row; with nothing to complete
        // the offer is gone.
        const reread = async (overrides) => {
          previewOverrides = overrides;
          await dialog.getByRole('button', { name: 'Quay lại', exact: true }).click();
          await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
          await dialog.getByText('Kiểm tra trước khi nhập. Chưa có gì được lưu.').waitFor();
        };
        await reread({ error: 0, errors: [], skipped: [{ name: 'Phòng', code: 'DATA_IMPORT_SHEET_COLUMNS_MISSING' }] });
        await dialog.getByText(readFileText, { exact: true }).waitFor();
        await dialog.getByText('Bỏ qua sheet không dùng được: Phòng.').waitFor();
        await reread({ error: 0, errors: [], skipped: [] });
        expect(await dialog.getByText(readFileText).count()).toBe(0);
        previewOverrides = {};
        await reread({});
        await dialog.getByRole('button', { name: 'Quay lại', exact: true }).click();
        await dialog.getByRole('button', { name: 'Quay lại', exact: true }).click();
        await dialog.getByText('Bạn muốn nhập theo cách nào?', { exact: true }).waitFor();
        await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
        await dialog.waitFor({ state: 'detached' });
      }

      // Per viewport: the unavailable attempt, the preview, and three reads for the strip's cases.
      expect(sent.filter((entry) => entry === 'preview-external')).toHaveLength(10);
      // The rows read go back as they came (the refused one included), not the file and not only the rows to import.
      const asked = sent.filter((entry) => entry.startsWith('read-file '));
      expect(asked).toHaveLength(4);
      expect(JSON.parse(asked[0].slice('read-file '.length)).rows).toHaveLength(31);
      expect(asked[0]).toContain('"ROOM_ROOM_TYPE":"DLY"');
      expect(sent.filter((entry) => entry.startsWith('apply '))).toHaveLength(2);
      expect(sent.find((entry) => entry.startsWith('apply '))).toContain('"rows"');
      expect(errors).toEqual([]);
      expect(unanswered).toEqual([]);
      // Both refusals (understanding the file, reading the rows) are server failures. The app counts a kind once per
      // 30 s of real time, so how many reports arrive depends on how long the run took: they are all this one kind.
      await expect.poll(() => reports.length).toBeGreaterThan(0);
      expect(new Set(reports)).toEqual(new Set(['api_5xx']));
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  180000,
);
