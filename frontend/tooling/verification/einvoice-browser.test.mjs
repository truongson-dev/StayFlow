import { cleanupAll } from './cleanup.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

const ZONE = 'Asia/Ho_Chi_Minh';

/*
 * R7-console-01/03/05: the e-invoice detail at 1280 and 1440 px. A week of nights with eight-digit amounts keeps
 * every figure whole (no money cell is cut on either side, the line table never scrolls sideways) while a long
 * description wraps; the seller copied from the issuing config is shown, and a checkout draft names its creator.
 */
it.runIf(process.env.FE_EINVOICE_BROWSER_TEST === '1')(
  'Console e-invoice detail shows whole amounts, wraps descriptions and names the seller',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN' });
      const errors = [],
        unanswered = [];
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
        name: 'Accountant',
        accommodationName: null,
        roomCode: null,
        roleCodes: ['accountant'],
        permissionCodes: ['property.accommodation.read', 'einvoice.invoice.read'],
      };
      const line = (lineNo, description, unit, quantity, unitPrice, vatPercent, refType) => {
        const amount = quantity * unitPrice,
          vatAmount = vatPercent === null ? 0 : Math.round((amount * vatPercent) / 100);
        return {
          id: `line-${lineNo}`,
          lineNo,
          description,
          unit,
          quantity,
          unitPrice,
          amount,
          vatPercent,
          vatAmount,
          total: amount + vatAmount,
          refType,
          refId: `charge-${lineNo}`,
          originReservationId: 'room-1',
        };
      };
      const longRoom = 'Superior Twin City View Hướng Sông Hàn · 1203 · 28/09–05/10';
      const lines = [
        line(1, 'Deluxe Double · 203 · 28/09–05/10', 'Đêm', 7, 12_850_000, 8, 'ROOM'),
        line(2, longRoom, 'Đêm', 7, 11_850_000, 8, 'ROOM'),
        line(3, 'Phụ thu trả phòng muộn', 'Lần', 1, 925_000, 8, 'SURCHARGE'),
        line(4, 'Minibar', 'Lần', 1, 150_000, null, 'SERVICE'),
      ];
      const sum = (key) => lines.reduce((total, item) => total + item[key], 0);
      const invoice = {
        id: 'invoice',
        code: 'EIV26-0001',
        bookingId: 'booking',
        bookingCode: 'BK26-0001',
        issueMode: 'MANUAL_DRAFT',
        provider: null,
        status: 'DRAFT',
        statusSource: null,
        buyerName: '',
        buyerLegalName: null,
        buyerTaxCode: null,
        buyerAddress: null,
        buyerEmail: null,
        buyerPhone: null,
        sellerName: 'Công ty TNHH Khách sạn Sông Hàn',
        sellerTaxCode: '9900001041',
        sellerAddress: '68 Bạch Đằng, P. Hải Châu, TP. Đà Nẵng',
        sellerPhone: null,
        sellerEmail: null,
        sellerBankAccount: null,
        sellerBankName: null,
        serial: '1C26TSH',
        template: '1',
        paymentMethod: 'TM/CK',
        baseAmount: sum('amount'),
        vatPercent: 8,
        vatAmount: sum('vatAmount'),
        total: sum('total'),
        invoiceNo: null,
        lookupCode: null,
        lookupUrl: null,
        issuedAt: null,
        exportedAt: null,
        providerRefId: 'ref',
        providerExternalId: null,
        providerTransactionId: null,
        providerOutcomeUnknown: false,
        previewUrl: null,
        previewExpiresAt: null,
        reconcileAttempts: 0,
        nextReconcileAt: null,
        cancelReason: null,
        note: null,
        version: 1,
        createdBy: null,
        createdAt: now,
        updatedAt: now,
        lines,
      };
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        if (path.endsWith('/refresh')) return json({ status: 'AUTHENTICATED', ...session });
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/staff/accommodations/hotel/work-shifts/current')
          return json(staffDutyFixture(identity, now, later));
        if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
        if (path === '/api/property/accommodations/hotel/owner')
          return json({ name: 'Chủ cơ sở', email: 'owner@example.test', phone: null, active: true });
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
        if (path === '/api/einvoice/accommodations/hotel/invoices')
          return json({ items: [invoice], page: 0, size: 100, hasNext: false });
        if (path === '/api/einvoice/accommodations/hotel/invoices/summary')
          return json({ total: 1, byStatus: { DRAFT: 1 }, vatEnabled: true, vatPercent: 8 });
        unanswered.push(path);
        return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
      });
      await rememberConsoleSession(page, origin, session);
      const directory = resolve('test-results/einvoice-browser');
      await mkdir(directory, { recursive: true });

      await page.goto(`${origin}/hotel/einvoices`);
      const main = page.getByRole('main');
      await main.getByRole('button', { name: 'Thao tác cho EIV26-0001' }).click();
      await page.getByRole('menuitem', { name: 'Xem chi tiết' }).click();
      const drawer = page.getByRole('dialog');
      const table = drawer.getByRole('table', { name: 'Dòng hóa đơn', exact: true });
      await table.waitFor();

      // R7-console-03: the seller as the issuing config had it, and who drafted a checkout invoice.
      for (const text of [
        'Người bán',
        'Công ty TNHH Khách sạn Sông Hàn',
        '9900001041',
        '68 Bạch Đằng, P. Hải Châu, TP. Đà Nẵng',
        'Tự động khi trả phòng',
      ]) {
        expect(await drawer.getByText(text, { exact: true }).count(), text).toBe(1);
      }

      for (const width of [1280, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(400);
        const layout = await table.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const rows = [...element.querySelectorAll('[role="row"]')].slice(1);
          const clipped = [];
          let wrapped = false;
          for (const row of rows) {
            const cells = [...row.querySelectorAll('[role="cell"]')];
            const description = cells[0].getBoundingClientRect();
            if (description.height > 30) wrapped = true;
            for (const cell of cells.slice(1)) {
              const text = cell.querySelector('span, div') ?? cell;
              const rect = cell.getBoundingClientRect();
              const cut =
                cell.scrollWidth > cell.clientWidth + 1 ||
                text.scrollWidth > text.clientWidth + 1 ||
                rect.left < box.left - 1 ||
                rect.right > box.right + 1 ||
                cell.innerText.includes('\n');
              if (cut) clipped.push(cell.innerText);
            }
          }
          return {
            clipped,
            wrapped,
            sideways: element.scrollWidth > element.clientWidth + 1,
            quantities: rows.map((row) => row.querySelectorAll('[role="cell"]')[1].innerText),
          };
        });
        expect(layout.clipped, `${width}px`).toEqual([]);
        expect(layout.sideways, `${width}px`).toBe(false);
        expect(layout.wrapped, `${width}px`).toBe(true);
        expect(layout.quantities).toEqual(['7 Đêm', '7 Đêm', '1 Lần', '1 Lần']);
        expect(await drawer.getByText('Bảng rộng hơn khung, cuộn ngang để xem thêm cột', { exact: true }).count()).toBe(
          0,
        );
        await table.scrollIntoViewIfNeeded();
        await page.screenshot({ path: resolve(directory, `console-einvoice-detail-${width}.png`) });
      }

      expect(errors).toEqual([]);
      expect(unanswered).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);

/*
 * Saving the MISA connection closes the code dialog in the same render that announces the save. The toast layer
 * still sits in that dialog for a moment; it must wait for the page instead of breaking it.
 */
it.runIf(process.env.FE_EINVOICE_BROWSER_TEST === '1')(
  'Console MISA connection save closes the code dialog and announces the save',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN' });
      const errors = [],
        unanswered = [],
        saved = [];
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
        name: 'Accountant',
        accommodationName: null,
        roomCode: null,
        roleCodes: ['accountant'],
        permissionCodes: ['property.accommodation.read', 'einvoice.provider.manage'],
      };
      let provider = {
        provider: 'MISA',
        endpoint: 'https://developer.misa.vn/apis/itg/meinvoice',
        enabled: true,
        taxCode: '0102030405',
        username: 'misa@example.test',
        hasSecret: true,
        createdAt: now,
        updatedAt: now,
      };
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
        if (path === '/api/property/accommodations/hotel/owner')
          return json({ name: 'Chủ cơ sở', email: 'owner@example.test', phone: null, active: true });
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
        if (path === '/api/einvoice/accommodations/hotel/provider/challenge' && request.method() === 'POST')
          return json({ challengeId: 'challenge' });
        if (path === '/api/einvoice/accommodations/hotel/provider' && request.method() === 'PUT') {
          const { challengeId, code, ...input } = request.postDataJSON();
          saved.push({ challengeId, code, enabled: input.enabled });
          // A saved connection comes back with a new updatedAt, so the form remounts from the stored values.
          provider = { ...provider, enabled: input.enabled, updatedAt: new Date(Date.now() + 1000).toISOString() };
          return json(provider);
        }
        if (path === '/api/einvoice/accommodations/hotel/provider') return json(provider);
        unanswered.push(path);
        return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
      });
      await rememberConsoleSession(page, origin, session);

      await page.goto(`${origin}/hotel/einvoices`);
      const main = page.getByRole('main');
      await main.getByRole('checkbox', { name: 'Phát hành hóa đơn qua MISA', exact: true }).click();
      await main.getByRole('button', { name: 'Lưu kết nối', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: 'Gửi mã xác minh', exact: true }).click();
      // The code is six segmented boxes: typing into the first moves through the rest.
      await dialog.locator('input').first().click();
      await page.keyboard.type('123456');
      await dialog.getByRole('button', { name: 'Xác nhận', exact: true }).click();

      await page.getByText('Đã lưu kết nối MISA.', { exact: true }).waitFor();
      expect(await dialog.count()).toBe(0);
      expect(await main.getByRole('button', { name: 'Kiểm tra kết nối', exact: true }).count()).toBe(1);
      expect(saved).toEqual([{ challengeId: 'challenge', code: '123456', enabled: false }]);
      expect(errors).toEqual([]);
      expect(unanswered).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);

/*
 * MISA is settled by hand: an invoice waiting for its signature in MISA offers recording the number or cancelling,
 * never a reconcile, and the cancel reminds the operator to delete the draft in MISA first.
 */
it.runIf(process.env.FE_EINVOICE_BROWSER_TEST === '1')(
  'Console settles an invoice waiting for its MISA signature by hand',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN' });
      const errors = [],
        unanswered = [],
        cancelled = [];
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
        name: 'Accountant',
        accommodationName: null,
        roomCode: null,
        roleCodes: ['accountant'],
        permissionCodes: [
          'property.accommodation.read',
          'einvoice.invoice.read',
          'einvoice.invoice.issue',
          'einvoice.invoice.cancel',
        ],
      };
      let invoice = {
        id: 'invoice',
        code: 'EIV26-0002',
        bookingId: null,
        bookingCode: null,
        issueMode: 'PROVIDER_API',
        provider: 'MISA',
        status: 'AWAITING_SIGNATURE',
        statusSource: 'PROVIDER_API',
        buyerName: 'Nguyễn Văn A',
        buyerLegalName: null,
        buyerTaxCode: null,
        buyerAddress: null,
        buyerEmail: null,
        buyerPhone: null,
        sellerName: 'Công ty TNHH Khách sạn Sông Hàn',
        sellerTaxCode: '9900001041',
        sellerAddress: '68 Bạch Đằng, P. Hải Châu, TP. Đà Nẵng',
        sellerPhone: null,
        sellerEmail: null,
        sellerBankAccount: null,
        sellerBankName: null,
        serial: '1C26TYY',
        template: '1',
        paymentMethod: 'TM/CK',
        baseAmount: 500_000,
        vatPercent: 8,
        vatAmount: 40_000,
        total: 540_000,
        invoiceNo: null,
        lookupCode: null,
        lookupUrl: null,
        issuedAt: null,
        exportedAt: null,
        providerRefId: 'ref',
        providerExternalId: 'ref',
        providerTransactionId: null,
        providerOutcomeUnknown: false,
        previewUrl: null,
        previewExpiresAt: null,
        reconcileAttempts: 0,
        nextReconcileAt: null,
        cancelReason: null,
        note: null,
        version: 1,
        createdBy: { type: 'STAFF', id: 'staff' },
        createdAt: now,
        updatedAt: now,
        lines: [],
      };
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
        if (path === '/api/property/accommodations/hotel/owner')
          return json({ name: 'Chủ cơ sở', email: 'owner@example.test', phone: null, active: true });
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
        if (path === '/api/einvoice/accommodations/hotel/invoices/invoice/cancel' && request.method() === 'POST') {
          cancelled.push(request.postDataJSON());
          invoice = { ...invoice, status: 'CANCELLED', cancelReason: request.postDataJSON().reason, version: 2 };
          return json(invoice);
        }
        if (path === '/api/einvoice/accommodations/hotel/invoices')
          return json({ items: [invoice], page: 0, size: 100, hasNext: false });
        if (path === '/api/einvoice/accommodations/hotel/invoices/summary')
          return json({ total: 1, byStatus: { [invoice.status]: 1 }, vatEnabled: true, vatPercent: 8 });
        unanswered.push(path);
        return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
      });
      await rememberConsoleSession(page, origin, session);

      await page.goto(`${origin}/hotel/einvoices`);
      const main = page.getByRole('main');
      await main.getByRole('button', { name: 'Thao tác cho EIV26-0002' }).click();
      const items = await page.getByRole('menuitem').allInnerTexts();
      expect(items.map((item) => item.trim())).toEqual(['Xem chi tiết', 'Ghi nhận đã phát hành', 'Hủy hóa đơn']);
      await page.getByRole('menuitem', { name: 'Hủy hóa đơn' }).click();

      const dialog = page.getByRole('dialog');
      await dialog.getByText('Hủy trên MISA trước', { exact: true }).waitFor();
      await dialog.getByRole('textbox', { name: 'Lý do hủy' }).fill('Đã xóa bản nháp trên MISA');
      // D1: Cancel is enabled before the MISA confirmation; a press asks for it and cancels nothing.
      await dialog.getByRole('button', { name: 'Hủy hóa đơn', exact: true }).click();
      await dialog.getByText('Đánh dấu xác nhận sau khi đã đối soát và xử lý trên MISA.', { exact: true }).waitFor();
      expect(cancelled).toEqual([]);
      await dialog.locator('#invoice-cancel-confirmation').click();
      await dialog.getByRole('button', { name: 'Hủy hóa đơn', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      expect(cancelled).toEqual([{ reason: 'Đã xóa bản nháp trên MISA' }]);
      expect(errors).toEqual([]);
      expect(unanswered).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);
