import { cleanupAll } from './cleanup.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

const ZONE = 'Asia/Ho_Chi_Minh';
const isoDay = (epoch) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(epoch);
const shift = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

/** One hotel staff session holding [permissionCodes]; `later` is when it expires. */
const staffAccess = (permissionCodes) => {
  const now = new Date().toISOString(),
    later = new Date(Date.now() + 172800000).toISOString();
  return {
    now,
    later,
    session: {
      status: 'AUTHENTICATED',
      accessToken: 'fixture-access',
      refreshToken: 'fixture-refresh',
      tokenType: 'Bearer',
      serverTime: now,
      expiresAt: later,
    },
    identity: {
      type: 'STAFF',
      id: 'staff',
      accommodationId: 'hotel',
      email: 'fixture@example.test',
      name: 'Manager',
      accommodationName: null,
      roleCodes: ['accountant'],
      roomCode: null,
      permissionCodes,
    },
  };
};

/** What every hotel page asks on load: session, duty, access and the hotel itself; null for any other path. */
const answerHotelShell = (path, json, { now, later, session, identity }) => {
  if (path.endsWith('/refresh')) return json({ status: 'AUTHENTICATED', ...session });
  if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
  if (path === '/api/authentication/me') return json(identity);
  if (path === '/api/staff/accommodations/hotel/work-shifts/current')
    return json(staffDutyFixture(identity, now, later));
  if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
  if (path === '/api/property/accommodations/hotel/owner')
    return json({ name: 'Trần Thị Hạnh', email: 'owner@example.test', phone: null, active: true });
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
  return null;
};

// Only the table frame precedes its first header. Extra wrapper padding, an empty row or a reserved scrollbar
// strip must still fail this check; the surrounding list is an unboxed workspace.
const tableHeaderInset = (element) => {
  const card = element.closest('section');
  const cardStyle = globalThis.getComputedStyle(card);
  const cardTop = card.getBoundingClientRect().top;
  let frameBorders = 0;
  for (let frame = element; frame && frame !== card; frame = frame.parentElement) {
    frameBorders += parseFloat(globalThis.getComputedStyle(frame).borderTopWidth) || 0;
  }
  return {
    actual: element.querySelector('[role="row"]').getBoundingClientRect().top - cardTop,
    expected: parseFloat(cardStyle.paddingTop) + parseFloat(cardStyle.borderTopWidth) + frameBorders,
  };
};

/*
 * R7-console-04/R7-16/R7-console-08: Thu chi and Kho at 1280 and 1440 px. Ca thu ngân reads opening → closing in one
 * Thời gian column and fits its card, so Thực đếm and Chênh lệch are in view without sideways scrolling; an open
 * shift ends in its state. The Sổ quỹ header follows the shared card inset without an extra empty strip, and a long
 * supplier name wraps to a second line instead of being cut.
 */
it.runIf(process.env.FE_FINANCE_BROWSER_TEST === '1')(
  'Console cash shifts fit the card, the cash book has no empty strip and supplier names wrap',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN' });
      const errors = [],
        unanswered = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const access = staffAccess([
        'property.accommodation.read',
        'finance.cash_entry.read',
        'finance.cash_shift.read',
        'inventory.supplier.read',
      ]);
      const { now, session } = access;
      const today = isoDay(Date.now());
      const accountingDate = shift(today, -1);
      const cashRanges = [];
      const actor = { type: 'STAFF', id: 'staff' };
      // Six closed shifts with eight-digit drawers, as the audit's Sông Hàn data, and one still open past its day.
      const closed = Array.from({ length: 6 }, (_, index) => {
        const day = shift(today, -index - 2);
        return {
          id: `closed-${index}`,
          businessDate: day,
          sequence: 1,
          modeAtOpen: 'DAILY',
          status: 'CLOSED',
          openingCash: 2_000_000,
          cashIn: 13_073_500,
          cashOut: 380_000,
          entryCount: 12,
          expectedCash: 15_073_500,
          countedCash: 15_073_500,
          variance: index === 0 ? -150_000 : 0,
          countedDenominations: null,
          closeMethod: 'MANUAL',
          openNote: null,
          handoverNote: null,
          openedBy: actor,
          closedBy: actor,
          openedAt: `${day}T07:38:00+07:00`,
          closedAt: `${day}T21:05:00+07:00`,
          overdue: false,
        };
      });
      const open = {
        ...closed[0],
        id: 'open',
        businessDate: shift(today, -1),
        status: 'OPEN',
        countedCash: null,
        variance: null,
        closeMethod: null,
        closedBy: null,
        openedAt: `${shift(today, -1)}T07:30:00+07:00`,
        closedAt: null,
        overdue: true,
      };
      const entries = Array.from({ length: 4 }, (_, index) => ({
        id: `entry-${index}`,
        shiftId: null,
        businessDate: today,
        direction: 'IN',
        group: 'ROOM_PAYMENT',
        amount: 1_684_000,
        method: 'CASH',
        refType: null,
        refId: null,
        originReservationId: 'room-1',
        note: `BK26-002${index}`,
        status: 'POSTED',
        voidReason: null,
        voidedAt: null,
        voidedBy: null,
        voidOfId: null,
        createdBy: actor,
        createdAt: now,
      }));
      // A utility bill paid by transfer and written by the Owner, and a cancelled receipt.
      entries.push(
        {
          ...entries[0],
          id: 'entry-owner',
          direction: 'OUT',
          group: 'UTILITY',
          amount: 500_000,
          method: 'BANK_TRANSFER',
          note: 'Tiền điện tháng này',
          createdBy: { type: 'OWNER', id: 'owner' },
          createdAt: new Date(Date.parse(now) - 60_000).toISOString(),
        },
        {
          ...entries[0],
          id: 'entry-void',
          status: 'VOID',
          voidReason: 'Ghi nhầm',
          note: 'BK26-0099',
          createdAt: new Date(Date.parse(now) - 120_000).toISOString(),
        },
      );
      const supplier = (code, name) => ({
        id: code,
        code,
        name,
        phone: '02363900102',
        email: null,
        taxCode: '9900001034',
        address: null,
        note: null,
        isActive: true,
        payable: 3_754_000,
        createdAt: now,
        updatedAt: now,
      });
      const longSupplier = 'Công ty TNHH Thực phẩm Ngũ Hành Sơn và Dịch vụ Thương mại Đồ uống Miền Trung';
      await page.route('**/api/**', async (route) => {
        const url = new URL(route.request().url());
        const path = url.pathname;
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        const paged = (items) => json({ items, page: 0, size: 100, hasNext: false });
        const shell = answerHotelShell(path, json, access);
        if (shell) return shell;
        if (path === '/api/finance/accommodations/hotel/cash-shifts') return paged([open, ...closed]);
        if (path === '/api/finance/accommodations/hotel/cash-shifts/current')
          return json({ mode: 'DAILY', businessDate: accountingDate, shift: open });
        if (path === '/api/finance/accommodations/hotel/cash-entries') {
          cashRanges.push({ from: url.searchParams.get('from'), to: url.searchParams.get('to') });
          return paged(entries);
        }
        if (path === '/api/finance/accommodations/hotel/cash-entries/business-date')
          return json({ businessDate: accountingDate });
        if (path === '/api/finance/accommodations/hotel/cash-entries/summary')
          return json({
            totalIn: 6_736_000,
            totalOut: 500_000,
            net: 6_236_000,
            byGroup: [
              { group: 'ROOM_PAYMENT', direction: 'IN', amount: 6_736_000 },
              { group: 'UTILITY', direction: 'OUT', amount: 500_000 },
            ],
            byMethod: [
              { method: 'CASH', direction: 'IN', amount: 6_736_000 },
              { method: 'BANK_TRANSFER', direction: 'OUT', amount: 500_000 },
            ],
          });
        if (path === '/api/inventory/accommodations/hotel/suppliers')
          return paged([supplier('NCC26-0002', longSupplier), supplier('NCC26-0001', 'Công ty TNHH Đồ uống')]);
        unanswered.push(path);
        return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
      });
      await rememberConsoleSession(page, origin, session);
      const directory = resolve('test-results/finance-browser');
      await mkdir(directory, { recursive: true });
      const main = page.getByRole('main');

      // R7-16: the shared table frame is the only space before the entries header.
      await page.goto(`${origin}/hotel/finance`);
      const book = main.getByRole('table', { name: 'Sổ quỹ', exact: true });
      // The table mounts only after session hydration, accounting date and entries have loaded.
      // Wait for that UI state before asserting the captured request, not a short independent poll.
      await book.waitFor();
      expect(cashRanges.length).toBeGreaterThan(0);
      expect(cashRanges[0]).toEqual({ from: `${accountingDate.slice(0, 7)}-01`, to: accountingDate });
      const bookInset = await book.evaluate(tableHeaderInset);
      expect(Math.abs(bookInset.actual - bookInset.expected)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: resolve(directory, 'console-cash-book-1280.png') });

      // Flat tables reserve extra outer padding. Dates must still fit on one line at the desktop minimum.
      await page.setViewportSize({ width: 1024, height: 800 });
      await expect
        .poll(() =>
          book.evaluate((table) => {
            const cells = [...table.querySelectorAll('[role="row"]')]
              .slice(1)
              .map((row) => row.querySelector('[role="cell"]'));
            return (
              cells.length > 0 &&
              cells.every((cell) => {
                const walker = cell.ownerDocument.createTreeWalker(cell, globalThis.NodeFilter.SHOW_TEXT);
                const lines = new Set();
                let node;
                while ((node = walker.nextNode())) {
                  if (!node.textContent.trim()) continue;
                  const range = cell.ownerDocument.createRange();
                  range.selectNodeContents(node);
                  for (const rect of range.getClientRects()) {
                    if (rect.width > 0) lines.add(Math.round(rect.top));
                  }
                }
                return lines.size === 1 && cell.scrollWidth <= cell.clientWidth + 1;
              })
            );
          }),
        )
        .toBe(true);
      await page.screenshot({ path: resolve(directory, 'console-cash-book-1024.png') });
      await page.setViewportSize({ width: 1280, height: 800 });

      // Sổ quỹ reads in plain words: three cards, one grey line per payment method, and the item/amount/method/person
      // columns. There is no group filter, no business-day line and no breakdown; a voided line is muted and marked.
      await page.setViewportSize({ width: 1440, height: 900 });
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(400);
        for (const name of ['Tổng thu', 'Tổng chi', 'Còn lại']) {
          await main.getByText(name, { exact: true }).first().waitFor();
        }
        await main.getByText(/^Tiền mặt 6\.736\.000.* · Chuyển khoản .*500\.000/).waitFor();
        expect(await main.getByText('Tổng hợp theo nhóm', { exact: true }).count()).toBe(0);
        expect(await main.getByText('Ngày kinh doanh đang mở', { exact: false }).count()).toBe(0);
        expect(await main.getByRole('combobox', { name: 'Nhóm', exact: true }).count()).toBe(0);
        expect(await main.getByRole('columnheader', { name: 'Trạng thái', exact: true }).count()).toBe(0);
        expect(
          (await book.getByRole('columnheader').allTextContents()).map((text) => text.trim()).filter(Boolean),
        ).toEqual(expect.arrayContaining(['Ngày', 'Khoản', 'Số tiền', 'Cách trả', 'Người ghi']));
        // The document code sits under the item, the sign in front of the amount, the Owner by real name.
        await book.getByText('BK26-0020', { exact: true }).first().waitFor();
        await book
          .getByText(/^\+1\.684\.000/)
          .first()
          .waitFor();
        await book
          .getByText(/^−500\.000/)
          .first()
          .waitFor();
        await book.getByText('Trần Thị Hạnh', { exact: true }).first().waitFor();
        await book.getByText('Đã hủy', { exact: true }).first().waitFor();
        const overflow = await page.evaluate(() => {
          const root = globalThis.document.documentElement;
          return root.scrollWidth > root.clientWidth + 1;
        });
        expect(overflow, `sideways scroll at ${width}`).toBe(false);
        await page.screenshot({ path: resolve(directory, `console-cash-book-plain-${width}.png`) });
      }
      await page.setViewportSize({ width: 1280, height: 800 });

      // Ca thu ngân: the open shift leads in a card (Đầu ca + Thu − Chi = Phải có trong két), the history below reads
      // date, shift, person, expected, counted and a Khớp / Thiếu / Thừa pill. It fits its card at 1280, 1440 and 390.
      await main.getByRole('tab', { name: 'Ca thu ngân', exact: true }).click();
      const shifts = main.getByRole('table', { name: 'Ca thu ngân', exact: true });
      await shifts.waitFor();
      const current = main.getByRole('region', { name: 'Ca đang mở', exact: true });
      await current.waitFor();
      for (const width of [1280, 1440, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(400);
        const layout = await shifts.evaluate((element) => {
          const card = element.closest('section').getBoundingClientRect();
          const headers = [...element.querySelectorAll('[role="columnheader"]')];
          const inView = (box) => box.left >= card.left - 1 && box.right <= card.right + 1;
          const rows = [...element.querySelectorAll('[role="row"]')].slice(1);
          const document = element.ownerDocument.documentElement;
          return {
            headers: headers.map((header) => header.textContent),
            overflowing: element.scrollWidth > element.clientWidth + 1,
            inCard: headers.every((header) => inView(header.getBoundingClientRect())),
            sideways: document.scrollWidth > document.clientWidth,
            dates: rows.map((row) => row.querySelector('[role="cell"]').innerText.replace(/\s+/g, ' ')),
            variances: rows.map((row) => [...row.querySelectorAll('[role="cell"]')].at(-1).innerText.trim()),
          };
        });
        expect(layout.headers).toEqual(['Ngày', 'Ca', 'Người', 'Phải có', 'Đếm được', 'Lệch']);
        expect(layout.sideways, JSON.stringify(layout)).toBe(false);
        if (width >= 1280) {
          expect(layout.overflowing, JSON.stringify(layout)).toBe(false);
          expect(layout.inCard).toBe(true);
          const shiftInset = await shifts.evaluate(tableHeaderInset);
          expect(Math.abs(shiftInset.actual - shiftInset.expected)).toBeLessThanOrEqual(1);
        }
        for (const date of layout.dates) expect(date).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
        // The open shift is past its day; the first closed one is short, the others match.
        expect(layout.variances[0]).toBe('Quá ngày');
        expect(layout.variances[1]).toMatch(/^Thiếu 150\.000/);
        expect(layout.variances[2]).toBe('Khớp');
        await expect.poll(() => current.getByText('Phải có trong két', { exact: true }).count()).toBe(1);
        await expect.poll(() => current.getByText(/^Ca 1 · .* · mở lúc 07:30$/).count()).toBe(1);
        await page.screenshot({ path: resolve(directory, `console-cash-shifts-plain-${width}.png`) });
      }
      await page.setViewportSize({ width: 1280, height: 800 });

      // R7-console-08: a long supplier name wraps to a second line instead of ending in "…".
      await page.goto(`${origin}/hotel/inventory`);
      const name = main.getByText(longSupplier, { exact: true });
      await name.waitFor();
      const lines = await name.evaluate((element) => {
        const style = globalThis.getComputedStyle(element);
        return Math.round(element.getBoundingClientRect().height / Number.parseFloat(style.lineHeight));
      });
      expect(lines).toBe(2);
      await page.screenshot({ path: resolve(directory, 'console-suppliers-1440.png') });

      expect(errors).toEqual([]);
      expect(unanswered).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);

/*
 * A debt keeps its own optional contact (owner decision 2026-11-01). The list shows it under the party; the editor
 * groups it under "Thông tin liên lạc"; picking a supplier on a payable fills the empty phone and email, never wipes
 * what was typed and never fills the person; a bad email is refused on Lưu without sending anything; an edit sends
 * every contact part (an emptied one clears the stored value). Checked at 1280 and 390 px.
 */
it.runIf(process.env.FE_FINANCE_BROWSER_TEST === '1')(
  'Console debts show and edit their contact and a payable fills it from the supplier without wiping typed values',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN' });
      const errors = [],
        unanswered = [],
        posted = [],
        patched = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const access = staffAccess([
        'property.accommodation.read',
        'finance.debt.read',
        'finance.debt.create',
        'finance.debt.update',
        'inventory.supplier.read',
      ]);
      const { now, session } = access;
      const debt = (change) => ({
        id: 'debt',
        code: 'CN26-0012',
        kind: 'AR',
        supplierId: null,
        bookingId: null,
        sourceType: null,
        sourceId: null,
        partyName: 'Công ty TNHH Du lịch ABC',
        contactName: null,
        contactPhone: null,
        contactEmail: null,
        total: 5_000_000,
        settled: 0,
        remaining: 5_000_000,
        dueDate: null,
        status: 'OPEN',
        agingBucket: 'current',
        note: null,
        version: 0,
        createdAt: now,
        updatedAt: now,
        ...change,
      });
      const receivable = debt({
        contactName: 'Chị Lan',
        contactPhone: '0905123456',
        contactEmail: 'ketoan@abc.vn',
        dueDate: '2026-11-30',
      });
      const document = debt({
        id: 'document',
        code: 'CN26-0013',
        partyName: 'Khách đoàn Biển Xanh',
        sourceType: 'FOLIO_PAYMENT',
        sourceId: 'payment',
        note: 'BK26-0007',
      });
      const payable = debt({ id: 'payable', code: 'CN26-0014', kind: 'AP', partyName: 'Nhà cung cấp cũ' });
      const supplier = (code, name, phone, email) => ({
        id: code,
        code,
        name,
        phone,
        email,
        taxCode: null,
        address: null,
        note: null,
        isActive: true,
        payable: 0,
        createdAt: now,
        updatedAt: now,
      });
      await page.route('**/api/**', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname;
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        const paged = (items) => json({ items, page: 0, size: 100, hasNext: false });
        const shell = answerHotelShell(path, json, access);
        if (shell) return shell;
        const debts = '/api/finance/accommodations/hotel/debts';
        if (path === debts && request.method() === 'GET')
          return paged(url.searchParams.get('kind') === 'AP' ? [payable] : [receivable, document]);
        if (path === `${debts}/summary`) return json({ asOf: isoDay(Date.now()), items: [] });
        if (path === debts && request.method() === 'POST') {
          const body = request.postDataJSON();
          posted.push(body);
          return json(debt({ ...body, id: 'created', code: 'CN26-0015', version: 0 }), 201);
        }
        if (path.startsWith(`${debts}/`) && request.method() === 'PATCH') {
          const body = request.postDataJSON();
          patched.push(body);
          return json({ ...receivable, version: 1 });
        }
        if (path === '/api/inventory/accommodations/hotel/suppliers')
          return paged([
            supplier('NCC26-0001', 'Công ty TNHH Đồ uống', '0905 111 111', 'dothi@douong.vn'),
            supplier('NCC26-0002', 'Công ty Thực phẩm', '0905 222 222', null),
          ]);
        unanswered.push(path);
        return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
      });
      await rememberConsoleSession(page, origin, session);
      const directory = resolve('test-results/finance-browser');
      await mkdir(directory, { recursive: true });
      const main = page.getByRole('main');
      const overflow = () =>
        page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

      // The list shows whom to call under the party: person and grouped phone; a document-opened debt has none.
      await page.goto(`${origin}/hotel/finance`);
      const list = main.getByRole('table', { name: 'Phải thu', exact: true });
      await list.waitFor();
      const row = list.getByRole('row').filter({ hasText: 'CN26-0012' });
      await row.getByText('Chị Lan · 0905 123 456', { exact: true }).waitFor();
      expect(await row.innerText()).not.toContain('ketoan@abc.vn');
      const documentRow = list.getByRole('row').filter({ hasText: 'CN26-0013' });
      expect(await documentRow.innerText()).toContain('Từ hóa đơn lưu trú · BK26-0007');
      expect(await documentRow.innerText()).not.toContain('·  ·');
      await page.screenshot({ path: resolve(directory, 'console-debt-list-1280.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${origin}/hotel/finance`);
      await row.getByText('Chị Lan · 0905 123 456', { exact: true }).waitFor();
      await row.scrollIntoViewIfNeeded();
      expect(await overflow()).toBe(false);
      await page.screenshot({ path: resolve(directory, 'console-debt-list-390.png') });
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(`${origin}/hotel/finance`);
      await row.getByText('Chị Lan · 0905 123 456', { exact: true }).waitFor();

      // A new receivable: the contact group sits between the party and the total, all optional.
      const dialog = page.locator('dialog[data-mode="drawer"]');
      await main.getByRole('button', { name: 'Thêm khoản phải thu', exact: true }).click();
      await dialog.getByRole('heading', { name: 'Thông tin liên lạc', exact: true }).waitFor();
      await dialog.getByText('Không bắt buộc. Lưu để biết gọi cho ai khi đến hạn.', { exact: true }).waitFor();
      const box = (name) => dialog.getByRole('textbox', { name, exact: true });
      const phoneBox = await box('Số điện thoại').boundingBox();
      const emailBox = await box('Email').boundingBox();
      const totalBox = await box('Tổng tiền (VND)').boundingBox();
      const personBox = await box('Người liên hệ').boundingBox();
      expect(Math.abs(phoneBox.y - emailBox.y)).toBeLessThanOrEqual(1);
      expect(phoneBox.x + phoneBox.width).toBeLessThanOrEqual(emailBox.x);
      expect(personBox.width).toBeGreaterThan(phoneBox.width * 1.8);
      expect(totalBox.y).toBeGreaterThan(phoneBox.y);
      await page.screenshot({ path: resolve(directory, 'console-debt-form-empty-1280.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await box('Người liên hệ').scrollIntoViewIfNeeded();
      expect(await overflow()).toBe(false);
      const narrowPhone = await box('Số điện thoại').boundingBox();
      const narrowEmail = await box('Email').boundingBox();
      expect(narrowEmail.y).toBeGreaterThan(narrowPhone.y);
      await page.screenshot({ path: resolve(directory, 'console-debt-form-empty-390.png') });
      await page.setViewportSize({ width: 1280, height: 900 });

      // Lưu with a bad email is refused on the field and sends nothing; the button was never locked.
      await box('Khách hàng').fill('Công ty Biển Xanh');
      await box('Tổng tiền (VND)').fill('2000000');
      await box('Email').fill('khong-phai-email');
      await dialog.getByRole('button', { name: 'Lưu', exact: true }).click();
      await dialog.getByText('Nhập email hợp lệ, ví dụ ten@congty.vn.', { exact: true }).waitFor();
      await expect.poll(() => box('Email').evaluate((node) => node === node.ownerDocument.activeElement)).toBe(true);
      expect(posted).toEqual([]);
      await box('Email').fill(' ketoan@bienxanh.vn ');
      await box('Người liên hệ').fill(' Anh Minh ');
      await dialog.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect.poll(() => posted.length).toBe(1);
      expect(posted[0]).toEqual({
        kind: 'AR',
        partyName: 'Công ty Biển Xanh',
        total: 2000000,
        contactName: 'Anh Minh',
        contactEmail: 'ketoan@bienxanh.vn',
      });
      await dialog.waitFor({ state: 'detached' });

      // A payable: the supplier fills the empty phone and email, not the person; typed values survive a new choice.
      await main.getByRole('tab', { name: 'Phải trả', exact: true }).click();
      await main.getByRole('button', { name: 'Thêm khoản phải trả', exact: true }).click();
      await box('Người liên hệ').fill('Anh Minh');
      await dialog.getByRole('combobox', { name: 'Nhà cung cấp', exact: true }).click();
      await page.getByRole('option', { name: 'Công ty TNHH Đồ uống', exact: true }).click();
      await expect.poll(() => box('Số điện thoại').inputValue()).toBe('0905 111 111');
      expect(await box('Email').inputValue()).toBe('dothi@douong.vn');
      expect(await box('Người liên hệ').inputValue()).toBe('Anh Minh');
      await page.setViewportSize({ width: 390, height: 844 });
      await dialog.getByRole('combobox', { name: 'Nhà cung cấp', exact: true }).scrollIntoViewIfNeeded();
      expect(await overflow()).toBe(false);
      await page.screenshot({ path: resolve(directory, 'console-debt-form-supplier-390.png') });
      await page.setViewportSize({ width: 1280, height: 900 });
      await box('Số điện thoại').fill('0911 000 000');
      await dialog.getByRole('combobox', { name: 'Nhà cung cấp', exact: true }).click();
      await page.getByRole('option', { name: 'Công ty Thực phẩm', exact: true }).click();
      await expect.poll(() => box('Đối tác').inputValue()).toBe('Công ty Thực phẩm');
      expect(await box('Số điện thoại').inputValue()).toBe('0911 000 000');
      expect(await box('Email').inputValue()).toBe('');
      expect(await box('Người liên hệ').inputValue()).toBe('Anh Minh');
      await page.screenshot({ path: resolve(directory, 'console-debt-form-supplier-1280.png') });
      await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Bỏ thông tin chưa lưu và đóng?', exact: true })
        .getByRole('button', { name: 'Bỏ bản nháp', exact: true })
        .click();
      await dialog.waitFor({ state: 'detached' });

      // An edit starts from the stored contact; an emptied part is sent as null so it is cleared.
      await main.getByRole('tab', { name: 'Phải thu', exact: true }).click();
      // The closing dialog hands its focus back and the tab refetches: either can shut a menu opened at that moment.
      const editDebt = page.getByRole('menuitem', { name: 'Sửa công nợ', exact: true });
      await expect
        .poll(async () => {
          if (!(await editDebt.isVisible())) {
            await row.getByRole('button', { name: 'Thao tác cho CN26-0012', exact: true }).click();
          }
          return editDebt.isVisible();
        })
        .toBe(true);
      await editDebt.click();
      expect(await box('Người liên hệ').inputValue()).toBe('Chị Lan');
      expect(await box('Số điện thoại').inputValue()).toBe('0905123456');
      expect(await box('Email').inputValue()).toBe('ketoan@abc.vn');
      // The due date keeps its whole width (the "Bỏ hạn" button sits under it) and stays level with the total.
      const dueBox = await dialog.getByRole('button', { name: /Hạn thanh toán/ }).boundingBox();
      const clear = await dialog.getByRole('button', { name: 'Bỏ hạn', exact: true }).boundingBox();
      expect(clear.y).toBeGreaterThanOrEqual(dueBox.y + dueBox.height);
      expect(clear.x + clear.width).toBeLessThanOrEqual(dueBox.x + dueBox.width);
      await page.screenshot({ path: resolve(directory, 'console-debt-form-edit-1280.png') });
      await box('Số điện thoại').fill('');
      await box('Người liên hệ').fill('Chị Lan Anh');
      await dialog.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect.poll(() => patched.length).toBe(1);
      expect(patched[0]).toMatchObject({
        version: 0,
        contactName: 'Chị Lan Anh',
        contactPhone: null,
        contactEmail: 'ketoan@abc.vn',
      });
      await dialog.waitFor({ state: 'detached' });

      expect(errors).toEqual([]);
      expect(unanswered).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);
