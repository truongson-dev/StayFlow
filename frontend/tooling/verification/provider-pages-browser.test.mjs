import { cleanupAll } from './cleanup.mjs';
import { Buffer } from 'node:buffer';
import { chooseSearchFilter, openSearchFilters } from './search-filter-browser.mjs';
import { chromium } from 'playwright';
import { afterEach, beforeEach, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { answerClientReport } from './client-reports.mjs';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { OPEN_TICKET_COUNT_PATH, openTicketCountFixture } from './support-ticket-count-fixture.mjs';

/*
 * R6-web-07/08/09/11: the Agency and Admin pages at 1280 and 1440 px share the hotel visual system. No account,
 * Agency, Owner or hotel id is on screen, no table header or cell is cut, the page never scrolls sideways, the
 * breadcrumb starts at "Đối tác" / "Quản trị", the client drawer opens on its details (560 px) and "Sửa" swaps it
 * for the 480 px form, the create page has one title, and Support tickets read `TK<YY>-<NNNN>`.
 */
const now = new Date().toISOString();
const later = new Date(Date.now() + 172800000).toISOString();
const session = {
  status: 'AUTHENTICATED',
  accessToken: 'fixture-access',
  refreshToken: 'fixture-refresh',
  tokenType: 'Bearer',
  serverTime: now,
  expiresAt: later,
  // Agency and Admin sign-ins open no work shift.
};
// Ids a reader must never see; every one of them is a value the fixture serves.
const ids = ['fx-agency-a', 'fx-agency-b', 'fx-admin', 'fx-acc-agency-a', 'fx-acc-admin', 'fx-hotel-a', 'fx-owner-a'];
const agencies = [
  ['fx-agency-a', 'Đối tác Mộc Lam', 'moclam.partner@example.test', '0905123456'],
  ['fx-agency-b', 'Công ty Lữ hành Biển Xanh', 'bienxanh.operations@example.test', null],
].map(([id, name, email, phone]) => ({ id, name, email, phone, active: true, createdAt: now, updatedAt: now }));
const hotel = (id, name, code, agencyId, owner) => ({
  id,
  ownerId: 'fx-owner-a',
  agencyId,
  name,
  code,
  type: 'hotel',
  address: '12 Trần Phú, Hải Châu, Đà Nẵng',
  // R7-10: stored as typed; every screen reads it grouped.
  hotline: '02363888999',
  email: 'reservations@example.test',
  status: 'active',
  deletedAt: null,
  timeZone: 'Asia/Ho_Chi_Minh',
  pmsProfileId: 'StayFlow',
  owner,
  createdAt: now,
  updatedAt: now,
});
const hotels = [
  hotel('fx-hotel-a', 'Khách sạn Hoàng Gia Riverside', 'HGR-DN01', 'fx-agency-a', {
    name: 'Nguyễn Thị Phương Anh',
    email: 'phuonganh.owner@example.test',
    active: true,
    phone: '0912345678',
  }),
  hotel('fx-hotel-b', 'Mộc Lam Boutique', 'MLB-HN02', 'fx-agency-b', {
    name: 'Trần Văn Bình',
    email: 'binh.owner@example.test',
    active: true,
    phone: null,
  }),
];
const ticket = (id, code, accommodationId, agencyId, content) => ({
  id,
  code,
  accommodationId,
  agencyId,
  senderType: accommodationId ? 'OWNER' : 'AGENCY',
  senderId: accommodationId ? 'fx-owner-a' : 'fx-agency-a',
  senderName: accommodationId ? 'Nguyễn Phương Anh' : 'Đối tác Mộc Lam',
  senderEmail: 'requester@example.test',
  senderPhone: '0901234567',
  category: accommodationId ? 'USAGE' : 'SUPPORT',
  content,
  status: 'OPEN',
  handlingParty: accommodationId ? 'AGENCY' : 'ADMIN',
  createdAt: now,
  updatedAt: now,
});
const tickets = [
  ticket(
    'fx-ticket-1',
    'TK26-0001',
    'fx-hotel-a',
    'fx-agency-a',
    'Không in được hóa đơn VAT ở quầy lễ tân\nNội dung chi tiết chỉ hiển thị trong hội thoại.',
  ),
  ticket('fx-ticket-2', 'TK26-0002', 'fx-hotel-a', 'fx-agency-a', 'Cần hướng dẫn cấu hình phụ thu trả phòng muộn'),
];
const accounts = [
  ['fx-acc-agency-a', 'fx-agency-a', 'AGENCY', 'moclam.partner@example.test', 'Đối tác Mộc Lam'],
  ['fx-acc-admin', 'fx-admin', 'ADMIN', 'platform.admin@example.test', 'Hoàng Đức Duy'],
  ['agency:fx-person-care', 'fx-person-care', 'AGENCY', 'care@example.test', 'Lê Ngọc Mai'],
].map(([accountId, identityId, type, email, name]) => ({
  accountId,
  identityId,
  type,
  email,
  name,
  active: true,
  revision: 2,
  permissionCodes: type === 'AGENCY' ? ['admin.client.read', 'admin.client.update', 'admin.ticket.read'] : [],
}));
const page = (items) => ({ items, page: 0, size: 100, hasNext: false });

const trialPage = (items) => ({
  ...page(items),
  total: items.length,
  statusCounts: {
    OPEN: items.filter((r) => r.status === 'OPEN').length,
    CLAIMED: items.filter((r) => r.status === 'CLAIMED').length,
    COMPLETED: items.filter((r) => r.status === 'COMPLETED').length,
    CANCELLED: items.filter((r) => r.status === 'CANCELLED').length,
  },
});

// What the app counted of its own failures in the running test; a test that provokes one says which kinds to expect.
const reports = [];
let expectedReports = [];
const expectReports = (...kinds) => {
  expectedReports = kinds;
};
beforeEach(() => {
  reports.length = 0;
  expectedReports = [];
});
afterEach(async () => {
  await expect.poll(() => [...new Set(reports)], { message: 'Failures the app counted' }).toEqual(expectedReports);
});

async function serve(route, identity, access, unanswered, state = {}) {
  if (await answerClientReport(route, reports)) return;
  const path = new URL(route.request().url()).pathname;
  const json = (data, status = 200) => route.fulfill({ status, json: data });
  if (path === '/api/support/tickets' || path === '/api/support/agency-tickets')
    state.ticketReads = (state.ticketReads ?? 0) + 1;
  if (state.failTickets && (path === '/api/support/tickets' || path === '/api/support/agency-tickets'))
    return json({ code: 'INTERNAL_ERROR', message: 'fixture failure' }, 500);
  if (state.emptyTrials && path === '/api/support/trial-requests')
    return json({ ...page([]), total: 0, statusCounts: { OPEN: 0, CLAIMED: 0, COMPLETED: 0, CANCELLED: 0 } });
  if (path.endsWith('/refresh')) return json(session);
  if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
  if (path === '/api/authentication/me') return json(identity);
  if (identity.type === 'OWNER' && path === '/api/authorization/accommodations/fx-hotel-a/me')
    return json({
      type: 'OWNER',
      id: identity.id,
      accommodationId: 'fx-hotel-a',
      revision: null,
      roleCodes: [],
      permissionCodes: [],
      delegatablePermissionCodes: [],
    });
  if (path === '/api/authentication/owners/fx-owner-a/status') return json({ ownerId: 'fx-owner-a', active: true });
  if (path === '/api/authorization/admin/me') return json(access);
  if (path === '/api/agency/workspace' && identity.type === 'AGENCY')
    return json({
      organizationId: identity.id,
      name: identity.name,
      currentMembershipId: 'fx-membership',
      canManage: access.permissionCodes.includes('admin.access.update'),
      canAssign: access.permissionCodes.includes('admin.client.assign'),
      members: [
        {
          id: 'fx-membership',
          accountId: identity.id,
          name: identity.name,
          email: identity.email,
          administrator: true,
          role: 'ADMINISTRATOR',
          active: true,
          joinedAt: now,
          phone: null,
          updatedAt: now,
        },
      ],
    });
  if (path === '/api/agency/workspace/assignments' && identity.type === 'AGENCY' && route.request().method() === 'GET')
    return json([]);
  if (path === '/api/subscriptions/entitlements' && route.request().method() === 'GET') return json([]);
  if (path === '/api/agency/organizations') return json(page(agencies));
  if (path === '/api/agency/organizations/fx-agency-a/members')
    return json([
      {
        id: 'fx-membership-care',
        accountId: 'fx-person-care',
        name: 'Lê Ngọc Mai',
        email: 'care@example.test',
        administrator: false,
        role: 'CUSTOMER_CARE',
        active: true,
        joinedAt: now,
        phone: null,
        updatedAt: now,
      },
    ]);
  if (path.startsWith('/api/agency/organizations/'))
    return json(agencies.find((a) => path.endsWith('/' + a.id)) ?? agencies[0]);
  if (path === '/api/property/accommodations') return json(page(hotels));
  if (path === '/api/support/tickets' || path === '/api/support/agency-tickets') return json(page(tickets));
  if (path === '/api/support/accommodations/fx-hotel-a/tickets/fx-ticket-1') return json(tickets[0]);
  if (path === '/api/support/accommodations/fx-hotel-a/tickets/fx-ticket-2') return json(tickets[1]);
  if (path === '/api/support/accommodations/fx-hotel-a/tickets/fx-ticket-2/messages') return json(page([]));
  if (path.startsWith('/api/support/accommodations/fx-hotel-a/tickets/fx-ticket-2/attachments')) return json([]);
  if (
    path === '/api/support/accommodations/fx-hotel-a/tickets/fx-ticket-1/messages' &&
    new URL(route.request().url()).searchParams.get('internal') === 'true'
  )
    return json(
      page([
        {
          id: 'fx-private-note',
          ticketId: 'fx-ticket-1',
          senderType: 'AGENCY',
          senderId: 'fx-agency-a',
          senderName: 'Nguyễn Hương',
          internal: true,
          content: 'Ghi chú riêng: liên hệ bộ phận kỹ thuật trước khi bàn giao.',
          createdAt: now,
        },
      ]),
    );
  if (path === '/api/support/accommodations/fx-hotel-a/tickets/fx-ticket-1/messages')
    return json(
      page([
        {
          id: 'fx-message-1',
          ticketId: 'fx-ticket-1',
          senderType: 'STAFF',
          senderId: 'fx-staff-a',
          senderName: 'Phạm Thu Hương',
          content: 'Máy in ở quầy vẫn báo lỗi sau khi khởi động lại.',
          createdAt: now,
        },
        {
          id: 'fx-message-own',
          ticketId: 'fx-ticket-1',
          senderType: 'AGENCY',
          senderId: 'fx-agency-a',
          senderName: 'Đối tác Mộc Lam',
          content: 'Tôi đang kiểm tra yêu cầu.',
          createdAt: now,
        },
        {
          id: 'fx-message-other-agency',
          ticketId: 'fx-ticket-1',
          senderType: 'AGENCY',
          senderId: 'fx-agency-b',
          senderName: 'Công ty Lữ hành Biển Xanh',
          content: 'Thông tin từ đối tác khác.',
          createdAt: now,
        },
      ]),
    );
  if (path.startsWith('/api/support/accommodations/fx-hotel-a/tickets/fx-ticket-1/attachments')) return json([]);
  if (path === '/api/support/trial-requests')
    return json(
      trialPage([
        {
          id: 'fx-trial-1',
          code: 'TR26-0004',
          fullName: 'Lê Minh Châu',
          phone: '0987654321',
          email: 'chau.le@example.test',
          need: 'Quản lý 24 phòng, cần nhận phòng nhanh',
          note: null,
          status: 'CLAIMED',
          claimedByAgencyId: 'fx-agency-a',
          claimedByAgencyName: 'Đối tác Mộc Lam',
          claimedAt: now,
          cancelReason: null,
          cancelNote: null,
          createdAt: now,
          updatedAt: now,
        },
      ]),
    );
  if (path === '/api/authorization/admin/accounts') return json(page(accounts));
  if (path.endsWith('/changes'))
    return json({
      items: [
        {
          id: 'fx-change',
          actorAccountId: 'fx-acc-admin',
          targetAccountId: 'fx-acc-agency-a',
          action: 'GRANT',
          before: [],
          after: ['admin.client.read'],
          revision: 2,
          occurredAt: now,
        },
      ],
      page: 0,
      size: 20,
      hasNext: false,
    });
  if (path.startsWith('/api/authorization/admin/accounts/'))
    return json(accounts.find((a) => decodeURIComponent(path).endsWith('/' + a.accountId)) ?? accounts[0]);
  if (path === '/api/authorization/admin/permissions')
    return json([
      {
        code: 'admin.client.read',
        domainCode: 'Khách hàng',
        name: 'Xem khách hàng',
        description: null,
        active: true,
      },
    ]);
  if (path === '/api/authorization/admin/templates')
    return json([
      {
        code: 'AGENCY_STANDARD',
        name: 'Agency tiêu chuẩn',
        description: 'Quản lý khách hàng và hỗ trợ',
        active: true,
        permissionCodes: ['admin.client.read'],
        revision: 1,
      },
    ]);
  if (path === '/api/notification/admin/notifications/unread-count') return json({ count: 0 });
  if (path === '/api/notification/admin/notifications') return json({ items: [], page: 0, size: 20, hasNext: false });
  if (path === '/api/notification/agency/notifications/unread-count') return json({ count: 0 });
  if (path === '/api/notification/agency/notifications') return json({ items: [], nextCursor: null });
  if (path === OPEN_TICKET_COUNT_PATH) return json(openTicketCountFixture(new URL(route.request().url()), tickets));
  unanswered.push(path);
  return json({ code: 'FIXTURE_NOT_FOUND', message: 'not served' }, 404);
}

/** Text that is cut: a header or a one-line cell wider than its box, or a header broken over two lines. */
const clippedText = (main) =>
  main.evaluate((root) => {
    const leaves = (selector) =>
      [...root.querySelectorAll(selector)].filter(
        (element) => element.childElementCount === 0 && element.textContent.trim(),
      );
    const cut = leaves('[role="columnheader"], [role="cell"] *').filter(
      (element) => element.scrollWidth > element.clientWidth + 1,
    );
    const wrapped = leaves('[role="columnheader"], [role="columnheader"] *').filter((element) => {
      const range = element.ownerDocument.createRange();
      range.selectNodeContents(element);
      return new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size > 1;
    });
    return [...cut, ...wrapped].map((element) => element.textContent.trim());
  });

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'opens the notification popup for keyboard users and restores the bell on Escape',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const unanswered = [];
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN' });
      const admin = {
        type: 'ADMIN',
        id: 'fx-admin',
        accommodationId: null,
        email: 'platform.admin@example.test',
        name: 'Hà Vy',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      await page.route('**/api/**', (route) =>
        serve(route, admin, { ...accounts[1], permissionCodes: [] }, unanswered),
      );
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/admin/tickets`);
      const bell = page.getByRole('banner').getByRole('button', { name: 'Thông báo', exact: true });
      await bell.waitFor();
      await bell.focus();
      await bell.press('Enter');
      const panel = page.getByRole('dialog', { name: 'Thông báo', exact: true });
      await panel.waitFor();
      expect(await panel.evaluate((element) => element === globalThis.document.activeElement)).toBe(true);
      await panel.press('Escape');
      await panel.waitFor({ state: 'detached' });
      expect(await bell.evaluate((element) => element === globalThis.document.activeElement)).toBe(true);
      await bell.press('Enter');
      await panel.waitFor();
      // This is a non-modal popup: moving on to the next header control dismisses it without trapping focus.
      await page
        .getByRole('banner')
        .getByRole('button', { name: /^Menu tài khoản/ })
        .focus();
      await panel.waitFor({ state: 'detached' });
      expect(unanswered.filter((path) => !path.endsWith('/stream'))).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);

async function check(page, directory, name, width, fits = true) {
  const main = page.getByRole('main');
  await page.waitForTimeout(400);
  await page.screenshot({ path: resolve(directory, `${name}-${width}.png`) });
  const text = await page.locator('body').innerText();
  expect(
    ids.filter((id) => text.includes(id)),
    name,
  ).toEqual([]);
  expect(await clippedText(main), name).toEqual([]);
  const sideways = await page.evaluate(
    () => globalThis.document.documentElement.scrollWidth > globalThis.document.documentElement.clientWidth,
  );
  expect(sideways, name).toBe(false);
  expect(await main.getByRole('button', { name: /Cuộn bảng sang/ }).count(), name).toBe(0);
  expect(
    await main.evaluate((root) =>
      [...root.querySelectorAll('[role="table"]')]
        .filter((table) => table.querySelector('[role="status"]'))
        .every((table) => table.scrollWidth <= table.clientWidth + 1),
    ),
    `${name}: empty table fits`,
  ).toBe(true);

  // Underlines meet the divider even when the OS uses non-overlay scrollbars.
  const tabGaps = await main.evaluate((root) =>
    [...root.querySelectorAll('[role="tablist"]')].flatMap((list) => {
      const selected = list.querySelector('[role="tab"][aria-selected="true"]');
      if (!selected) return [];
      return [list.parentElement.getBoundingClientRect().bottom - selected.getBoundingClientRect().bottom];
    }),
  );
  expect(
    tabGaps.every((gap) => gap >= 0 && gap <= 1.5),
    `${name}: tab underline meets divider`,
  ).toBe(true);

  // The list fits its card: every column, the row menu included, is in view without scrolling the table.
  if (fits)
    expect(
      await main.evaluate((root) =>
        [...root.querySelectorAll('[role="table"]')].some((table) => table.scrollWidth > table.clientWidth + 1),
      ),
      name,
    ).toBe(false);
}

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'Agency and Admin pages share the hotel visual system and show no raw ids',
  async () => {
    const { origin, stop } = await startConsoleHost();
    const directory = resolve('test-results/provider-pages-browser');
    await mkdir(directory, { recursive: true });
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const errors = [],
        unanswered = [];
      const agency = {
        type: 'AGENCY',
        id: 'fx-agency-a',
        accommodationId: null,
        email: 'moclam.partner@example.test',
        name: 'Đối tác Mộc Lam',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const admin = { ...agency, type: 'ADMIN', id: 'fx-admin', email: 'platform.admin@example.test', name: 'Hà Vy' };
      const agencyAccess = {
        ...accounts[0],
        permissionCodes: [
          'admin.client.read',
          'admin.client.create',
          'admin.client.update',
          'admin.ticket.read',
          'admin.ticket.reply',
          'admin.trial.read',
          'admin.trial.claim',
          'admin.trial.status',
        ],
      };
      const adminAccess = {
        ...accounts[1],
        permissionCodes: [
          'admin.client.read',
          'admin.ticket.read',
          'admin.ticket.reply',
          'admin.ticket.status',
          'admin.access.read',
          'admin.access.history',
          'admin.permission.read',
          'admin.template.read',
          'admin.template.update',
        ],
      };
      // RP07: a new narrow browser has no saved information-panel preference.
      const narrowPage = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'vi-VN' });
      narrowPage.on('pageerror', (error) => errors.push(error.message));
      await narrowPage.route('**/api/**', (route) => serve(route, agency, agencyAccess, unanswered));
      await rememberConsoleSession(narrowPage, origin, session);
      await narrowPage.goto(`${origin}/provider/tickets/fx-hotel-a/fx-ticket-1`);
      const narrowMain = narrowPage.getByRole('main');
      const narrowConversation = narrowMain.getByRole('region', { name: 'Hội thoại ticket', exact: true });
      await narrowConversation.getByRole('textbox', { name: 'Phản hồi', exact: true }).waitFor();
      expect(await narrowConversation.isVisible()).toBe(true);
      expect(await narrowConversation.getByText('Tôi đang kiểm tra yêu cầu.', { exact: true }).isVisible()).toBe(true);
      expect(
        await narrowMain.getByRole('button', { name: 'Hiện thông tin', exact: true }).getAttribute('aria-expanded'),
      ).toBe('false');
      expect(await narrowMain.getByRole('link', { name: 'requester@example.test', exact: true }).isVisible()).toBe(
        false,
      );
      await check(narrowPage, directory, 'agency-ticket-fresh-collapsed', 390, false);
      const publicInput = narrowConversation.getByRole('textbox', { name: 'Phản hồi', exact: true });
      await publicInput.fill('Bản nháp gửi khách');
      await narrowConversation.getByRole('tab', { name: 'Ghi chú nội bộ', exact: true }).click();
      const noteInput = narrowConversation.getByRole('textbox', { name: 'Ghi chú nội bộ', exact: true });
      await noteInput.waitFor();
      expect(await noteInput.inputValue()).toBe('');
      await narrowConversation
        .getByText('Ghi chú riêng: liên hệ bộ phận kỹ thuật trước khi bàn giao.', { exact: true })
        .waitFor();
      expect(await narrowConversation.getByText('Tôi đang kiểm tra yêu cầu.', { exact: true }).count()).toBe(0);
      await noteInput.fill('Bản nháp nội bộ');
      await check(narrowPage, directory, 'agency-ticket-internal-notes', 390, false);
      await narrowConversation.getByRole('tab', { name: 'Trao đổi', exact: true }).click();
      expect(await publicInput.inputValue()).toBe('Bản nháp gửi khách');
      expect(
        await narrowConversation
          .getByText('Ghi chú riêng: liên hệ bộ phận kỹ thuật trước khi bàn giao.', { exact: true })
          .count(),
      ).toBe(0);
      await publicInput.fill('');
      await narrowConversation.getByRole('tab', { name: 'Ghi chú nội bộ', exact: true }).click();
      expect(await noteInput.inputValue()).toBe('Bản nháp nội bộ');
      await noteInput.fill('');

      await narrowPage.close();
      for (const width of [1280, 1440]) {
        // Agency workspace.
        const agencyPage = await browser.newPage({ viewport: { width, height: 900 }, locale: 'vi-VN' });
        agencyPage.on('pageerror', (error) => errors.push(error.message));
        await agencyPage.route('**/api/**', (route) => serve(route, agency, agencyAccess, unanswered));
        await rememberConsoleSession(agencyPage, origin, session);
        await agencyPage.goto(`${origin}/provider/clients`);
        const main = agencyPage.getByRole('main');
        await main.getByRole('button', { name: 'Khách sạn Hoàng Gia Riverside', exact: true }).waitFor();
        const header = agencyPage.getByRole('banner');
        expect(await header.innerText()).toContain('Đối tác');
        expect(await header.innerText()).not.toContain('Console');
        // The account pill names the Agency from its own account, not the role.
        await header
          .getByRole('button', { name: /^Menu tài khoản/ })
          .getByText('Đối tác Mộc Lam', { exact: true })
          .waitFor();
        await main.getByText('0912 345 678', { exact: true }).waitFor();
        await check(agencyPage, directory, 'agency-clients', width);
        for (const role of ['tablist', 'table']) {
          const overflow = await main.getByRole(role).evaluate((element) => {
            const style = globalThis.getComputedStyle(element);
            return [style.overflowX, style.overflowY];
          });
          expect(overflow).toEqual(['auto', 'hidden']);
        }
        await main.getByRole('button', { name: 'Khách sạn Hoàng Gia Riverside', exact: true }).click();
        const detail = agencyPage.getByRole('dialog', { name: 'Chi tiết khách sạn' });
        await detail.waitFor();
        expect(Math.round((await detail.boundingBox()).width)).toBe(560);
        // R7-10: the zone as the hotel settings name it, phones grouped as Vietnamese numbers are written.
        const detailText = await detail.innerText();
        expect(detailText).toContain('(GMT+07:00) Asia / Ho Chi Minh');
        expect(detailText).not.toContain('Asia/Ho_Chi_Minh');
        expect(detailText).toContain('0912 345 678');
        expect(detailText).toContain('phuonganh.owner@example.test');
        expect(detailText).toContain('0236 3888 999');
        await agencyPage.waitForTimeout(300);
        await agencyPage.screenshot({ path: resolve(directory, `agency-client-detail-${width}.png`) });
        await detail.getByRole('button', { name: 'Sửa', exact: true }).click();
        const editor = agencyPage.getByRole('dialog', { name: 'Sửa khách sạn' });
        await editor.waitFor();
        expect(Math.round((await editor.boundingBox()).width)).toBe(480);
        expect(await editor.getByRole('button', { name: 'Lưu thay đổi', exact: true }).isDisabled()).toBe(true);
        await agencyPage.waitForTimeout(300);
        await agencyPage.screenshot({ path: resolve(directory, `agency-client-edit-${width}.png`) });
        await editor.getByRole('button', { name: 'Hủy', exact: true }).click();
        await detail.waitFor();
        await agencyPage.goto(`${origin}/provider/clients/create`);
        await main.getByRole('button', { name: '← Quay lại khách hàng', exact: true }).waitFor();
        expect(await agencyPage.getByRole('heading', { name: 'Tạo khách sạn' }).count()).toBe(1);
        expect(await header.innerText()).toContain('Khách hàng');
        await check(agencyPage, directory, 'agency-client-create', width);
        await agencyPage.goto(`${origin}/provider/tickets`);
        await main.getByText('TK26-0001', { exact: true }).waitFor();
        await main.getByRole('columnheader', { name: 'Người gửi', exact: true }).waitFor();
        await main.getByText('Nguyễn Phương Anh', { exact: true }).first().waitFor();
        const supportFilters = await openSearchFilters(agencyPage);
        expect(await supportFilters.getByRole('combobox', { name: 'Bên xử lý', exact: true }).count()).toBe(0);
        await supportFilters.getByRole('button', { name: 'Đóng', exact: true }).click();
        await main.getByRole('combobox', { name: 'Ticket hỗ trợ', exact: true }).click();
        await agencyPage.getByRole('option', { name: 'Yêu cầu của tôi', exact: true }).click();
        await agencyPage.waitForURL(/\/tickets\/mine$/);
        await main.getByRole('combobox', { name: 'Ticket hỗ trợ', exact: true }).click();
        await agencyPage.getByRole('option', { name: 'Hỗ trợ khách sạn', exact: true }).click();
        await agencyPage.waitForURL(/\/tickets$/);
        await main.getByRole('button', { name: 'Tạo ticket', exact: true }).click();
        const createTicket = agencyPage.getByRole('dialog', { name: 'Nội dung cần hỗ trợ', exact: true });
        await createTicket.waitFor();
        await createTicket.getByRole('button', { name: 'Hủy', exact: true }).click();
        expect(await main.getByRole('button', { name: 'Chế độ tập trung', exact: true }).count()).toBe(0);
        await openSearchFilters(agencyPage);
        await agencyPage.getByRole('combobox', { name: 'Khách sạn', exact: true }).click();
        const hotelSearch = agencyPage.getByRole('searchbox', { name: 'Gõ để tìm', exact: true });
        await hotelSearch.fill('no-matching-hotel');
        await expect
          .poll(() => agencyPage.getByRole('listbox', { name: 'Khách sạn', exact: true }).getByRole('option').count())
          .toBe(0);
        await hotelSearch.fill('');
        await agencyPage.getByRole('option', { name: 'Tất cả khách sạn', exact: true }).click();
        await agencyPage.getByRole('combobox', { name: 'Danh mục', exact: true }).click();
        expect(await agencyPage.getByRole('searchbox', { name: 'Gõ để tìm', exact: true }).count()).toBe(0);
        await agencyPage.keyboard.press('Escape');
        await agencyPage
          .getByRole('dialog', { name: 'Lọc', exact: true })
          .getByRole('button', { name: 'Đóng', exact: true })
          .click();
        const ticketSearch = main.getByRole('textbox', { name: 'Tìm ticket', exact: true });
        await chooseSearchFilter(agencyPage, 'Tìm theo', 'Người gửi');
        await ticketSearch.fill('REQUESTER@EXAMPLE.TEST');
        await main.getByText('TK26-0001', { exact: true }).waitFor();
        await ticketSearch.fill('nguyen phuong anh');
        await main.getByText('TK26-0001', { exact: true }).waitFor();
        await ticketSearch.fill('not-a-requester@example.test');
        await expect.poll(() => main.getByText('TK26-0001', { exact: true }).count()).toBe(0);
        await ticketSearch.fill('requester@example.test');
        await chooseSearchFilter(agencyPage, 'Tìm theo', 'Nội dung ticket');
        await expect.poll(() => main.getByText('TK26-0001', { exact: true }).count()).toBe(0);
        await ticketSearch.fill('');
        await chooseSearchFilter(agencyPage, 'Tìm theo', 'Tất cả thông tin');
        const ticketRow = main.getByRole('row').filter({ hasText: 'TK26-0001' });
        expect(await ticketRow.innerText()).not.toContain('Nội dung chi tiết chỉ hiển thị trong hội thoại.');
        expect(await ticketRow.innerText()).not.toContain('Chủ khách sạn');
        await ticketSearch.fill('noi dung chi tiet');
        await main.getByText('TK26-0001', { exact: true }).waitFor();
        await ticketSearch.fill('');
        await check(agencyPage, directory, 'agency-tickets', width);
        // R7-20: the thread names its authors by name and role, never by the role alone.
        await main.getByRole('button', { name: /Không in được hóa đơn VAT/ }).click();
        await main.getByText('Phạm Thu Hương · Nhân viên', { exact: true }).first().waitFor();
        const thread = await main.innerText();
        expect(thread).toContain('Nguyễn Phương Anh · Chủ khách sạn');
        const ownMessage = main.locator('article[data-own="true"]').filter({ hasText: 'Tôi đang kiểm tra yêu cầu.' });
        const otherMessage = main
          .locator('article[data-own="false"]')
          .filter({ hasText: 'Thông tin từ đối tác khác.' });
        await ownMessage.waitFor();
        await otherMessage.waitFor();
        expect(await ownMessage.evaluate((node) => globalThis.getComputedStyle(node).flexDirection)).toBe(
          'row-reverse',
        );
        expect(await otherMessage.evaluate((node) => globalThis.getComputedStyle(node).flexDirection)).toBe('row');
        await main.getByRole('button', { name: 'Hiện thông tin', exact: true }).click();
        await agencyPage.waitForTimeout(300);
        expect(await main.getByRole('link', { name: 'requester@example.test', exact: true }).getAttribute('href')).toBe(
          'mailto:requester%40example.test',
        );
        expect(await main.getByRole('link', { name: '0901 234 567', exact: true }).getAttribute('href')).toBe(
          'tel:0901234567',
        );
        await agencyPage.screenshot({ path: resolve(directory, `agency-ticket-thread-${width}.png`) });
        await main.getByRole('button', { name: 'Thu gọn thông tin', exact: true }).click();
        await main.getByRole('button', { name: 'Hộp thư', exact: true }).click();
        await agencyPage.waitForURL(/\/inbox\/fx-hotel-a\/fx-ticket-1$/);
        const modeBox = await main.getByRole('button', { name: 'Hộp thư', exact: true }).boundingBox();
        const filterDialog = await openSearchFilters(agencyPage);
        const statusFilter = filterDialog.getByRole('combobox', { name: 'Trạng thái', exact: true });
        const categoryFilter = filterDialog.getByRole('combobox', { name: 'Danh mục', exact: true });
        expect((await statusFilter.boundingBox()).y).toBeGreaterThan((await categoryFilter.boundingBox()).y);
        await filterDialog.getByRole('button', { name: 'Đóng', exact: true }).click();
        await chooseSearchFilter(agencyPage, 'Trạng thái', 'Đã hoàn thành · 0');
        expect(await main.getByRole('button', { name: /Không in được hóa đơn VAT/ }).count()).toBe(0);
        await main.getByRole('heading', { name: 'Không in được hóa đơn VAT ở quầy lễ tân', exact: true }).waitFor();
        await chooseSearchFilter(agencyPage, 'Trạng thái', 'Tất cả trạng thái · 2');
        await main.getByRole('button', { name: /Không in được hóa đơn VAT/ }).waitFor();
        const searchBox = await main
          .getByRole('textbox', { name: 'Tìm ticket', exact: true })
          .locator('xpath=ancestor::label[1]')
          .boundingBox();
        const filterBox = await main.getByRole('button', { name: 'Lọc', exact: true }).boundingBox();
        expect(filterBox.width).toBe(filterBox.height);
        expect(filterBox.x).toBeGreaterThan(searchBox.x);
        expect(Math.abs(filterBox.y + filterBox.height / 2 - (searchBox.y + searchBox.height / 2))).toBeLessThan(2);
        if (width >= 1440) await agencyPage.screenshot({ path: resolve(directory, 'ticket-toolbar-1440.png') });
        expect(await main.getByRole('button', { name: 'Quay lại ticket', exact: true }).isVisible()).toBe(false);
        expect(
          await main.getByRole('region', { name: 'Hội thoại ticket', exact: true }).getByRole('heading').count(),
        ).toBe(1);
        // Match the approved shared compact Console density exactly; this is the desktop pointer layout.
        expect(modeBox.height).toBe(40);
        const switcherBox = await main
          .getByRole('button', { name: 'Hộp thư', exact: true })
          .locator('xpath=ancestor::*[@role="group"][1]')
          .boundingBox();
        expect(switcherBox.height).toBe(searchBox.height);
        expect(switcherBox.height).toBe(40);
        expect(await main.getByRole('button', { name: /Không in được hóa đơn VAT/ }).innerText()).not.toContain(
          'Nội dung chi tiết chỉ hiển thị trong hội thoại.',
        );
        await main.getByRole('textbox', { name: 'Tìm ticket', exact: true }).fill('no-matching-ticket');
        await expect.poll(() => main.getByRole('button', { name: /Không in được hóa đơn VAT/ }).count()).toBe(0);
        await main.getByRole('heading', { name: 'Không in được hóa đơn VAT ở quầy lễ tân', exact: true }).waitFor();
        await main.getByRole('textbox', { name: 'Tìm ticket', exact: true }).fill('noi dung chi tiet');
        await main.getByRole('button', { name: /Không in được hóa đơn VAT/ }).waitFor();
        await main.getByRole('textbox', { name: 'Tìm ticket', exact: true }).fill('TK26-0001');
        await main.getByRole('button', { name: /Không in được hóa đơn VAT/ }).click();
        await agencyPage.screenshot({ path: resolve(directory, `agency-inbox-selection-${width}.png`) });
        await main.getByRole('textbox', { name: 'Phản hồi', exact: true }).fill('Bản nháp cần giữ');
        const feedSeparator = main.getByRole('separator', { name: 'Độ rộng Danh sách ticket', exact: true });
        const originalWidth = Number(await feedSeparator.getAttribute('aria-valuenow'));
        await feedSeparator.focus();
        await agencyPage.keyboard.press('ArrowRight');
        expect(Number(await feedSeparator.getAttribute('aria-valuenow'))).toBe(originalWidth + 20);
        const handleBox = await feedSeparator.boundingBox();
        await agencyPage.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
        await agencyPage.mouse.down();
        await agencyPage.mouse.move(handleBox.x + handleBox.width / 2 + 25, handleBox.y + handleBox.height / 2);
        await agencyPage.mouse.up();
        expect(Number(await feedSeparator.getAttribute('aria-valuenow'))).toBe(originalWidth + 45);
        await main.getByRole('button', { name: 'Thu gọn Danh sách ticket', exact: true }).click();
        expect(await main.getByRole('button', { name: /Không in được hóa đơn VAT/ }).isVisible()).toBe(false);
        await main.getByRole('button', { name: 'Mở Danh sách ticket', exact: true }).click();
        await main.getByRole('button', { name: /Không in được hóa đơn VAT/ }).waitFor();
        await agencyPage.setViewportSize({ width, height: 620 });
        const conversation = main.getByRole('region', { name: 'Hội thoại ticket', exact: true });
        const messageScroll = () =>
          conversation.evaluate((section) => {
            const viewport = [...section.querySelectorAll('div')].find(
              (node) => globalThis.getComputedStyle(node).overflowY === 'auto',
            );
            return viewport.scrollTop;
          });
        await conversation.evaluate((section) => {
          const viewport = [...section.querySelectorAll('div')].find(
            (node) => globalThis.getComputedStyle(node).overflowY === 'auto',
          );
          viewport.scrollTop = 20;
        });
        await agencyPage.waitForTimeout(150);
        const scrollBeforeFocus = await messageScroll();
        expect(scrollBeforeFocus).toBeGreaterThan(0);
        await main.getByRole('button', { name: 'Thu gọn Danh sách ticket', exact: true }).click();
        expect(await main.getByRole('textbox', { name: 'Phản hồi', exact: true }).inputValue()).toBe(
          'Bản nháp cần giữ',
        );
        await main.getByRole('button', { name: 'Mở Danh sách ticket', exact: true }).click();
        expect(Number(await feedSeparator.getAttribute('aria-valuenow'))).toBe(originalWidth + 45);
        expect(await messageScroll()).toBe(scrollBeforeFocus);
        await agencyPage.setViewportSize({ width, height: 900 });
        await feedSeparator.focus();
        await agencyPage.keyboard.press('Home');
        expect(Number(await feedSeparator.getAttribute('aria-valuenow'))).toBe(240);

        await main.getByRole('button', { name: 'Danh sách', exact: true }).click();
        const discard = agencyPage.getByRole('dialog', { name: 'Bỏ phản hồi chưa gửi?' });
        await discard.waitFor();
        await discard.getByRole('button', { name: 'Hủy', exact: true }).click();
        expect(await main.getByRole('textbox', { name: 'Phản hồi', exact: true }).inputValue()).toBe(
          'Bản nháp cần giữ',
        );
        await agencyPage.goBack();
        await agencyPage.waitForURL(/\/tickets\/inbox$/);
        await agencyPage.goForward();
        await agencyPage.waitForURL(/\/tickets\/inbox\/[^/]+\/[^/]+$/);
        await expect
          .poll(() => main.getByRole('textbox', { name: 'Phản hồi', exact: true }).inputValue())
          .toBe('Bản nháp cần giữ');
        await main.getByRole('textbox', { name: 'Phản hồi', exact: true }).fill('');
        await check(agencyPage, directory, 'agency-ticket-inbox', width);
        await main.getByRole('textbox', { name: 'Phản hồi', exact: true }).fill('Bỏ bản này');
        await main.getByRole('button', { name: 'Danh sách', exact: true }).click();
        await discard.getByRole('button', { name: 'Bỏ bản nháp', exact: true }).click();
        await agencyPage.waitForURL(/\/tickets$/);
        expect(await main.getByRole('textbox', { name: 'Tìm ticket', exact: true }).inputValue()).toBe('TK26-0001');
        await main.getByRole('button', { name: 'Hộp thư', exact: true }).click();
        await agencyPage.waitForURL(/\/tickets\/inbox$/);
        await main.getByRole('button', { name: /Không in được hóa đơn VAT/ }).click();
        await agencyPage.waitForURL(/\/tickets\/inbox\/[^/]+\/[^/]+$/);
        await main.getByRole('textbox', { name: 'Phản hồi', exact: true }).waitFor();
        expect(await main.getByRole('textbox', { name: 'Phản hồi', exact: true }).inputValue()).toBe('');
        const reloadApi = [];
        const observedReload = (response) => {
          const path = new URL(response.url()).pathname;
          if (path.startsWith('/api/')) reloadApi.push({ path, status: response.status() });
        };
        agencyPage.on('response', observedReload);
        await agencyPage.reload();
        try {
          await main.getByRole('textbox', { name: 'Phản hồi', exact: true }).waitFor();
        } catch (error) {
          const state = await agencyPage.evaluate(() => ({
            path: globalThis.location.pathname,
            title: globalThis.document.title,
            content: globalThis.document.body.innerText.slice(0, 1600),
            editors: [...globalThis.document.querySelectorAll('textarea')].map((node) => ({
              label: node.getAttribute('aria-label'),
              width: node.getBoundingClientRect().width,
              height: node.getBoundingClientRect().height,
            })),
          }));
          await agencyPage.screenshot({ path: resolve(directory, `agency-inbox-reload-failed-${width}.png`) });
          throw new Error(`Ticket reply did not restore after reload: ${JSON.stringify({ state, reloadApi })}`, {
            cause: error,
          });
        } finally {
          agencyPage.off('response', observedReload);
        }
        expect(
          Number(
            await main
              .getByRole('separator', { name: 'Độ rộng Danh sách ticket', exact: true })
              .getAttribute('aria-valuenow'),
          ),
        ).toBe(240);

        if (width === 1440) {
          await agencyPage.setViewportSize({ width: 1600, height: 1000 });
          await main.getByRole('button', { name: 'Hiện thông tin', exact: true }).click();
          const detailsSeparator = main.getByRole('separator', { name: 'Độ rộng Thông tin ticket', exact: true });
          await detailsSeparator.waitFor();
          const detailsWidth = Number(await detailsSeparator.getAttribute('aria-valuenow'));
          await detailsSeparator.focus();
          await agencyPage.keyboard.press('ArrowLeft');
          expect(Number(await detailsSeparator.getAttribute('aria-valuenow'))).toBe(detailsWidth + 20);
          await main.getByRole('button', { name: 'Thu gọn thông tin', exact: true }).click();
          expect(await main.getByRole('link', { name: 'requester@example.test', exact: true }).isVisible()).toBe(false);
          await main.getByRole('button', { name: 'Hiện thông tin', exact: true }).click();
          await main.getByRole('link', { name: 'requester@example.test', exact: true }).waitFor();

          await check(agencyPage, directory, 'agency-ticket-inbox-wide', 1600);
        }
        await main.getByRole('button', { name: 'Thu gọn Danh sách ticket', exact: true }).click();
        await agencyPage.setViewportSize({ width: 780, height: 900 });
        await main.getByRole('button', { name: 'Quay lại ticket', exact: true }).click();
        await main.getByRole('button', { name: /Không in được hóa đơn VAT/ }).waitFor();
        expect(
          await main
            .getByRole('region', { name: 'Ticket hỗ trợ', exact: true })
            .evaluate(
              (panel) =>
                Math.abs(panel.getBoundingClientRect().width - panel.parentElement.getBoundingClientRect().width) < 2,
            ),
        ).toBe(true);
        await agencyPage.setViewportSize({ width, height: 900 });
        await main.getByRole('button', { name: 'Mở Danh sách ticket', exact: true }).click();
        await main.getByRole('button', { name: 'Danh sách', exact: true }).click();
        await agencyPage.waitForURL(/\/tickets$/);
        await main.getByRole('textbox', { name: 'Tìm ticket', exact: true }).fill('TK26-0002');
        await main.getByRole('button', { name: 'Hộp thư', exact: true }).click();
        await agencyPage.waitForURL(/\/inbox\/fx-hotel-a\/fx-ticket-2$/);
        await main
          .getByRole('heading', { name: 'Cần hướng dẫn cấu hình phụ thu trả phòng muộn', exact: true })
          .waitFor();
        await main.getByRole('button', { name: 'Danh sách', exact: true }).click();
        await agencyPage.waitForURL(/\/tickets$/);
        await main.getByRole('textbox', { name: 'Tìm ticket', exact: true }).fill('no-ticket-matches');
        await main.getByRole('button', { name: 'Hộp thư', exact: true }).click();
        await agencyPage.waitForURL(/\/tickets\/inbox$/);
        await main.getByText('Không có kết quả phù hợp', { exact: true }).first().waitFor();
        expect(await main.getByRole('textbox', { name: 'Phản hồi', exact: true }).count()).toBe(0);
        const manyTickets = Array.from({ length: 25 }, (_, index) => ({
          ...tickets[0],
          id: `pager-${index}`,
          code: `PAGE-${index + 1}`,
          content: `Ticket phân trang ${index + 1}`,
        }));
        await agencyPage.route('**/api/support/tickets?*', (route) => route.fulfill({ json: page(manyTickets) }));
        await main.getByRole('button', { name: 'Làm mới', exact: true }).click();
        await main.getByRole('textbox', { name: 'Tìm ticket', exact: true }).fill('Ticket phân trang');
        const pager = main.getByRole('navigation', { name: 'Phân trang ticket', exact: true });
        await pager.getByText('1–10 trong 25', { exact: true }).waitFor();
        await pager.getByRole('button', { name: 'Trang sau', exact: true }).click();
        await pager.getByText('11–20 trong 25', { exact: true }).waitFor();
        expect(await main.getByRole('button', { name: /Ticket phân trang 1 PAGE-1 / }).count()).toBe(0);
        await pager.getByRole('button', { name: 'Trang sau', exact: true }).click();
        await pager.getByText('21–25 trong 25', { exact: true }).waitFor();
        expect(await pager.getByRole('button', { name: 'Trang sau', exact: true }).isDisabled()).toBe(true);
        const separator = main.getByRole('separator', { name: 'Độ rộng Danh sách ticket', exact: true });
        await separator.focus();
        await agencyPage.keyboard.press('Home');
        expect(await pager.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
        await agencyPage.screenshot({ path: resolve(directory, `inbox-pagination-narrow-${width}.png`) });
        await separator.focus();
        await agencyPage.keyboard.press('End');
        expect(await pager.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
        await agencyPage.screenshot({ path: resolve(directory, `inbox-pagination-wide-${width}.png`) });
        await separator.focus();
        await agencyPage.keyboard.press('Home');
        for (let step = 0; step < 6; step++) await agencyPage.keyboard.press('ArrowRight');
        const compactLayout = await pager.evaluate((nav) => {
          const panel = nav.closest('section');
          const list = panel.querySelector('[aria-label="Danh sách ticket"]');
          const cards = [...list.querySelectorAll('button')];
          const meta = cards[0].lastElementChild;
          const code = meta.children[1].getBoundingClientRect();
          const row = meta.getBoundingClientRect();
          const range = nav.firstElementChild.getBoundingClientRect();
          const controls = nav.children[1].getBoundingClientRect();
          return {
            panelGap: globalThis.getComputedStyle(panel).gap,
            cardGap: cards[1].getBoundingClientRect().top - cards[0].getBoundingClientRect().bottom,
            centered: Math.abs((code.left + code.right) / 2 - (row.left + row.right) / 2),
            footerAligned: Math.abs((range.top + range.bottom) / 2 - (controls.top + controls.bottom) / 2),
            overflow: nav.scrollWidth > nav.clientWidth,
          };
        });
        expect(compactLayout.panelGap).toBe('0px');
        // Inbox items form a continuous divided list, not separated cards.
        expect(compactLayout.cardGap).toBe(0);
        expect(compactLayout.centered).toBeLessThan(1);
        expect(compactLayout.footerAligned).toBeLessThan(2);
        expect(compactLayout.overflow).toBe(false);
        await agencyPage.screenshot({ path: resolve(directory, `inbox-pagination-360-${width}.png`) });

        await pager.getByRole('button', { name: 'Trang trước', exact: true }).click();
        await pager.getByText('11–20 trong 25', { exact: true }).waitFor();
        await pager.getByRole('combobox', { name: 'Số dòng mỗi trang', exact: true }).selectOption('20');
        await pager.getByText('1–20 trong 25', { exact: true }).waitFor();
        await main.getByRole('textbox', { name: 'Tìm ticket', exact: true }).fill('PAGE-25');
        await pager.getByText('1–1 trong 1', { exact: true }).waitFor();
        await agencyPage.goto(`${origin}/provider/trial-requests`);
        await main.getByText('Lê Minh Châu', { exact: true }).waitFor();
        await main.getByText('0987 654 321', { exact: true }).waitFor();
        // The handling Agency completes or cancels from the row menu; "Nhận" is only for open requests.
        await main.getByRole('button', { name: 'Thao tác cho Lê Minh Châu' }).waitFor();
        await check(agencyPage, directory, 'agency-trial-requests', width);
        await agencyPage.close();

        // Admin workspace.
        const adminPage = await browser.newPage({ viewport: { width, height: 900 }, locale: 'vi-VN' });
        adminPage.on('pageerror', (error) => errors.push(error.message));
        await adminPage.route('**/api/**', (route) => serve(route, admin, adminAccess, unanswered));
        await rememberConsoleSession(adminPage, origin, session);
        await adminPage.goto(`${origin}/admin/agencies`);
        const adminMain = adminPage.getByRole('main');
        await adminMain.getByText('Công ty Lữ hành Biển Xanh', { exact: true }).waitFor();
        const adminHeader = adminPage.getByRole('banner');
        expect(await adminHeader.innerText()).toContain('Quản trị');
        expect(await adminPage.getByRole('heading', { name: 'Đối tác', exact: true }).count()).toBe(1);
        await adminMain.getByRole('button', { name: 'Thao tác cho Đối tác Mộc Lam' }).waitFor();
        await adminMain.getByText('0905 123 456', { exact: true }).waitFor();
        await check(adminPage, directory, 'admin-agencies', width);
        await adminMain.getByRole('button', { name: 'Thao tác cho Đối tác Mộc Lam' }).click();
        await adminPage.getByRole('menuitem', { name: 'Thành viên', exact: true }).click();
        const roster = adminPage.getByRole('dialog', { name: 'Thành viên · Đối tác Mộc Lam' });
        await roster.getByText('Lê Ngọc Mai', { exact: true }).waitFor();
        await roster.getByRole('button', { name: 'Chỉnh quyền', exact: true }).click();
        await adminPage.waitForURL(/\/admin\/permissions\/agency%3Afx-person-care$/);
        await adminPage.getByRole('dialog', { name: 'Lê Ngọc Mai', exact: true }).waitFor();
        await adminPage.goto(`${origin}/admin/clients`);
        await adminMain.getByText('Mộc Lam Boutique', { exact: true }).waitFor();
        // The Admin list adds the Agency column; at 1280 px it may scroll inside its card, never clip.
        await check(adminPage, directory, 'admin-clients', width, width > 1280);
        await adminPage.goto(`${origin}/admin/permissions`);
        // The Agency account reads as its Agency name, the Admin by its own name (R7-12); the email has its column.
        await adminMain.getByText('Đối tác Mộc Lam', { exact: true }).waitFor();
        await adminMain.getByText('Hoàng Đức Duy', { exact: true }).waitFor();
        await check(adminPage, directory, 'admin-permissions', width);
        await adminMain.getByRole('button', { name: 'Thao tác cho Đối tác Mộc Lam' }).click();
        await adminPage.getByRole('menuitem', { name: 'Xem quyền' }).click();
        const access = adminPage.getByRole('dialog', { name: 'Đối tác Mộc Lam' });
        await access.getByText('Bởi Hoàng Đức Duy · Phiên bản 2', { exact: true }).waitFor();
        const accessText = await access.innerText();
        expect(ids.filter((id) => accessText.includes(id))).toEqual([]);
        await adminPage.waitForTimeout(300);
        await adminPage.screenshot({ path: resolve(directory, `admin-permission-access-${width}.png`) });
        await adminPage.route('**/api/support/accommodations/fx-hotel-a/tickets/fx-ticket-1', (route) =>
          route.fulfill({ json: { ...tickets[0], handlingParty: 'ADMIN' } }),
        );
        await adminPage.goto(`${origin}/admin/tickets`);
        await adminMain.getByRole('button', { name: 'Hộp thư', exact: true }).click();
        await adminPage.waitForURL(/\/admin\/tickets\/inbox\/fx-hotel-a\/fx-ticket-1$/);
        await adminMain
          .getByRole('heading', { name: 'Không in được hóa đơn VAT ở quầy lễ tân', exact: true })
          .waitFor();
        await adminPage.screenshot({ path: resolve(directory, `admin-ticket-inbox-${width}.png`) });
        await adminPage.close();
        const ownerPage = await browser.newPage({ viewport: { width, height: 900 }, locale: 'vi-VN' });
        ownerPage.on('pageerror', (error) => errors.push(error.message));
        const owner = {
          ...agency,
          type: 'OWNER',
          id: 'fx-owner-a',
          name: 'Nguyễn Phương Anh',
          email: 'owner@example.test',
        };
        await ownerPage.route('**/api/**', (route) => {
          const path = new URL(route.request().url()).pathname;
          if (path === '/api/notification/accommodations/fx-hotel-a/notifications/unread-count')
            return route.fulfill({ json: { count: 0 } });
          if (path === '/api/notification/accommodations/fx-hotel-a/notifications')
            return route.fulfill({ json: { items: [], nextCursor: null } });
          if (path === '/api/property/accommodations') return route.fulfill({ json: page([hotels[0]]) });
          if (path === '/api/property/accommodations/fx-hotel-a') return route.fulfill({ json: hotels[0] });
          if (path === '/api/support/accommodations/fx-hotel-a/tickets')
            return route.fulfill({ json: page(tickets.filter((t) => t.accommodationId === 'fx-hotel-a')) });
          return serve(route, owner, adminAccess, unanswered);
        });
        await rememberConsoleSession(ownerPage, origin, session);
        await ownerPage.goto(`${origin}/owner/tickets`);
        const ownerMain = ownerPage.getByRole('main');
        await ownerMain.getByRole('button', { name: 'Hộp thư', exact: true }).click();
        await ownerPage.waitForURL(/\/owner\/tickets\/inbox\/fx-hotel-a\/fx-ticket-1$/);
        const reply = ownerMain.getByRole('textbox', { name: 'Phản hồi', exact: true });
        await reply.waitFor();
        await ownerPage.screenshot({ path: resolve(directory, `hotel-ticket-inbox-${width}.png`) });
        await reply.fill('Bản nháp của khách sạn');
        await ownerMain.getByRole('button', { name: 'Danh sách', exact: true }).click();
        const ownerDiscard = ownerPage.getByRole('dialog', { name: 'Bỏ phản hồi chưa gửi?' });
        await ownerDiscard.getByRole('button', { name: 'Hủy', exact: true }).click();
        expect(await reply.inputValue()).toBe('Bản nháp của khách sạn');
        await ownerMain.getByRole('button', { name: 'Danh sách', exact: true }).click();
        await ownerDiscard.getByRole('button', { name: 'Bỏ bản nháp', exact: true }).click();
        await ownerPage.waitForURL(/\/owner\/tickets$/);
        await ownerMain.getByRole('textbox', { name: 'Tìm ticket', exact: true }).fill('TK26-0002');
        await ownerMain.getByRole('button', { name: 'Hộp thư', exact: true }).click();
        await ownerPage.waitForURL(/\/owner\/tickets\/inbox\/fx-hotel-a\/fx-ticket-2$/);
        await ownerPage.reload();
        await ownerMain
          .getByRole('heading', { name: 'Cần hướng dẫn cấu hình phụ thu trả phòng muộn', exact: true })
          .waitFor();
        await ownerPage.close();
      }
      expect(errors).toEqual([]);
      // The bell stream and per-hotel ticket counters are not part of these pages' checks.
      expect(unanswered.filter((path) => !path.endsWith('/stream'))).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  180000,
);

/*
 * R7-console-02, R7-14, R7-17, R7-18: a failed list stays explained after its toast is dismissed and "Thử lại"
 * refetches it; an unfiltered empty list says "nothing yet"; the admin ticket "Cập nhật" stamp keeps one line at
 * 1280 px; and the address placeholder on Tạo khách sạn is muted, not the text colour.
 */
it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'explains failed and empty lists, keeps ticket stamps on one line and mutes placeholders',
  async () => {
    // The ticket lists are refused with a 500 on purpose.
    expectReports('api_5xx');
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const errors = [],
        unanswered = [];
      const agency = {
        type: 'AGENCY',
        id: 'fx-agency-a',
        accommodationId: null,
        email: 'moclam.partner@example.test',
        name: 'Đối tác Mộc Lam',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const agencyAccess = {
        ...accounts[0],
        permissionCodes: ['admin.client.read', 'admin.client.create', 'admin.ticket.read', 'admin.trial.read'],
      };
      const state = { failTickets: true, emptyTrials: true };
      const agencyPage = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN' });
      agencyPage.on('pageerror', (error) => errors.push(error.message));
      await agencyPage.route('**/api/**', (route) => serve(route, agency, agencyAccess, unanswered, state));
      await rememberConsoleSession(agencyPage, origin, session);
      const main = agencyPage.getByRole('main');

      // A failed ticket list: the toast carries the error, the screen keeps a quiet line and its own retry.
      await agencyPage.goto(`${origin}/provider/tickets`);
      const toast = agencyPage.getByText('Không tải được danh sách ticket.', { exact: true });
      await toast.waitFor();
      const failed = main.getByRole('status').filter({ hasText: 'Chưa tải được danh sách ticket.' });
      await failed.waitFor();
      await agencyPage.getByRole('button', { name: 'Đóng', exact: true }).first().click();
      await toast.waitFor({ state: 'detached' });
      expect(await failed.isVisible()).toBe(true);
      const retry = failed.getByRole('button', { name: 'Thử lại', exact: true });
      expect(await retry.isVisible()).toBe(true);
      // No error block: no backend text leaks onto the screen.
      expect(await main.innerText()).not.toContain('fixture failure');
      state.failTickets = false;
      const reads = state.ticketReads;
      await retry.click();
      await main.getByText('TK26-0001', { exact: true }).waitFor();
      expect(state.ticketReads).toBeGreaterThan(reads);
      expect(await failed.count()).toBe(0);

      // An empty list with no filter says nothing has arrived yet, not that nothing matches.
      await agencyPage.goto(`${origin}/provider/trial-requests`);
      await chooseSearchFilter(agencyPage, 'Thời gian chung', 'Tất cả');
      await main.getByText('Chưa có đăng ký dùng thử.', { exact: true }).waitFor();
      expect(await main.getByText('Không có kết quả phù hợp', { exact: true }).count()).toBe(0);

      // The address placeholder uses the muted placeholder colour, never the text colour.
      await agencyPage.goto(`${origin}/provider/clients/create`);
      const address = main.getByPlaceholder('Số nhà, đường, phường/xã, tỉnh/thành phố');
      await address.waitFor();
      const [placeholder, text] = await address.evaluate((element) => [
        globalThis.getComputedStyle(element, '::placeholder').color,
        globalThis.getComputedStyle(element).color,
      ]);
      expect(placeholder).not.toBe(text);
      await agencyPage.close();

      // Admin ticket stamps "HH:mm dd/MM/yyyy" stay on one line at 1280 px.
      const admin = { ...agency, type: 'ADMIN', id: 'fx-admin', email: 'platform.admin@example.test', name: 'Hà Vy' };
      const adminPage = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN' });
      adminPage.on('pageerror', (error) => errors.push(error.message));
      await adminPage.route('**/api/**', (route) =>
        serve(route, admin, { ...accounts[1], permissionCodes: [] }, unanswered),
      );
      await rememberConsoleSession(adminPage, origin, session);
      await adminPage.goto(`${origin}/admin/tickets`);
      const adminMain = adminPage.getByRole('main');
      await adminMain.getByText('TK26-0001', { exact: true }).waitFor();
      const stamps = await adminMain.evaluate((root) =>
        [...root.querySelectorAll('[role="cell"] *')]
          .filter(
            (element) =>
              element.childElementCount === 0 && /^\d{2}:\d{2} \d{2}\/\d{2}\/\d{4}$/.test(element.textContent.trim()),
          )
          .map((element) => {
            const range = element.ownerDocument.createRange();
            range.selectNodeContents(element);
            return {
              lines: new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size,
              cut: element.scrollWidth > element.clientWidth + 1,
            };
          }),
      );
      expect(stamps.length).toBeGreaterThan(0);
      expect(stamps.every((stamp) => stamp.lines === 1 && !stamp.cut)).toBe(true);
      await adminPage.close();
      expect(errors).toEqual([]);
      expect(unanswered.filter((path) => !path.endsWith('/stream'))).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  180000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'switches backend permission and reference-template labels between Vietnamese, English and Korean',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const screen = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
      await rememberConsoleSession(screen, origin, session);
      const identity = {
        type: 'ADMIN',
        id: 'fx-admin',
        accommodationId: null,
        email: 'platform.admin@example.test',
        name: 'Hà Vy',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const access = {
        ...accounts[1],
        permissionCodes: ['admin.access.read', 'admin.access.history', 'admin.permission.read', 'admin.template.read'],
      };
      const unanswered = [];
      await screen.route('**/api/**', (route) => serve(route, identity, access, unanswered));
      await screen.goto(`${origin}/admin/permissions`);
      for (const copy of [
        {
          language: 'Tiếng Việt',
          menu: 'Ngôn ngữ',
          templates: 'Mẫu phân quyền',
          name: 'Đối tác tiêu chuẩn',
          description: 'Quản lý khách hàng và hỗ trợ',
          accounts: 'Tài khoản',
          action: 'Thao tác cho Đối tác Mộc Lam',
          view: 'Xem quyền',
          permission: 'Xem khách hàng',
          group: 'Khách hàng',
          close: 'Đóng',
        },
        {
          language: 'English',
          menu: 'Ngôn ngữ',
          templates: 'Permission templates',
          name: 'Standard partner',
          description: 'Manage customers and support',
          accounts: 'Account',
          action: 'Actions for Đối tác Mộc Lam',
          view: 'View permissions',
          permission: 'View customers',
          group: 'Clients',
          close: 'Close',
        },
        {
          language: '한국어',
          menu: 'Language',
          templates: '권한 템플릿',
          name: '기본 파트너',
          description: '고객 및 지원 관리',
          accounts: '계정',
          action: 'Đối tác Mộc Lam 작업',
          view: '권한 보기',
          permission: '고객 조회',
          group: '고객',
          close: '닫기',
        },
      ]) {
        await screen.getByRole('button', { name: new RegExp('^' + copy.menu + ':') }).click();
        await screen.getByRole('menuitemradio', { name: copy.language, exact: true }).click();
        await screen.getByRole('tab', { name: new RegExp('^' + copy.templates) }).click();
        await screen.getByRole('table').getByText(copy.name, { exact: true }).waitFor();
        await screen.getByRole('table').getByText(copy.description, { exact: true }).waitFor();
        await screen.getByRole('tab', { name: new RegExp('^' + copy.accounts) }).click();
        await screen.getByRole('button', { name: copy.action, exact: true }).click();
        await screen.getByRole('menuitem', { name: copy.view, exact: true }).click();
        const dialog = screen.getByRole('dialog', { name: 'Đối tác Mộc Lam' });
        await dialog.getByText(copy.permission, { exact: true }).waitFor();
        await dialog.getByText(copy.group, { exact: true }).waitFor();
        await dialog.getByRole('button', { name: copy.close, exact: true }).first().click();
      }
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'translates role choices in the member form into Vietnamese, English and Korean',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const screen = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
      await rememberConsoleSession(screen, origin, session);
      const identity = {
        type: 'OWNER',
        id: 'fx-owner-a',
        accommodationId: null,
        email: 'owner@example.test',
        name: 'Nguyễn Phương Anh',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const roles = ['manager', 'receptionist', 'housekeeper', 'accountant', 'storekeeper'];
      const names = ['Manager', 'Receptionist', 'Housekeeper', 'Accountant', 'Storekeeper'];
      await screen.route('**/api/**', (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (data) => route.fulfill({ json: data });
        if (path === '/api/property/accommodations') return json(page([hotels[0]]));
        if (path === '/api/property/accommodations/fx-hotel-a') return json(hotels[0]);
        if (path === '/api/property/accommodations/fx-hotel-a/owner') return json(hotels[0].owner);
        if (path === '/api/staff/accommodations/fx-hotel-a/staff') return json(page([]));
        if (path === '/api/authorization/accommodations/fx-hotel-a/me')
          return json({
            type: 'OWNER',
            id: 'fx-owner-a',
            accommodationId: 'fx-hotel-a',
            revision: null,
            roleCodes: [],
            permissionCodes: ['staff.account.read', 'staff.account.create', 'authorization.permission.read'],
            delegatablePermissionCodes: [],
          });
        if (path === '/api/authorization/role-templates')
          return json(
            roles.map((code, index) => ({
              code,
              name: names[index],
              description: null,
              active: true,
              permissionCodes: [],
            })),
          );
        return serve(route, identity, accounts[1], []);
      });
      await screen.goto(`${origin}/owner/members`);
      for (const copy of [
        {
          menu: 'Ngôn ngữ',
          language: 'Tiếng Việt',
          create: 'Tạo thành viên',
          role: 'Vai trò',
          labels: ['Quản lý', 'Lễ tân', 'Buồng phòng', 'Kế toán', 'Thủ kho'],
          close: 'Đóng',
          discardTitle: 'Bỏ thông tin chưa lưu và đóng?',
          discard: 'Bỏ bản nháp',
        },
        {
          menu: 'Ngôn ngữ',
          language: 'English',
          create: 'Add member',
          role: 'Role',
          labels: ['Manager', 'Receptionist', 'Housekeeping', 'Accountant', 'Storekeeper'],
          close: 'Close',
          discardTitle: 'Discard unsaved changes and close?',
          discard: 'Discard draft',
        },
        {
          menu: 'Language',
          language: '한국어',
          create: '구성원 추가',
          role: '역할',
          labels: ['매니저', '리셉션', '하우스키핑', '회계', '창고 관리'],
          close: '닫기',
          discardTitle: '저장하지 않은 변경 사항을 버리고 닫을까요?',
          discard: '초안 삭제',
        },
      ]) {
        await screen.getByRole('button', { name: new RegExp('^' + copy.menu + ':') }).click();
        await screen.getByRole('menuitemradio', { name: copy.language, exact: true }).click();
        await screen.getByRole('button', { name: copy.create, exact: true }).click();
        const dialog = screen.getByRole('dialog', { name: copy.create, exact: true });
        const select = dialog.getByRole('combobox', { name: copy.role, exact: true });
        await select.click();
        await screen.getByRole('option', { name: copy.labels[4], exact: true }).waitFor();
        expect((await screen.getByRole('option').allTextContents()).slice(1)).toEqual(copy.labels);
        await screen.getByRole('option', { name: copy.labels[1], exact: true }).click();
        expect(await select.innerText()).toContain(copy.labels[1]);
        await dialog.getByRole('button', { name: copy.close, exact: true }).click();
        // Choosing a role is a real draft change: use its translated discard guard before switching language.
        const discard = screen.getByRole('dialog', { name: copy.discardTitle, exact: true });
        await discard.waitFor();
        await discard.getByRole('button', { name: copy.discard, exact: true }).click();
        await dialog.waitFor({ state: 'detached' });
      }
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'paginates Agency Kanban columns, inherits dates, preserves preferences and uses the existing actions',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const screen = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN' });
      const errors = [],
        unanswered = [],
        reads = [];
      screen.on('pageerror', (error) => errors.push(error.message));
      const agency = {
        type: 'AGENCY',
        id: 'fx-agency-a',
        accommodationId: null,
        email: 'moclam.partner@example.test',
        name: 'Đối tác Mộc Lam',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const access = {
        ...accounts[0],
        permissionCodes: ['admin.trial.read', 'admin.trial.claim', 'admin.trial.status'],
      };
      const trial = (id, status, extra = {}) => ({
        id,
        code: `TR-${id}`,
        fullName: `Khách ${id}`,
        phone: '0901000001',
        email: 'fixture@example.test',
        need: 'Quản lý khách sạn và buồng phòng',
        note: 'Nội dung đầy đủ cho phần chi tiết',
        status,
        claimedByAgencyId: status === 'OPEN' ? null : 'fx-agency-a',
        claimedByAgencyName: status === 'OPEN' ? null : 'Đối tác Mộc Lam',
        claimedAt: status === 'OPEN' ? null : now,
        cancelReason: null,
        cancelNote: null,
        createdAt: now,
        updatedAt: now,
        ...extra,
      });
      const rows = [
        ...Array.from({ length: 26 }, (_, i) => trial(`open-${String(i).padStart(2, '0')}`, 'OPEN')),
        trial('mine', 'CLAIMED'),
        trial('theirs', 'CLAIMED', {
          claimedByAgencyId: 'fx-agency-b',
          claimedByAgencyName: 'Đối tác khác',
          phone: null,
          email: null,
        }),
        trial('done', 'COMPLETED'),
        trial('old', 'COMPLETED', { updatedAt: '2020-01-01T00:00:00Z' }),
      ];
      await rememberConsoleSession(screen, origin, session);
      await screen.route('**/api/**', (route) => {
        const url = new URL(route.request().url());
        const base = '/api/support/trial-requests';
        if (url.pathname === base) {
          const q = url.searchParams;
          reads.push(Object.fromEntries(q));
          const needle = (q.get('search') ?? '').toLowerCase();
          const visible = rows.filter((r) => {
            const time = r.status === 'OPEN' ? r.createdAt : r.status === 'CLAIMED' ? r.claimedAt : r.updatedAt;
            return (
              (q.get('mine') !== 'true' || r.claimedByAgencyId === agency.id) &&
              (!q.get('from') || Date.parse(time) >= Date.parse(q.get('from'))) &&
              (!q.get('to') || Date.parse(time) < Date.parse(q.get('to'))) &&
              `${r.fullName} ${r.code} ${r.phone ?? ''} ${r.email ?? ''} ${r.need}`.toLowerCase().includes(needle)
            );
          });
          const selected = visible.filter((r) => !q.get('status') || r.status === q.get('status'));
          const index = Number(q.get('page') ?? 0),
            size = Number(q.get('size') ?? 20);
          return route.fulfill({
            json: {
              ...trialPage(visible),
              items: selected.slice(index * size, (index + 1) * size),
              page: index,
              size,
              total: selected.length,
              hasNext: (index + 1) * size < selected.length,
            },
          });
        }
        if (url.pathname.startsWith(base + '/')) {
          const [, id, action] = url.pathname.slice(base.length).split('/');
          const row = rows.find((r) => r.id === id);
          if (action === 'claim')
            Object.assign(row, {
              status: 'CLAIMED',
              claimedByAgencyId: agency.id,
              claimedByAgencyName: 'Đối tác Mộc Lam',
              claimedAt: now,
              updatedAt: now,
            });
          if (action === 'status') Object.assign(row, route.request().postDataJSON(), { updatedAt: now });
          return route.fulfill({ json: row });
        }
        return serve(route, agency, access, unanswered);
      });
      await screen.goto(`${origin}/provider/trial-requests`);
      const main = screen.getByRole('main');
      await main.getByRole('button', { name: 'Kanban', exact: true }).click();
      const open = main.getByRole('region', { name: 'Chờ nhận', exact: true });
      const claimed = main.getByRole('region', { name: 'Đã nhận', exact: true });
      const completed = main.getByRole('region', { name: 'Đã hoàn thành', exact: true });
      await open.locator('[data-kanban-card="open-00"]').waitFor();
      await completed.locator('[data-kanban-card="done"]').waitFor();
      expect(await open.locator('article').count()).toBe(20);
      expect(await open.getByLabel('Số đăng ký').innerText()).toBe('26');
      expect(await completed.locator('article').count()).toBe(1);
      expect(reads.filter((r) => r.status === 'OPEN').every((r) => !r.from && r.size === '20')).toBe(true);
      expect(await main.getByRole('button', { name: 'Tôi phụ trách', exact: true }).count()).toBe(0);
      const searchBox = await main.getByRole('textbox', { name: 'Tìm đăng ký dùng thử' }).boundingBox();
      const timeBox = await main.getByRole('button', { name: 'Lọc', exact: true }).boundingBox();
      const refreshBox = await main.getByRole('button', { name: 'Làm mới', exact: true }).boundingBox();
      expect(Math.abs(searchBox.y + searchBox.height / 2 - (timeBox.y + timeBox.height / 2))).toBeLessThan(2);
      expect(Math.abs(timeBox.y - refreshBox.y)).toBeLessThan(2);
      expect(timeBox.x).toBeGreaterThan(searchBox.x);
      expect(refreshBox.x).toBeGreaterThan(timeBox.x);
      await main.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await main.getByRole('button', { name: 'Khách open-00', exact: true }).waitFor();
      await main.getByRole('button', { name: 'Kanban', exact: true }).click();
      await screen.reload();
      await open.locator('[data-kanban-card="open-00"]').waitFor();
      expect(reads.every((query) => !query.mine)).toBe(true);
      // Defensive UI coverage: even if an older server returns another Agency's card, its actions stay unavailable.
      await claimed.locator('[data-kanban-card="theirs"]').waitFor();
      expect(await open.getByLabel('Số đăng ký').innerText()).toBe('26');
      await open.getByRole('button', { name: 'Tải thêm', exact: true }).click();
      await open.locator('[data-kanban-card="open-25"]').waitFor();
      expect(await open.locator('article').count()).toBe(26);
      expect(await claimed.locator('[data-kanban-card="theirs"]').innerText()).toContain('Liên hệ: Đã ẩn');
      expect(
        await claimed
          .locator('[data-kanban-card="theirs"]')
          .getByRole('button', { name: /Thao tác/ })
          .count(),
      ).toBe(0);
      await open.locator('[data-kanban-card="open-00"]').getByRole('button', { name: 'Nhận', exact: true }).click();
      const moved = claimed.locator('[data-kanban-card="open-00"]');
      await moved.waitFor();
      // Both columns refetch after claiming; the new column can finish before the old one.
      await open.locator('[data-kanban-card="open-00"]').waitFor({ state: 'detached' });
      expect(await open.locator('[data-kanban-card="open-00"]').count()).toBe(0);
      await moved.getByRole('button', { name: /Thao tác/ }).click();
      await screen.getByRole('menuitem', { name: 'Hoàn thành', exact: true }).click();
      await completed.locator('[data-kanban-card="open-00"]').waitFor();
      // The shared board uses real pointer drops; another Agency's card is never draggable.
      expect(await claimed.locator('[data-kanban-card="theirs"]').getByRole('button', { name: /^Kéo / }).count()).toBe(
        0,
      );
      // Start from the clickable title, not the grip; dropping must not also open details.
      const handle = open
        .locator('[data-kanban-card="open-02"]')
        .getByRole('button', { name: 'Khách open-02', exact: true });
      await handle.scrollIntoViewIfNeeded();
      const start = await handle.boundingBox(),
        destination = await claimed.boundingBox();
      await screen.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
      await screen.mouse.down();
      await screen.mouse.move(destination.x + destination.width / 2, destination.y + 160, { steps: 20 });
      await claimed.getByText('Thả để nhận phụ trách', { exact: true }).waitFor();
      await screen.mouse.up();
      await claimed.locator('[data-kanban-card="open-02"]').waitFor();
      await open.locator('[data-kanban-card="open-02"]').waitFor({ state: 'detached' });
      expect(await screen.getByRole('dialog').count()).toBe(0);
      // A private column range overrides the common range and returns historical closed work.
      await completed.getByRole('combobox').click();
      await screen.getByRole('option', { name: 'Tất cả', exact: true }).click();
      await completed.locator('[data-kanban-card="old"]').waitFor();
      await completed
        .locator('[data-kanban-card="old"]')
        .getByRole('button', { name: 'Khách old', exact: true })
        .click();
      const detail = screen.getByRole('dialog', { name: 'Khách old' });
      await detail.waitFor();
      expect(await detail.innerText()).toContain('Nội dung đầy đủ cho phần chi tiết');
      await screen.keyboard.press('Escape');
      await screen.reload();
      await completed.locator('[data-kanban-card="old"]').waitFor();
      expect(await main.getByRole('button', { name: 'Kanban', exact: true }).getAttribute('aria-pressed')).toBe('true');
      await main.getByRole('textbox', { name: 'Tìm đăng ký dùng thử' }).fill('Khách mine');
      await claimed.locator('[data-kanban-card="mine"]').waitFor();
      await screen.waitForFunction(() => globalThis.document.querySelectorAll('[data-kanban-card]').length === 1);
      await main.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await main.getByRole('button', { name: 'Khách mine', exact: true }).waitFor();
      expect(await main.getByRole('textbox', { name: 'Tìm đăng ký dùng thử' }).inputValue()).toBe('Khách mine');
      await main.getByRole('button', { name: 'Thao tác cho Khách mine', exact: true }).click();
      await screen.getByRole('menuitem', { name: 'Hủy đăng ký', exact: true }).click();
      const cancelDialog = screen.getByRole('dialog', { name: 'Hủy đăng ký của Khách mine?' });
      await cancelDialog.getByRole('combobox', { name: 'Lý do hủy' }).click();
      await screen.getByRole('option', { name: 'Lý do khác', exact: true }).click();
      // D1: confirming "Lý do khác" without a description explains it on the field instead of a locked button.
      await cancelDialog.getByRole('button', { name: 'Xác nhận hủy' }).click();
      await cancelDialog.getByText('Nhập mô tả khi chọn Lý do khác.', { exact: true }).waitFor();
      await cancelDialog.getByRole('textbox', { name: 'Mô tả' }).fill('Khách đề nghị liên hệ vào đợt sau');
      await cancelDialog.getByRole('button', { name: 'Xác nhận hủy' }).click();
      await cancelDialog.waitFor({ state: 'hidden' });
      await main.getByRole('textbox', { name: 'Tìm đăng ký dùng thử' }).fill('');
      await main.getByRole('button', { name: 'Kanban', exact: true }).click();
      await open.locator('[data-kanban-card="open-01"]').waitFor();
      const directory = resolve('test-results/provider-pages-browser');
      await mkdir(directory, { recursive: true });
      for (const width of [1280, 1440, 390, 360]) {
        await screen.setViewportSize({ width, height: 1000 });
        if (width < 1024) {
          // Wait for the responsive drawer to finish closing before asserting or capturing its layout.
          await screen.waitForFunction(() => {
            const sidebar = globalThis.document.querySelector('aside[aria-hidden="true"]');
            return sidebar && sidebar.getBoundingClientRect().right <= 1;
          });
          const bounds = await open.boundingBox();
          expect(bounds.x).toBeGreaterThanOrEqual(0);
          expect(bounds.width).toBeGreaterThan(270);
          expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
        }
        expect(
          await screen.evaluate(
            () => globalThis.document.documentElement.scrollWidth <= globalThis.window.innerWidth + 1,
          ),
        ).toBe(true);
        const searchField = await main
          .getByRole('textbox', { name: 'Tìm đăng ký dùng thử' })
          .locator('xpath=ancestor::label[1]')
          .boundingBox();
        const activeView = main.getByRole('button', { name: 'Kanban', exact: true });
        const switcher = await activeView.locator('xpath=ancestor::*[@role="group"][1]').boundingBox();
        expect(switcher.height).toBe(searchField.height);
        expect((await activeView.boundingBox()).height).toBe(width < 640 ? 44 : 40);
        if (width < 1024) {
          expect((await open.locator('article').first().boundingBox()).y).toBeLessThan(350);
          await open.getByRole('button', { name: 'Lọc Chờ nhận', exact: true }).click();
          await open.getByRole('combobox').waitFor();
          await open.getByRole('button', { name: 'Lọc Chờ nhận', exact: true }).click();
        }
        await screen.mouse.move(0, 0);
        await screen.screenshot({ path: resolve(directory, `agency-kanban-${width}.png`), fullPage: true });
      }
      expect(errors).toEqual([]);
      expect(unanswered.filter((path) => !path.endsWith('/stream'))).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'keeps repeated trial read failures inline, preserves cached cards and recovers without toast spam',
  async () => {
    // The trial list is refused with a 503 on purpose, after an old-schema answer the app does not count.
    expectReports('api_5xx');
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const screen = await browser.newPage({ locale: 'vi-VN' });
      const agency = {
        type: 'AGENCY',
        id: 'fx-agency-a',
        accommodationId: null,
        email: 'moclam.partner@example.test',
        name: 'Đối tác Mộc Lam',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const access = {
        ...accounts[0],
        permissionCodes: ['admin.trial.read', 'admin.trial.claim', 'admin.trial.status'],
      };
      const unanswered = [];
      let failure = 'schema';
      let reads = 0;
      await rememberConsoleSession(screen, origin, session);
      await screen.route('**/api/**', (route) => {
        if (new URL(route.request().url()).pathname === '/api/support/trial-requests') {
          reads++;
          // Reproduce the deployed old BE contract, then a real server outage.
          if (failure === 'schema') return route.fulfill({ json: page([]) });
          if (failure === 'server') return route.fulfill({ status: 503, json: { code: 'INTERNAL_ERROR' } });
        }
        return serve(route, agency, access, unanswered);
      });
      await screen.goto(`${origin}/provider/trial-requests`);
      const main = screen.getByRole('main');
      const initialError = 'Chưa tải được danh sách đăng ký dùng thử.';
      const staleError = 'Chưa cập nhật được đăng ký. Đang hiển thị dữ liệu đã tải trước đó.';
      await main.getByText(initialError, { exact: true }).waitFor();
      await main.getByRole('button', { name: 'Kanban', exact: true }).click();
      const visiblePanel = main.locator('[data-workspace-panel]:not([hidden])');
      await expect
        .poll(() => visiblePanel.locator('[data-kanban-column]').filter({ hasText: initialError }).count())
        .toBe(4);
      const before = reads;
      // Two real polling periods must not produce notifications on any column.
      await screen.waitForTimeout(32000);
      expect(reads).toBeGreaterThanOrEqual(before + 8);
      expect(await screen.locator('[data-toast-layer]').innerText()).toBe('');
      expect(await screen.getByText('Không thực hiện được thao tác. Vui lòng thử lại.', { exact: true }).count()).toBe(
        0,
      );
      failure = '';
      await main.getByRole('button', { name: 'Làm mới', exact: true }).click();
      const open = main.getByRole('region', { name: 'Đã nhận', exact: true });
      await open.locator('article').first().waitFor();
      await main.getByText(initialError, { exact: true }).first().waitFor({ state: 'hidden' });
      const cardCount = await open.locator('article').count();
      failure = 'server';
      await main.getByRole('button', { name: 'Làm mới', exact: true }).click();
      await open.getByText(staleError, { exact: true }).waitFor();
      expect(await open.locator('article').count()).toBe(cardCount);
      expect(await screen.locator('[data-toast-layer]').innerText()).toBe('');
      failure = '';
      await open.getByRole('button', { name: 'Thử lại', exact: true }).click();
      await open.getByText(staleError, { exact: true }).waitFor({ state: 'hidden' });
      await main.getByRole('button', { name: 'Danh sách', exact: true }).click();
      await main.getByRole('button', { name: 'Lê Minh Châu', exact: true }).waitFor();
      failure = 'schema';
      await main.getByRole('button', { name: 'Làm mới', exact: true }).click();
      await visiblePanel.getByText(staleError, { exact: true }).waitFor();
      expect(await main.getByRole('button', { name: 'Lê Minh Châu', exact: true }).count()).toBe(1);
      expect(await screen.locator('[data-toast-layer]').innerText()).toBe('');
      failure = '';
      await main.getByRole('button', { name: 'Thử lại', exact: true }).click();
      await visiblePanel.getByText(staleError, { exact: true }).waitFor({ state: 'hidden' });
      expect(unanswered.filter((path) => !path.endsWith('/stream'))).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  120000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'manages payment QR without a payment confirmation flow and preserves Business shared limits',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const screen = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN' });
      const identity = {
        type: 'ADMIN',
        id: 'fx-admin',
        accommodationId: null,
        email: 'admin@example.test',
        name: 'Hà Vy',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const access = { ...accounts[1], permissionCodes: ['admin.agency.read', 'admin.agency.update'] };
      const unanswered = [];
      let stored = null;
      let puts = 0;
      let deletes = 0;
      const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYhoAAAAASUVORK5CYII=';
      await screen.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/notification/admin/stream')
          return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': fixture heartbeat\n\n' });
        if (path === '/api/subscriptions/plans')
          return route.fulfill({
            json: [
              {
                versionId: 'starter-v1',
                code: 'STARTER',
                name: 'Starter',
                propertyLimit: 1,
                roomLimit: 20,
                staffLimit: 5,
                prices: [{ months: 1, amount: 299000, currency: 'VND' }],
              },
              {
                versionId: 'business-v1',
                code: 'BUSINESS',
                name: 'Business',
                propertyLimit: 2,
                roomLimit: 100,
                staffLimit: 50,
                prices: [{ months: 1, amount: 590000, currency: 'VND' }],
              },
              {
                versionId: 'enterprise-v1',
                code: 'ENTERPRISE',
                name: 'Enterprise',
                propertyLimit: null,
                roomLimit: null,
                staffLimit: null,
                prices: [],
              },
            ],
          });
        if (path === '/api/subscriptions/payment-qr-scopes')
          return route.fulfill({ json: [{ id: 'fx-agency-a', name: 'Đối tác Mộc Lam' }] });
        if (path === '/api/subscriptions/payment-qrs/company') {
          if (route.request().method() === 'PUT') {
            const body = route.request().postDataJSON();
            expect(body.expectedRevision).toBe(stored?.revision ?? null);
            puts++;
            stored = {
              scope: 'company',
              agencyId: null,
              label: body.label,
              imageDataUrl: 'data:image/png;base64,' + body.imageBase64,
              revision: '11111111-1111-4111-8111-111111111111',
              updatedAt: now,
            };
          }
          if (route.request().method() === 'DELETE') {
            expect(new URL(route.request().url()).searchParams.get('expectedRevision')).toBe(stored.revision);
            deletes++;
            stored = null;
            return route.fulfill({ status: 204 });
          }
          return route.fulfill({ json: { qr: stored } });
        }
        return serve(route, identity, access, unanswered);
      });
      await rememberConsoleSession(screen, origin, session);
      await screen.goto(`${origin}/admin/subscriptions`);
      await screen.getByRole('tab', { name: 'Danh mục gói', exact: true }).waitFor();
      const business = screen.getByRole('row').filter({ hasText: 'Business' });
      expect(await business.innerText()).toContain('100');
      expect(await business.getByRole('cell').nth(2).innerText()).toBe('2 cơ sở · 100 phòng · 50 nhân viên');
      await business.getByRole('button', { name: 'Thao tác cho Business', exact: true }).click();
      await screen.getByRole('menuitem', { name: 'Chỉnh sửa', exact: true }).click();
      const contract = screen.getByRole('switch', { name: 'Theo hợp đồng', exact: true });
      await contract.click();
      await screen.getByText('Nhập hạn mức cụ thể khi gán gói cho khách hàng.', { exact: true }).waitFor();
      await contract.click();
      expect(await screen.getByRole('spinbutton', { name: /^Cơ sở/ }).inputValue()).toBe('2');
      expect(await screen.getByRole('spinbutton', { name: /^Phòng/ }).inputValue()).toBe('100');
      expect(await screen.getByRole('spinbutton', { name: /^Nhân viên/ }).inputValue()).toBe('50');
      expect(
        (await screen.getByRole('textbox', { name: '1 tháng (VND)', exact: true }).inputValue()).replace(/\D/g, ''),
      ).toBe('590000');
      await screen.getByRole('button', { name: '← Danh mục gói', exact: true }).click();
      await screen.getByRole('tab', { name: 'QR thanh toán', exact: true }).click();
      await screen.getByText('Chưa cấu hình QR thanh toán.', { exact: true }).waitFor();
      await screen.getByRole('button', { name: 'Thêm QR', exact: true }).click();
      const dialog = screen.getByRole('dialog', { name: 'QR thanh toán', exact: true });
      await dialog.waitFor();
      await dialog.getByRole('textbox').fill('Tài khoản tổng StayFlow');
      await dialog.locator('input[type=file]').setInputFiles({
        name: 'damaged.png',
        mimeType: 'image/png',
        buffer: Buffer.from('Not an image'),
      });
      await screen
        .getByText('Ảnh QR không hợp lệ. Hãy chọn lại ảnh PNG hoặc JPEG dưới 1 MB.', { exact: true })
        .waitFor();
      // D1: saving a damaged image is pressable and keeps the image problem on the field; nothing is stored.
      await dialog.getByRole('button', { name: 'Lưu QR', exact: true }).click();
      await dialog
        .getByRole('group', { name: 'Ảnh QR', exact: true })
        .getByText('Ảnh QR không hợp lệ. Hãy chọn lại ảnh PNG hoặc JPEG dưới 1 MB.', { exact: true })
        .waitFor();
      expect(await dialog.getByRole('img', { name: 'Xem trước QR', exact: true }).count()).toBe(0);
      expect(puts).toBe(0);
      await dialog
        .locator('input[type=file]')
        .setInputFiles({ name: 'qr-fixture.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
      await dialog.getByRole('img', { name: 'Xem trước QR', exact: true }).waitFor();
      const save = dialog.getByRole('button', { name: 'Lưu QR', exact: true });
      const footer = await save.boundingBox();
      expect(footer.y + footer.height).toBeLessThanOrEqual(900);
      await save.click();
      await dialog.waitFor({ state: 'detached' });
      await screen.getByRole('img', { name: 'QR thanh toán', exact: true }).waitFor();
      expect(
        await screen.getByRole('img', { name: 'QR thanh toán', exact: true }).evaluate((image) => image.naturalWidth),
      ).toBeGreaterThan(0);
      expect(puts).toBe(1);
      expect(await screen.getByText('Chờ thanh toán', { exact: true }).count()).toBe(0);
      await screen.getByRole('button', { name: 'Sửa QR', exact: true }).click();
      await dialog.getByRole('button', { name: 'Xóa QR', exact: true }).click();
      const deletion = screen.getByRole('dialog', { name: 'Xóa QR thanh toán', exact: true });
      await deletion
        .getByText('QR này sẽ không còn hiển thị cho khách hàng. Gói đang dùng không thay đổi.', { exact: true })
        .waitFor();
      await deletion.getByRole('button', { name: 'Xóa QR', exact: true }).click();
      await deletion.waitFor({ state: 'detached' });
      await screen.getByText('Chưa cấu hình QR thanh toán.', { exact: true }).waitFor();
      expect(deletes).toBe(1);
      expect(unanswered).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'keeps payment QR read only for Agency and Owner even with Agency update grants',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      for (const type of ['AGENCY', 'OWNER']) {
        const screen = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN' });
        const identity = {
          type,
          id: type === 'OWNER' ? 'fx-owner-a' : 'fx-agency-a',
          accommodationId: null,
          email: 'reader@example.test',
          name: 'QR Reader',
          accommodationName: null,
          roomCode: null,
          roleCodes: [],
          permissionCodes: [],
          signedInAt: now,
        };
        const access = {
          ...accounts[0],
          permissionCodes: ['admin.agency.read', 'admin.agency.update', 'admin.client.read'],
        };
        const unanswered = [];
        const writes = [];
        const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYhoAAAAASUVORK5CYII=';
        await screen.route('**/api/**', async (route) => {
          const path = new URL(route.request().url()).pathname;
          if (path.startsWith('/api/subscriptions/') && route.request().method() !== 'GET') {
            writes.push(path);
            return route.fulfill({ status: 403, json: { code: 'PERMISSION_DENIED' } });
          }
          if (path.endsWith('/stream'))
            return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': fixture heartbeat\n\n' });
          if (path === '/api/subscriptions/plans')
            return route.fulfill({
              json: [
                {
                  versionId: 'business-v2',
                  code: 'BUSINESS',
                  name: 'Business',
                  propertyLimit: 2,
                  roomLimit: 100,
                  staffLimit: 50,
                  prices: [{ months: 1, amount: 299000, currency: 'VND' }],
                },
              ],
            });
          if (path === '/api/subscriptions/payment-qr-scopes')
            return route.fulfill({ json: [{ id: 'fx-agency-a', name: 'Đối tác Mộc Lam' }] });
          if (path === '/api/subscriptions/assignments') {
            const subscriptions = [
              {
                id: 'subscription-business',
                ownerId: 'fx-owner-a',
                planCode: 'BUSINESS',
                revision: 'assignment-v1',
                accommodationIds: ['fx-hotel-a'],
                contractPropertyLimit: null,
                contractRoomLimit: null,
                contractStaffLimit: null,
                updatedAt: now,
                startsAt: now,
                expiresAt: '2099-01-01T00:00:00Z',
              },
            ];
            return route.fulfill({
              json: new URL(route.request().url()).searchParams.has('usageAccommodationIds')
                ? { subscriptions, usage: [{ accommodationId: 'fx-hotel-a', rooms: 0, staff: 0 }] }
                : subscriptions,
            });
          }
          if (
            path === '/api/subscriptions/payment-qrs/agencies/fx-agency-a' ||
            path === '/api/subscriptions/accommodations/fx-hotel-a/payment-qr'
          )
            return route.fulfill({
              json: {
                qr: {
                  scope: 'agency:fx-agency-a',
                  agencyId: 'fx-agency-a',
                  label: 'StayFlow QR',
                  imageDataUrl: 'data:image/png;base64,' + png,
                  revision: '11111111-1111-4111-8111-111111111111',
                  updatedAt: now,
                },
              },
            });
          if (path === '/api/subscriptions/requests') return route.fulfill({ json: page([]) });
          if (path === '/api/property/accommodations') return route.fulfill({ json: page([hotels[0]]) });
          if (path === '/api/property/accommodations/fx-hotel-a') return route.fulfill({ json: hotels[0] });
          if (path === '/api/notification/accommodations/fx-hotel-a/notifications/unread-count')
            return route.fulfill({ json: { count: 0 } });
          if (path === '/api/notification/accommodations/fx-hotel-a/notifications')
            return route.fulfill({ json: { items: [], nextCursor: null } });
          return serve(route, identity, access, unanswered);
        });
        await rememberConsoleSession(screen, origin, session);
        await screen.goto(`${origin}/${type === 'OWNER' ? 'owner' : 'provider'}/subscriptions`);
        if (type === 'OWNER') {
          // The Owner never sees a payment QR: the plan page is these three tabs, and the Agency owns the QR.
          await screen.getByRole('tab', { name: 'Chọn gói sử dụng', exact: true }).waitFor();
          expect(await screen.getByRole('tab').allInnerTexts()).toEqual([
            'Chọn gói sử dụng',
            'Gói thuê bao của tôi',
            'Yêu cầu gói',
          ]);
          for (const name of ['QR thanh toán', 'Phạm vi sử dụng', 'Danh mục gói'])
            expect(await screen.getByRole('tab', { name, exact: true }).count()).toBe(0);
          await screen.getByRole('tab', { name: 'Gói thuê bao của tôi', exact: true }).click();
          await screen.getByText('Business', { exact: true }).waitFor();
          await screen.getByText(/^Hết hạn lúc$/).waitFor();
          await screen.getByText(/2099/).first().waitFor();
          const limits = screen.getByRole('table', { name: 'Hạn mức dùng chung', exact: true });
          expect(await limits.getByRole('row', { name: /^Phòng\b.*100/ }).count()).toBe(1);
          expect(await limits.getByRole('row', { name: /^Nhân viên\b.*50/ }).count()).toBe(1);
          expect(await screen.getByText('Kiểm tra hạn mức', { exact: true }).count()).toBe(0);
          expect(await screen.getByRole('checkbox').count()).toBe(0);
          await screen.goto(`${origin}/hotel/finance`);
          await screen.waitForURL(`${origin}/owner/subscriptions`);
          expect(await screen.getByRole('img', { name: 'QR thanh toán', exact: true }).count()).toBe(0);
          expect(await screen.locator('input[type=file]').count()).toBe(0);
          expect(await screen.getByRole('dialog').count()).toBe(0);
          expect(writes).toEqual([]);
          expect(unanswered).toEqual([]);
          await screen.close();
          continue;
        }
        expect(await screen.getByRole('tab', { name: 'Chọn gói sử dụng', exact: true }).count()).toBe(0);
        await screen.getByRole('tab', { name: 'QR thanh toán', exact: true }).click();
        await screen.getByRole('img', { name: 'QR thanh toán', exact: true }).waitFor();
        for (const name of ['Thêm QR', 'Sửa QR', 'Xóa QR', 'Lưu QR'])
          expect(await screen.getByRole('button', { name, exact: true }).count()).toBe(0);
        expect(await screen.locator('input[type=file]').count()).toBe(0);
        expect(await screen.getByRole('dialog').count()).toBe(0);
        expect(writes).toEqual([]);
        expect(unanswered).toEqual([]);
        await screen.close();
      }
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'Agency administrator creates a new account directly and has no invitation interface',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const screen = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'vi-VN' });
      const unanswered = [],
        writes = [],
        errors = [],
        members = [];
      screen.on('pageerror', (error) => errors.push(error.message));
      const identity = {
        type: 'AGENCY',
        id: 'fx-agency-a',
        email: 'admin@example.test',
        name: 'Agency administrator',
        accommodationId: null,
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const access = { ...accounts[0], permissionCodes: ['admin.access.read', 'admin.access.update'] };
      await screen.route('**/api/**', (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/notification/agency/stream')
          return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': fixture heartbeat\n\n' });
        if (path === '/api/agency/workspace')
          return route.fulfill({
            json: {
              organizationId: 'fx-agency-a',
              name: 'Agency',
              currentMembershipId: 'admin-member',
              canManage: true,
              canAssign: false,
              members: [
                {
                  id: 'admin-member',
                  accountId: identity.id,
                  name: identity.name,
                  email: identity.email,
                  administrator: true,
                  active: true,
                  joinedAt: now,
                  phone: null,
                  updatedAt: now,
                  role: 'ADMINISTRATOR',
                },
                ...members,
              ],
            },
          });
        if (path === '/api/agency/workspace/members' && route.request().method() === 'POST') {
          const body = route.request().postDataJSON();
          writes.push({ path, name: body.name, role: body.role, organizationId: body.organizationId });
          const result = {
            id: 'new-member',
            accountId: 'new-account',
            name: body.name,
            email: body.email,
            administrator: false,
            active: true,
            joinedAt: now,
            phone: null,
            updatedAt: now,
            role: body.role,
          };
          members.push(result);
          return route.fulfill({ status: 201, json: result });
        }
        if (path === '/api/agency/workspace/members/new-member' && route.request().method() === 'PUT') {
          const body = route.request().postDataJSON();
          Object.assign(members[0], {
            name: body.name,
            email: body.email,
            phone: body.phone,
            updatedAt: '2026-10-27T00:00:00Z',
          });
          writes.push({ path, name: body.name, expectedUpdatedAt: body.expectedUpdatedAt });
          return route.fulfill({ json: members[0] });
        }
        if (path === '/api/agency/workspace/members/new-member/status' && route.request().method() === 'PUT') {
          const body = route.request().postDataJSON();
          Object.assign(members[0], { active: body.active, updatedAt: '2026-10-28T00:00:00Z' });
          writes.push({ path, active: body.active, expectedUpdatedAt: body.expectedUpdatedAt });
          return route.fulfill({ json: members[0] });
        }
        return serve(route, identity, access, unanswered);
      });
      await rememberConsoleSession(screen, origin, session);
      await screen.goto(`${origin}/provider/team`);
      await screen.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
      const editor = screen.getByRole('dialog', { name: 'Tạo tài khoản thành viên', exact: true });
      await editor.getByRole('textbox', { name: 'Họ và tên', exact: true }).fill('Nguyễn Hương');
      await editor.getByRole('textbox', { name: 'Email đăng nhập', exact: true }).fill('new-member@example.test');
      await editor.locator('input[type=password]').fill('fixture-password-123');
      expect(await screen.getByRole('tab', { name: 'Lời mời', exact: true }).count()).toBe(0);
      expect(await screen.getByRole('button', { name: 'Mời thành viên', exact: true }).count()).toBe(0);
      expect(
        await screen.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.window.innerWidth),
      ).toBe(true);
      const directory = resolve('test-results/provider-pages-browser');
      await mkdir(directory, { recursive: true });
      // Credential fields are masked in saved UI evidence.
      await screen.screenshot({
        path: resolve(directory, 'agency-member-create-390.png'),
        animations: 'disabled',
        mask: [editor.locator('input[type=password]')],
      });
      await editor.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
      await editor.waitFor({ state: 'hidden' });
      await screen.getByText('new-member@example.test', { exact: true }).waitFor();
      expect(writes).toEqual([
        {
          path: '/api/agency/workspace/members',
          name: 'Nguyễn Hương',
          role: 'CUSTOMER_CARE',
          organizationId: undefined,
        },
      ]);
      // A stored address accepted before the stricter login rule still permits name and phone edits.
      members[0].email = 'legacy@partner.123';
      await screen.reload();
      await screen.getByText('legacy@partner.123', { exact: true }).waitFor();
      await screen.getByRole('button', { name: 'Thao tác cho Nguyễn Hương', exact: true }).click();
      await screen.getByRole('menuitem', { name: 'Sửa thông tin', exact: true }).click();
      const edit = screen.getByRole('dialog', { name: 'Sửa tài khoản thành viên', exact: true });
      expect(await edit.locator('input[type=password]').count()).toBe(0);
      await edit.getByRole('textbox', { name: 'Họ và tên', exact: true }).fill('Nguyễn Hương Linh');
      await edit.getByRole('textbox', { name: 'Số điện thoại', exact: true }).fill('0901234567');
      expect(await edit.getByRole('textbox', { name: 'Email đăng nhập', exact: true }).inputValue()).toBe(
        'legacy@partner.123',
      );
      await screen.screenshot({ path: resolve(directory, 'agency-member-edit-390.png'), animations: 'disabled' });
      await edit.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
      await edit.waitFor({ state: 'hidden' });
      expect(members[0].email).toBe('legacy@partner.123');
      if (process.env.FE_BROWSER_REPORT_DIR) {
        await mkdir(process.env.FE_BROWSER_REPORT_DIR, { recursive: true });
        await screen.screenshot({ path: resolve(process.env.FE_BROWSER_REPORT_DIR, 'agency-legacy-email-saved.png') });
      }
      await screen.getByRole('button', { name: 'Thao tác cho Nguyễn Hương Linh', exact: true }).click();
      await screen.getByRole('menuitem', { name: 'Khóa tài khoản', exact: true }).click();
      const status = screen.getByRole('dialog', { name: 'Khóa tài khoản', exact: true });
      await status.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await status.waitFor({ state: 'hidden' });
      await screen.getByText('Tạm ngưng', { exact: true }).waitFor();
      expect(writes.slice(1)).toEqual([
        { path: '/api/agency/workspace/members/new-member', name: 'Nguyễn Hương Linh', expectedUpdatedAt: now },
        {
          path: '/api/agency/workspace/members/new-member/status',
          active: false,
          expectedUpdatedAt: '2026-10-27T00:00:00Z',
        },
      ]);
      expect(errors).toEqual([]);
      expect(unanswered).toEqual([]);
      await screen.close();
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'Agency conversation reuses DiUI and preserves retries, mentions, edits, read state and narrow layout',
  async () => {
    // The first send is refused with a 503 on purpose.
    expectReports('api_5xx');
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const screen = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN' });
      const unanswered = [],
        errors = [],
        sends = [],
        reads = [];
      screen.on('pageerror', (error) => errors.push(error.message));
      const identity = {
        type: 'AGENCY',
        id: 'fx-agency-a',
        email: 'advisor@example.test',
        name: 'Nguyễn Hương',
        accommodationId: null,
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const access = { ...accounts[0], permissionCodes: ['admin.communication.read', 'admin.communication.send'] };
      const members = [
        {
          id: 'current-member',
          accountId: identity.id,
          name: identity.name,
          email: identity.email,
          role: 'CONSULTANT',
          administrator: false,
          active: true,
          joinedAt: now,
          updatedAt: now,
          phone: null,
        },
        {
          id: 'care-member',
          accountId: 'care-person',
          name: 'Lê Ngọc Mai',
          email: 'care@example.test',
          role: 'CUSTOMER_CARE',
          administrator: false,
          active: true,
          joinedAt: now,
          updatedAt: now,
          phone: null,
        },
      ];
      const messages = [
        {
          id: 'welcome',
          senderMembershipId: 'care-member',
          senderName: 'Lê Ngọc Mai',
          body: 'Khách sạn Hoàng Gia cần hướng dẫn phân quyền cho lễ tân. Mình đã ghi chú vào hồ sơ khách hàng.',
          clientMessageId: 'welcome',
          createdAt: now,
          updatedAt: now,
          mentionedMembershipIds: [],
          attachments: [],
        },
      ];
      let failOnce = true,
        denied = false;
      await screen.route('**/api/**', (route) => {
        const path = new URL(route.request().url()).pathname;
        const method = route.request().method();
        if (path === '/api/notification/agency/stream')
          return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': heartbeat\n\n' });
        if (path === '/api/agency/workspace')
          return route.fulfill({
            json: {
              organizationId: 'org',
              name: 'Agency Mộc Lam',
              currentMembershipId: 'current-member',
              canManage: false,
              canAssign: false,
              members,
            },
          });
        if (path === '/api/communication/agency/stream')
          return route.fulfill({
            status: 200,
            contentType: 'text/event-stream',
            body: 'event: resync\ndata: {"channelId":"agency:org"}\n\n',
          });
        if (path === '/api/communication/agency')
          return denied
            ? route.fulfill({ status: 403, json: { code: 'COMMUNICATION_FORBIDDEN' } })
            : route.fulfill({
                json: {
                  organizationId: 'org',
                  currentMembershipId: 'current-member',
                  items: messages,
                  nextBeforeId: null,
                  unreadCount: reads.length ? 0 : 1,
                },
              });
        if (path === '/api/communication/agency/read') {
          reads.push(route.request().postDataJSON().messageId);
          return route.fulfill({ status: 204 });
        }
        if (path === '/api/communication/agency/messages/photo-only/attachments/photo')
          return route.fulfill({
            contentType: 'image/png',
            body: Buffer.from(
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYhoAAAAASUVORK5CYII=',
              'base64',
            ),
          });
        if (path === '/api/communication/agency/messages' && method === 'POST') {
          const body = route.request().postDataJSON();
          sends.push(body);
          if (failOnce) {
            failOnce = false;
            return route.fulfill({ status: 503, json: { code: 'COMMUNICATION_UNAVAILABLE' } });
          }
          const result = {
            ...body,
            id: 'sent',
            senderMembershipId: 'current-member',
            senderName: identity.name,
            createdAt: now,
            updatedAt: now,
            attachments: [],
          };
          messages.push(result);
          return route.fulfill({ json: result });
        }
        if (path === '/api/communication/agency/messages/sent' && method === 'PATCH') {
          const body = route.request().postDataJSON();
          expect(body.expectedUpdatedAt).toBe(now);
          Object.assign(messages[1], { body: body.body, updatedAt: later });
          return route.fulfill({ json: messages[1] });
        }
        return serve(route, identity, access, unanswered);
      });
      await rememberConsoleSession(screen, origin, session);
      await screen.goto(`${origin}/provider/conversation`);
      const chat = screen.getByRole('region', { name: 'Trao đổi Agency', exact: true });
      await chat.getByText('Agency Mộc Lam', { exact: true }).waitFor();
      await expect.poll(() => reads.includes('welcome')).toBe(true);
      const composer = chat.getByRole('textbox', { name: 'Tin nhắn', exact: true });
      await composer.fill('Dòng đầu');
      const initialHeight = (await composer.boundingBox()).height;
      await composer.press('Shift+Enter');
      await composer.pressSequentially('Dòng tiếp theo');
      expect(await composer.inputValue()).toBe('Dòng đầu\nDòng tiếp theo');
      expect((await composer.boundingBox()).height).toBeGreaterThan(initialHeight);
      expect(sends).toHaveLength(0);
      await composer.fill('@nguyen huong');
      await chat.getByRole('option', { name: /Nguyễn Hương/ }).waitFor();
      await composer.press('Enter');
      expect(await composer.inputValue()).toBe('@Nguyễn Hương ');
      await composer.fill('@le ngoc');
      await chat.getByRole('option', { name: /Lê Ngọc Mai/ }).waitFor();
      await composer.press('Enter');
      expect(sends).toHaveLength(0);
      expect(await composer.inputValue()).toBe('@Lê Ngọc Mai ');
      await composer.pressSequentially('Mình sẽ liên hệ khách hàng vào 15 giờ.');
      await chat.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click();
      await expect.poll(() => sends.length).toBe(1);
      // Observing the request does not mean its failure has reached the composer.
      // Retry only after the user sees the error and the mutation releases its lock.
      await screen.getByText('Chưa thể hoàn tất thao tác. Vui lòng thử lại.', { exact: true }).waitFor();
      await chat.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).waitFor({ state: 'visible' });
      await composer.press('Enter');
      await expect.poll(() => sends.length).toBe(2);
      expect(sends[0].clientMessageId).toBe(sends[1].clientMessageId);
      expect(sends[1].mentionedMembershipIds).toEqual(['care-member']);
      expect(sends[1].organizationId).toBeUndefined();
      await chat.getByText('@Lê Ngọc Mai Mình sẽ liên hệ khách hàng vào 15 giờ.', { exact: true }).waitFor();
      const mentionStyle = await chat.getByText('@Lê Ngọc Mai', { exact: true }).evaluate((node) => ({
        weight: globalThis.getComputedStyle(node).fontWeight,
        color: globalThis.getComputedStyle(node).color,
        bodyColor: globalThis.getComputedStyle(node.parentElement).color,
      }));
      expect(mentionStyle.weight).toBe('600');
      expect(mentionStyle.color).not.toBe(mentionStyle.bodyColor);
      await expect.poll(() => composer.inputValue()).toBe('');
      const expectInlineMessageActions = async (body) => {
        // Read both rectangles in one frame: responsive scroll anchoring may move the history between awaits.
        const { text, menu } = await screen.evaluate(
          ({ text, menu }) => ({
            text: text.getBoundingClientRect().toJSON(),
            menu: menu.getBoundingClientRect().toJSON(),
          }),
          {
            text: await chat.getByText(body, { exact: true }).elementHandle(),
            menu: await chat.getByRole('button', { name: 'Thao tác tin nhắn của bạn', exact: true }).elementHandle(),
          },
        );
        expect(menu.x + menu.width).toBeLessThanOrEqual(text.x);
        expect(menu.y + menu.height / 2).toBeGreaterThanOrEqual(text.y - 10);
        expect(menu.y + menu.height / 2).toBeLessThanOrEqual(text.y + text.height + 10);
      };
      await expectInlineMessageActions('@Lê Ngọc Mai Mình sẽ liên hệ khách hàng vào 15 giờ.');
      await chat.getByRole('button', { name: 'Thao tác tin nhắn của bạn', exact: true }).click();
      await screen.getByRole('menuitem', { name: 'Sửa tin nhắn', exact: true }).click();
      const editor = screen.getByRole('dialog', { name: 'Sửa tin nhắn', exact: true });
      await editor
        .getByRole('textbox', { name: 'Nội dung tin nhắn', exact: true })
        .fill('Đã liên hệ khách và hẹn hướng dẫn lúc 15 giờ.');
      await editor.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
      await editor.waitFor({ state: 'hidden' });
      await chat.getByText('Đã liên hệ khách và hẹn hướng dẫn lúc 15 giờ.', { exact: true }).waitFor();
      const directory = resolve('test-results/provider-pages-browser');
      await mkdir(directory, { recursive: true });
      await screen.screenshot({ path: resolve(directory, 'agency-conversation-1280.png'), animations: 'disabled' });
      await screen.setViewportSize({ width: 390, height: 844 });
      await expectInlineMessageActions('Đã liên hệ khách và hẹn hướng dẫn lúc 15 giờ.');
      await screen.screenshot({ path: resolve(directory, 'agency-conversation-390.png'), animations: 'disabled' });
      await expect
        .poll(() =>
          screen.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.window.innerWidth),
        )
        .toBeLessThanOrEqual(0);
      const sendBox = await chat.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).boundingBox();
      expect(sendBox.y + sendBox.height).toBeLessThanOrEqual(844);
      await screen.screenshot({ path: resolve(directory, 'agency-conversation-390.png'), animations: 'disabled' });
      messages.push({
        ...messages[1],
        id: 'photo-only',
        body: null,
        mentionedMembershipIds: [],
        attachments: [{ id: 'photo', mediaType: 'image/png', originalFilename: 'evidence.png', sizeBytes: 68 }],
      });
      await chat.getByRole('button', { name: 'Làm mới', exact: true }).click();
      const photo = chat.getByRole('button', { name: 'Xem ảnh: evidence.png', exact: true });
      await photo.waitFor();
      await photo.scrollIntoViewIfNeeded();
      const photoLayout = await photo.evaluate((node) => {
        const article = node.closest('article');
        const meta = article.querySelector('header').getBoundingClientRect();
        const media = node.getBoundingClientRect();
        const menu = article.querySelector('button[aria-label="Thao tác tin nhắn của bạn"]').getBoundingClientRect();
        return {
          gap: media.top - meta.bottom,
          menuCenter: menu.top + menu.height / 2,
          top: media.top,
          bottom: media.bottom,
        };
      });
      expect(photoLayout.gap).toBeLessThanOrEqual(8);
      expect(photoLayout.menuCenter).toBeGreaterThanOrEqual(photoLayout.top);
      expect(photoLayout.menuCenter).toBeLessThanOrEqual(photoLayout.bottom);
      expect(
        await screen.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
      ).toBe(true);
      denied = true;
      // A background read can meet the denial first and take the button with the conversation away.
      const refused = screen.getByText('Chưa tải được hội thoại Agency.', { exact: true });
      await Promise.any([chat.getByRole('button', { name: 'Làm mới', exact: true }).click(), refused.waitFor()]);
      await refused.waitFor();
      expect(await screen.getByText('Đã liên hệ khách và hẹn hướng dẫn lúc 15 giờ.', { exact: true }).count()).toBe(0);
      expect(errors).toEqual([]);
      expect(unanswered).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'Owner read-only entitlements hide member and channel mutations without requesting staff access',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const screen = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN' });
      await rememberConsoleSession(screen, origin, session);
      const identity = {
        type: 'OWNER',
        id: 'fx-owner-a',
        accommodationId: null,
        email: 'owner@example.test',
        name: 'Nguyễn Phương Anh',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      let writable = true;
      const forbiddenReads = [];
      const unanswered = [];
      await screen.route('**/api/**', (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (data) => route.fulfill({ json: data });
        if (path === '/api/property/accommodations') return json(page([hotels[0]]));
        if (path === '/api/property/accommodations/fx-hotel-a') return json(hotels[0]);
        if (path === '/api/property/accommodations/fx-hotel-a/owner') return json(hotels[0].owner);
        if (path === '/api/authorization/accommodations/fx-hotel-a/me')
          return json({
            type: 'OWNER',
            id: 'fx-owner-a',
            accommodationId: 'fx-hotel-a',
            revision: null,
            roleCodes: [],
            delegatablePermissionCodes: [],
            permissionCodes: [
              'staff.account.read',
              'communication.channel.read',
              'property.room.read',
              ...(writable ? ['staff.account.create', 'staff.account.update', 'communication.channel.manage'] : []),
            ],
          });
        if (path === '/api/staff/accommodations/fx-hotel-a/staff')
          return json(
            page([
              {
                id: 'fx-staff-a',
                accommodationId: 'fx-hotel-a',
                name: 'Lê Ngọc Mai',
                email: 'mai@example.test',
                phone: null,
                active: true,
                createdAt: now,
                updatedAt: now,
              },
            ]),
          );
        if (path === '/api/communication/accommodations/fx-hotel-a/channels')
          return json({
            items: [
              {
                id: 'fx-channel',
                accommodationId: 'fx-hotel-a',
                name: 'Buồng phòng',
                description: null,
                taskId: null,
                sortOrder: 1,
                active: true,
                voiceOpen: false,
                createdAt: now,
                updatedAt: now,
              },
              {
                id: 'fx-checkout-channel',
                accommodationId: 'fx-hotel-a',
                name: 'Checkout guest chat',
                description: null,
                taskId: null,
                checkoutReservationId: 'fx-stay',
                sortOrder: 2,
                active: true,
                voiceOpen: false,
                createdAt: now,
                updatedAt: now,
              },
            ],
            nextAfterId: null,
          });
        if (path === '/api/notification/accommodations/fx-hotel-a/notifications/unread-count')
          return json({ count: 0 });
        if (path === '/api/notification/accommodations/fx-hotel-a/notifications')
          return json({ items: [], nextCursor: null });
        if (path === '/api/property/accommodations/fx-hotel-a/rooms')
          return json(
            page([
              {
                id: 'fx-room',
                accommodationId: 'fx-hotel-a',
                code: '101',
                name: 'Phòng Hoa Sen',
                floorId: 'private-floor-id',
                roomTypeId: 'private-type-id',
                roomStatusId: 'private-status-id',
                isActive: true,
                createdAt: now,
                updatedAt: now,
              },
            ]),
          );
        if (path.includes('/authorization/') && !path.endsWith('/me')) forbiddenReads.push(path);
        return serve(route, identity, accounts[1], unanswered);
      });
      await screen.goto(`${origin}/owner/members`);
      await screen.getByRole('table').getByText('Lê Ngọc Mai', { exact: true }).waitFor();
      await screen.getByRole('button', { name: 'Tạo thành viên', exact: true }).waitFor();
      // The hotel Owner heads the directory, marked as the viewer and with no member actions.
      const ownerRow = screen.getByRole('row').filter({ hasText: hotels[0].owner.name }).first();
      await ownerRow.getByText('Bạn', { exact: true }).waitFor();
      await ownerRow.getByText('Tài khoản chủ', { exact: true }).waitFor();
      expect(await ownerRow.getByRole('button').count()).toBe(0);
      await screen.getByRole('button', { name: 'Thao tác cho Lê Ngọc Mai', exact: true }).click();
      await screen.getByRole('menuitem', { name: 'Sửa thông tin', exact: true }).waitFor();
      expect(await screen.getByRole('menuitem', { name: 'Quản lý quyền hạn', exact: true }).count()).toBe(0);
      await screen.keyboard.press('Escape');
      await screen.goto(`${origin}/owner/channels`);
      await screen.getByRole('button', { name: 'Thêm kênh', exact: true }).waitFor();
      expect(await screen.getByRole('table').getByText('Checkout guest chat', { exact: true }).count()).toBe(0);
      expect(await screen.getByRole('button', { name: 'Thao tác cho Checkout guest chat', exact: true }).count()).toBe(
        0,
      );
      await screen.getByRole('button', { name: 'Thao tác cho Buồng phòng', exact: true }).click();
      await screen.getByRole('menuitem', { name: 'Sửa kênh', exact: true }).click();
      await screen.getByRole('dialog').waitFor();
      writable = false;
      // A subscription change is observed without signing out when the window is focused again; no timer reads it.
      await screen.evaluate(() =>
        globalThis.document.dispatchEvent(new globalThis.Event('visibilitychange', { bubbles: true })),
      );
      await screen.getByRole('dialog').waitFor({ state: 'hidden', timeout: 10000 });
      expect(await screen.getByRole('button', { name: 'Thêm kênh', exact: true }).count()).toBe(0);
      expect(await screen.getByRole('button', { name: 'Thao tác cho Buồng phòng', exact: true }).count()).toBe(0);
      await screen.goto(`${origin}/owner/members`);
      await screen.getByRole('table').getByText('Lê Ngọc Mai', { exact: true }).waitFor();
      expect(await screen.getByRole('button', { name: 'Tạo thành viên', exact: true }).count()).toBe(0);
      expect(await screen.getByRole('button', { name: 'Thao tác cho Lê Ngọc Mai', exact: true }).count()).toBe(0);
      await screen.goto(`${origin}/owner/rooms`);
      await screen.getByRole('table').getByText('Phòng Hoa Sen', { exact: true }).waitFor();
      expect(await screen.getByRole('button', { name: 'Thêm phòng', exact: true }).count()).toBe(0);
      expect(await screen.getByRole('button', { name: 'Tùy chọn phòng 101', exact: true }).count()).toBe(0);
      expect(await screen.getByRole('main').innerText()).not.toMatch(/private-(floor|type|status)-id/);
      expect(forbiddenReads).toEqual([]);
      expect(unanswered.filter((path) => !path.endsWith('/stream'))).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'Owner hotel switching never carries previous hotel permissions or data into the new scope',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    let releaseAccess;
    const accessGate = new Promise((resolve) => {
      releaseAccess = resolve;
    });
    try {
      browser = await chromium.launch(browserOptions());
      const screen = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN' });
      await rememberConsoleSession(screen, origin, session);
      const identity = {
        type: 'OWNER',
        id: 'fx-owner-a',
        accommodationId: null,
        email: 'owner@example.test',
        name: 'Nguyễn Phương Anh',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const properties = [
        hotels[0],
        { ...hotels[0], id: 'fx-hotel-second', name: 'Khách sạn thứ hai', code: 'SECOND' },
      ];
      const unanswered = [];
      const requests = [];
      const errors = [];
      screen.on('pageerror', (error) => errors.push(error.message));
      await screen.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        requests.push(path);
        const json = (data) => route.fulfill({ json: data });
        if (path === '/api/property/accommodations') return json(page(properties));
        const property = properties.find((item) => path.includes(`/accommodations/${item.id}/`));
        if (property && path.endsWith('/me')) {
          if (property.id === properties[1].id) await accessGate;
          return json({
            type: 'OWNER',
            id: identity.id,
            accommodationId: property.id,
            revision: null,
            roleCodes: [],
            delegatablePermissionCodes: [],
            permissionCodes: [property.id === properties[0].id ? 'staff.account.read' : 'communication.channel.read'],
          });
        }
        if (property && path === `/api/property/accommodations/${property.id}/owner`) return json(property.owner);
        if (path === `/api/staff/accommodations/${properties[0].id}/staff`)
          return json(
            page([
              {
                id: 'fx-staff-a',
                accommodationId: properties[0].id,
                name: 'Lê Ngọc Mai',
                email: 'mai@example.test',
                phone: null,
                active: true,
                createdAt: now,
                updatedAt: now,
              },
            ]),
          );
        if (path === `/api/communication/accommodations/${properties[1].id}/channels`)
          return json({
            items: [
              {
                id: 'fx-channel-second',
                accommodationId: properties[1].id,
                name: 'Trao đổi cơ sở hai',
                description: null,
                taskId: null,
                sortOrder: 1,
                active: true,
                voiceOpen: false,
                createdAt: now,
                updatedAt: now,
              },
            ],
            nextAfterId: null,
          });
        if (property && path.endsWith('/notifications/unread-count')) return json({ count: 0 });
        if (property && path.endsWith('/notifications')) return json({ items: [], nextCursor: null });
        return serve(route, identity, accounts[1], unanswered);
      });
      await screen.goto(`${origin}/owner/members`);
      await screen.getByRole('table').getByText('Lê Ngọc Mai', { exact: true }).waitFor();
      await screen
        .getByRole('button', { name: `Khách sạn: ${properties[0].name}. Chọn khách sạn khác`, exact: true })
        .click();
      await screen.getByRole('menuitem', { name: properties[1].name, exact: true }).click();
      await screen.getByText('Đang tải quyền…', { exact: true }).waitFor();
      expect(await screen.getByText('Lê Ngọc Mai', { exact: true }).count()).toBe(0);
      expect(requests.filter((path) => path === `/api/staff/accommodations/${properties[1].id}/staff`)).toEqual([]);
      releaseAccess();
      await expect.poll(() => new URL(screen.url()).pathname).toBe('/owner/channels');
      await screen.getByRole('table').getByText('Trao đổi cơ sở hai', { exact: true }).waitFor();
      expect(await screen.getByRole('button', { name: 'Thêm kênh', exact: true }).count()).toBe(0);
      expect(await screen.getByText('Lê Ngọc Mai', { exact: true }).count()).toBe(0);
      expect(requests.filter((path) => path === `/api/staff/accommodations/${properties[1].id}/staff`)).toEqual([]);
      await screen
        .getByRole('button', { name: `Khách sạn: ${properties[1].name}. Chọn khách sạn khác`, exact: true })
        .click();
      await screen.getByRole('menuitem', { name: properties[0].name, exact: true }).click();
      await expect.poll(() => new URL(screen.url()).pathname).toBe('/owner/members');
      await screen.getByRole('table').getByText('Lê Ngọc Mai', { exact: true }).waitFor();
      expect(await screen.getByText('Trao đổi cơ sở hai', { exact: true }).count()).toBe(0);
      expect(
        requests.filter((path) => path === `/api/communication/accommodations/${properties[0].id}/channels`),
      ).toEqual([]);
      expect(errors).toEqual([]);
      expect(unanswered.filter((path) => !path.endsWith('/stream'))).toEqual([]);
    } finally {
      releaseAccess();
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  60000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'previews subscription options for Owner and Agency, applies them only as Admin with stale price recovery',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const output = resolve('test-results/provider-pages-browser');
      await mkdir(output, { recursive: true });
      for (const type of ['OWNER', 'AGENCY', 'ADMIN']) {
        const admin = type === 'ADMIN';
        const screen = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN' });
        const errors = [],
          unanswered = [],
          quotes = [],
          selections = [];
        screen.on('pageerror', (error) => errors.push(error.message));
        const identity = {
          type,
          id: { OWNER: 'fx-owner-a', AGENCY: 'fx-agency-a', ADMIN: 'fx-admin' }[type],
          accommodationId: null,
          email: 'selector@example.test',
          name: 'Subscription Selector',
          accommodationName: null,
          roomCode: null,
          roleCodes: [],
          permissionCodes: [],
          signedInAt: now,
        };
        const access = { ...accounts[0], permissionCodes: ['admin.client.read', 'admin.client.update'] };
        const item = (code, name, kind, amount, extra = {}) => ({
          versionId: code + '-v1',
          code,
          name,
          kind,
          description: '',
          propertyLimit: kind === 'FEATURE' ? 0 : 1,
          roomLimit: kind === 'FEATURE' ? 0 : 20,
          staffLimit: kind === 'FEATURE' ? 0 : 5,
          prices: [{ months: 1, amount, currency: 'VND' }],
          available: true,
          permissionCodes: [],
          componentCodes: [],
          ...extra,
        });
        const plans = [
          item('BASE', 'Nền lưu trú', 'BASE', 100000),
          item('CAPACITY_ROOMS', 'Thêm 10 phòng', 'CAPACITY', 49000, {
            propertyLimit: 0,
            roomLimit: 10,
            staffLimit: 0,
          }),
          item('CAPACITY_PROPERTY', 'Thêm 1 cơ sở', 'CAPACITY', 149000, {
            propertyLimit: 1,
            roomLimit: 0,
            staffLimit: 0,
          }),
          item('CAPACITY_STAFF', 'Thêm 5 nhân viên', 'CAPACITY', 29000, {
            propertyLimit: 0,
            roomLimit: 0,
            staffLimit: 5,
          }),
          item('PRO', 'Pro', 'COMBO', 150000, { componentCodes: ['SERVICES_STOCK'], roomLimit: 50 }),
          item('SERVICES_STOCK', 'Dịch vụ & kho', 'FEATURE', 80000),
          item('GUEST_OPERATIONS', 'Vận hành & chăm sóc khách', 'FEATURE', 50000),
          item('FINANCE_INVOICING', 'Tài chính & hóa đơn', 'FEATURE', 0, { available: false, prices: [] }),
        ];
        let stored = [],
          stale = true;
        await screen.route('**/api/**', async (route) => {
          const path = new URL(route.request().url()).pathname;
          if (path.endsWith('/stream'))
            return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': heartbeat\n\n' });
          if (path === '/api/subscriptions/plans') return route.fulfill({ json: plans });
          // The Owner page reads its requests to show the waiting banner; this Owner has sent none.
          if (path === '/api/subscriptions/requests' && route.request().method() === 'GET')
            return route.fulfill({ json: page([]) });
          if (path === '/api/subscriptions/assignments')
            return route.fulfill({
              json: new URL(route.request().url()).searchParams.has('usageAccommodationIds')
                ? { subscriptions: stored, usage: [{ accommodationId: 'fx-hotel-a', rooms: 30, staff: 5 }] }
                : stored,
            });
          if (path === '/api/subscriptions/quote') {
            const input = route.request().postDataJSON();
            quotes.push(input);
            if (
              admin &&
              stored.length &&
              (input.subscriptionId !== stored[0].id || input.expectedRevision !== stored[0].revision)
            )
              return route.fulfill({ status: 409, json: { code: 'SUBSCRIPTION_CHANGED', params: null } });
            const bundled = plans.find((p) => p.code === input.planCode)?.componentCodes ?? [];
            const custom = !bundled.every((code) => input.optionCodes.includes(code)) || input.planCode === 'BASE';
            const planCode = custom ? 'BASE' : input.planCode;
            const anchor = plans.find((p) => p.code === planCode);
            const options = input.optionCodes.filter((code) => !(!custom && bundled.includes(code)));
            const quantity = (code) => input.optionQuantities?.[code] ?? 1;
            const lines = [anchor, ...options.map((code) => plans.find((p) => p.code === code))].map((p) => ({
              code: p.code,
              name: p.name,
              quantity: p === anchor ? 1 : quantity(p.code),
              amount: p.prices[0].amount * (p === anchor ? 1 : quantity(p.code)),
            }));
            const roomLimit =
              anchor.roomLimit +
              options.reduce((total, code) => total + plans.find((p) => p.code === code).roomLimit * quantity(code), 0);
            const result = {
              token: 'server-quote-' + quotes.length,
              planCode,
              optionCodes: options,
              optionQuantities: input.optionQuantities ?? {},
              months: input.months,
              amount: lines.reduce((total, line) => total + line.amount, 0),
              propertyLimit: 1,
              roomLimit,
              staffLimit: 5,
              lines,
              capacityViolations: roomLimit < 30 ? [{ resource: 'rooms', used: 30, limit: roomLimit }] : [],
              startsAt: now,
              expiresAt: '2099-01-01T00:00:00Z',
              replacedPlan: null,
            };
            // Deliberately finish an obsolete selection last; the new query must remain on screen.
            if (type === 'OWNER' && input.optionQuantities?.CAPACITY_ROOMS === 2)
              await new Promise((resolve) => setTimeout(resolve, 900));
            return route.fulfill({ json: result });
          }
          if (path === '/api/subscriptions/selection') {
            const input = route.request().postDataJSON();
            selections.push(input);
            expect(input.expectedQuote).toBe('server-quote-' + quotes.length);
            expect(input.accommodationIds).toEqual(['fx-hotel-a']);
            if (stale) {
              stale = false;
              return route.fulfill({ status: 409, json: { code: 'SUBSCRIPTION_QUOTE_CHANGED', params: null } });
            }
            const saved = {
              id: 'fixture-selection',
              ownerId: 'fx-owner-a',
              revision: 'revision-2',
              planCode: input.planCode,
              accommodationIds: input.accommodationIds,
              contractPropertyLimit: null,
              contractRoomLimit: null,
              contractStaffLimit: null,
              configured: true,
              optionCodes: input.optionCodes,
              optionQuantities: input.optionQuantities,
              months: 1,
              agreedAmount: 100000,
              updatedAt: now,
              startsAt: now,
              expiresAt: '2099-01-01T00:00:00Z',
              effectivePropertyLimit: 1,
              effectiveRoomLimit: 20,
              effectiveStaffLimit: 5,
            };
            stored = [saved];
            return route.fulfill({ json: saved });
          }
          if (path === '/api/property/accommodations') return route.fulfill({ json: page([hotels[0]]) });
          if (path === '/api/property/accommodations/fx-hotel-a') return route.fulfill({ json: hotels[0] });
          if (path.endsWith('/notifications/unread-count')) return route.fulfill({ json: { count: 0 } });
          if (path.endsWith('/notifications')) return route.fulfill({ json: { items: [], nextCursor: null } });
          return serve(route, identity, access, unanswered);
        });
        await rememberConsoleSession(screen, origin, session);
        await screen.goto(`${origin}/${{ OWNER: 'owner', AGENCY: 'provider', ADMIN: 'admin' }[type]}/subscriptions`);
        if (admin) await screen.getByRole('tab', { name: 'Chọn gói sử dụng', exact: true }).click();
        const apply = screen.getByRole('button', { name: 'Áp dụng ngay', exact: true });
        const summary = screen.getByRole('region', { name: 'Gói của bạn', exact: true });
        expect(await screen.getByRole('button', { name: 'Xem tổng giá', exact: true }).count()).toBe(0);
        await screen.getByText('Tổng giá', { exact: true }).waitFor();
        for (const price of ['+149.000', '+49.000', '+29.000'])
          expect(await screen.getByText(new RegExp(price.replace('+', '\\+') + '.*mỗi')).count()).toBe(1);
        expect(await screen.getByText(/block/).count()).toBe(0);
        if (type === 'OWNER') {
          expect(quotes.at(-1).optionQuantities).toEqual({ CAPACITY_ROOMS: 1 });
          expect(await screen.getByRole('spinbutton', { name: 'Phòng', exact: true }).inputValue()).toBe('10');
          for (const width of [1440, 768, 390]) {
            await screen.setViewportSize({ width, height: 1000 });
            // Resizing also transitions the shared sidebar. Verify the settled form stays inside the viewport.
            await expect
              .poll(async () => {
                const bounds = await screen.getByRole('combobox', { name: 'Cơ sở sử dụng', exact: true }).boundingBox();
                return bounds !== null && bounds.x >= 0 && bounds.x + bounds.width <= width;
              })
              .toBe(true);
            expect(
              await screen.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
            ).toBe(true);
            await screen.screenshot({
              path: resolve(output, `owner-custom-${width}.png`),
              fullPage: true,
              animations: 'disabled',
            });
          }
          await screen.setViewportSize({ width: 1440, height: 1000 });
          await screen.getByRole('button', { name: 'Tăng phòng' }).click();
          await expect.poll(() => quotes.some((q) => q.optionQuantities?.CAPACITY_ROOMS === 2)).toBe(true);
          await screen.getByRole('button', { name: 'Tăng phòng' }).click();
          await expect.poll(() => summary.innerText()).toContain('247.000');
          await new Promise((resolve) => setTimeout(resolve, 1000));
          expect(await summary.innerText()).toContain('247.000');
          await screen.getByRole('button', { name: 'Giảm phòng' }).click();
          await screen.getByRole('button', { name: 'Giảm phòng' }).click();
          await screen.getByRole('button', { name: 'Giảm phòng' }).click();
          await screen.getByText('Cơ sở đang có 30 phòng, gói này tối đa 20.', { exact: true }).waitFor();
          expect(await screen.getByRole('button', { name: 'Chốt gói', exact: true }).isEnabled()).toBe(true);
          await screen.getByRole('button', { name: 'Chốt gói', exact: true }).click();
          expect(selections).toEqual([]);
          await screen.getByRole('radio', { name: 'Tùy chỉnh', exact: true }).click();
          for (let count = 0; count < 9; count++) await screen.getByRole('button', { name: 'Tăng phòng' }).click();
          await screen
            .getByText(
              'Nhu cầu trên 100 phòng hoặc 2 cơ sở: liên hệ Agency để tư vấn Enterprise. Bạn vẫn có thể mua cấu hình này.',
              { exact: true },
            )
            .waitFor();
          expect(await screen.getByRole('button', { name: 'Chốt gói', exact: true }).isEnabled()).toBe(true);
        }
        await screen.getByRole('radio', { name: 'Pro', exact: true }).click();
        expect(await screen.getByRole('checkbox', { name: 'Dịch vụ & kho', exact: true }).isChecked()).toBe(true);
        expect(await screen.getByRole('checkbox', { name: 'Tài chính & hóa đơn', exact: true }).isDisabled()).toBe(
          true,
        );
        expect(await screen.getByRole('button', { name: 'Tăng phòng' }).count()).toBe(0);
        await screen.getByText('Tổng giá', { exact: true }).waitFor();
        await expect.poll(() => quotes.at(-1).optionCodes).toEqual(['SERVICES_STOCK']);
        if (admin) expect(await apply.isEnabled()).toBe(true);
        else {
          // Only StayFlow applies a plan: the Owner confirms it as a request to its Agency, the Agency compares prices.
          expect(await apply.count()).toBe(0);
          if (type === 'OWNER')
            expect(await screen.getByRole('button', { name: 'Chốt gói', exact: true }).isEnabled()).toBe(true);
          else
            await screen
              .getByText('Chủ cơ sở chốt gói; Agency duyệt yêu cầu tại mục Yêu cầu gói.', { exact: true })
              .waitFor();
        }
        expect(
          await screen.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        ).toBe(true);
        await screen.screenshot({ path: resolve(output, type.toLowerCase() + '-desktop.png'), fullPage: true });
        await screen.getByRole('checkbox', { name: 'Dịch vụ & kho', exact: true }).click();
        await screen
          .getByText('Đã bỏ thành phần combo: cấu hình này sẽ tính theo giá chọn lẻ.', { exact: true })
          .waitFor();
        if (admin) {
          await screen.getByRole('button', { name: 'Tăng phòng' }).click();
          await screen.getByText('Tổng giá', { exact: true }).waitFor();
          await apply.click();
          await screen
            .getByText('Giá hoặc cấu hình đã đổi. Xem lại tổng giá trước khi áp dụng.', { exact: true })
            .waitFor();
          expect(await apply.isEnabled()).toBe(true);
          await apply.click();
          await screen.getByText('Đã áp dụng gói sử dụng.', { exact: true }).waitFor();
          await summary.getByText('Tổng giá', { exact: true }).waitFor();
          expect(selections).toHaveLength(2);
        } else expect(selections).toEqual([]);
        await screen.setViewportSize({ width: 390, height: 844 });
        await screen.reload();
        if (admin) await screen.getByRole('tab', { name: 'Chọn gói sử dụng', exact: true }).click();
        await screen.getByRole('radio', { name: 'Pro', exact: true }).waitFor();
        const groupBounds = await screen.getByRole('radiogroup', { name: 'Combo hoặc tự chọn' }).boundingBox();
        expect(groupBounds.x).toBeGreaterThanOrEqual(0);
        expect(groupBounds.x + groupBounds.width).toBeLessThanOrEqual(390);
        const proBounds = await screen.getByRole('radio', { name: 'Pro', exact: true }).boundingBox();
        // Hover and press belong to the whole plan card, including the price line under the title.
        const proCard = screen.getByRole('radio', { name: 'Pro', exact: true });
        const cardBackground = () => proCard.evaluate((card) => globalThis.getComputedStyle(card).backgroundColor);
        const restingBackground = await cardBackground();
        await proCard.getByText('150.000', { exact: false }).hover();
        await expect.poll(cardBackground).not.toBe(restingBackground);
        await screen.mouse.move(0, 0);
        expect(proBounds.x + proBounds.width).toBeLessThanOrEqual(390);
        await screen.screenshot({ path: resolve(output, type.toLowerCase() + '-390.png'), fullPage: true });
        expect(
          await screen.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        ).toBe(true);
        if (type !== 'AGENCY') {
          const bounds = await (
            admin ? apply : screen.getByRole('button', { name: 'Chốt gói', exact: true })
          ).boundingBox();
          expect(bounds.y).toBeGreaterThanOrEqual(0);
          expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
        }
        expect(errors).toEqual([]);
        expect(unanswered).toEqual([]);
        await screen.close();
      }
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'Admin creates a priced feature with DiUI fields and returns to its catalog kind',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const screen = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN' });
      const identity = {
        type: 'ADMIN',
        id: 'fx-admin',
        accommodationId: null,
        email: 'admin@example.test',
        name: 'Platform Admin',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const access = { ...accounts[1], permissionCodes: ['admin.agency.read', 'admin.agency.update'] };
      const unanswered = [],
        writes = [];
      let plans = [];
      await screen.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/stream'))
          return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': heartbeat\n\n' });
        if (path === '/api/subscriptions/entitlements')
          return route.fulfill({
            json: [{ code: 'inventory.item.manage', group: 'inventory', name: 'Quản lý hàng hóa', description: null }],
          });
        if (path === '/api/subscriptions/plans') {
          if (route.request().method() === 'PUT') {
            const input = route.request().postDataJSON();
            writes.push(input);
            expect(input.kind).toBe('FEATURE');
            expect(input.propertyLimit).toBe(0);
            expect(input.roomLimit).toBe(0);
            expect(input.staffLimit).toBe(0);
            expect(input.prices).toEqual([{ months: 1, amount: 75000 }]);
            expect(input.permissionCodes).toEqual(['inventory.item.manage']);
            const saved = {
              ...input,
              versionId: 'new-feature-v1',
              revision: 1,
              prices: input.prices.map((p) => ({ ...p, currency: 'VND' })),
            };
            plans = [saved];
            return route.fulfill({ json: saved });
          }
          return route.fulfill({ json: plans });
        }
        return serve(route, identity, access, unanswered);
      });
      await rememberConsoleSession(screen, origin, session);
      await screen.goto(`${origin}/admin/subscriptions`);
      await screen.getByRole('button', { name: '+ Tạo mục', exact: true }).click();
      await screen.getByRole('textbox', { name: /^Tên gói/ }).fill('Dịch vụ & kho');
      await screen.getByRole('textbox', { name: /^Mã gói/ }).fill('SERVICES_STOCK');
      await screen.getByRole('textbox', { name: '1 tháng (VND)', exact: true }).fill('75000');
      await screen.getByRole('switch', { name: 'Kho & dịch vụ', exact: true }).click();
      await screen.getByRole('switch', { name: 'Đang cung cấp', exact: true }).click();
      const save = screen.getByRole('button', { name: 'Tạo gói', exact: true });
      await save.waitFor();
      const bounds = await save.boundingBox();
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(1000);
      const output = resolve('test-results/subscription-configurator');
      await mkdir(output, { recursive: true });
      await screen.getByRole('button', { name: '← Danh mục gói', exact: true }).scrollIntoViewIfNeeded();
      await screen.screenshot({ path: resolve(output, 'admin-feature-editor.png'), fullPage: true });
      await save.click();
      await screen.getByRole('row').filter({ hasText: 'Dịch vụ & kho' }).waitFor();
      expect(await screen.getByRole('tab', { name: 'Cụm tính năng', exact: true }).getAttribute('aria-selected')).toBe(
        'true',
      );
      expect(writes).toHaveLength(1);
      expect(unanswered).toEqual([]);
      await screen.screenshot({ path: resolve(output, 'admin-feature-catalog.png'), fullPage: true });
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'replaces configured trials through Admin assignment and confirms hotels losing coverage on an Owner change',
  async () => {
    // The subscription request is refused with a 503 on purpose.
    expectReports('api_5xx');
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const output = resolve('test-results/subscription-review');
      await mkdir(output, { recursive: true });
      for (const type of ['ADMIN', 'OWNER']) {
        const screen = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN' });
        const errors = [],
          unanswered = [],
          writes = [];
        screen.on('pageerror', (error) => errors.push(error.message));
        const identity = {
          type,
          id: type === 'ADMIN' ? 'fx-admin' : 'fx-owner-a',
          accommodationId: null,
          email: 'review@example.test',
          name: 'Nguyễn Phương Anh',
          accommodationName: null,
          roomCode: null,
          roleCodes: [],
          permissionCodes: [],
          signedInAt: now,
        };
        const item = (code, name, kind, extra = {}) => ({
          versionId: code + '-v1',
          revision: 1,
          code,
          name,
          kind,
          description: '',
          propertyLimit: 1,
          roomLimit: 20,
          staffLimit: 5,
          prices: [{ months: 1, amount: 299000, currency: 'VND' }],
          available: true,
          permissionCodes: ['property.accommodation.read'],
          componentCodes: [],
          ...extra,
        });
        const plans = [
          item('BASE', 'Nền lưu trú', 'BASE'),
          item('STARTER', 'Starter', 'COMBO'),
          item('TRIAL', 'Dùng thử', 'COMBO', {
            available: false,
            prices: [],
            propertyLimit: null,
            roomLimit: null,
            staffLimit: null,
          }),
          item('ENTERPRISE', 'Enterprise', 'COMBO', {
            prices: [],
            propertyLimit: null,
            roomLimit: null,
            staffLimit: null,
          }),
        ];
        const trial = {
          id: 'trial',
          ownerId: 'fx-owner-a',
          revision: 'trial-revision',
          planCode: 'TRIAL',
          configured: true,
          optionCodes: [],
          accommodationIds: ['fx-hotel-a', 'fx-hotel-b'],
          months: 1,
          agreedAmount: 0,
          contractPropertyLimit: 2,
          contractRoomLimit: 100,
          contractStaffLimit: 50,
          effectivePropertyLimit: 2,
          effectiveRoomLimit: 100,
          effectiveStaffLimit: 50,
          startsAt: now,
          expiresAt: later,
          updatedAt: now,
        };
        await screen.route('**/api/**', async (route) => {
          const path = new URL(route.request().url()).pathname;
          if (path.endsWith('/stream'))
            return route.fulfill({ contentType: 'text/event-stream', body: ': heartbeat\n\n' });
          if (path === '/api/subscriptions/plans') return route.fulfill({ json: plans });
          if (path === '/api/subscriptions/assignments') {
            if (route.request().method() === 'PUT') {
              const input = route.request().postDataJSON();
              writes.push(input);
              return route.fulfill({ json: { ...trial, ...input, configured: false, revision: 'assigned' } });
            }
            return route.fulfill({
              json: new URL(route.request().url()).searchParams.has('usageAccommodationIds')
                ? { subscriptions: [trial], usage: hotels.map((h) => ({ accommodationId: h.id, rooms: 0, staff: 0 })) }
                : [trial],
            });
          }
          if (path === '/api/subscriptions/quote') {
            return route.fulfill({
              json: {
                token: 'change-quote',
                planCode: 'STARTER',
                optionCodes: [],
                months: 1,
                amount: 299000,
                propertyLimit: 1,
                roomLimit: 20,
                staffLimit: 5,
                lines: [{ code: 'STARTER', name: 'Starter', amount: 299000 }],
                startsAt: now,
                expiresAt: later,
                replacedPlan: { code: 'TRIAL', name: 'Dùng thử' },
              },
            });
          }
          if (path === '/api/subscriptions/requests' && route.request().method() === 'POST') {
            writes.push(route.request().postDataJSON());
            return route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE' } });
          }
          if (path === '/api/subscriptions/requests') return route.fulfill({ json: page([]) });
          if (path === '/api/property/accommodations')
            return route.fulfill({
              json: page(hotels.map((h) => ({ ...h, agencyId: 'fx-agency-a', owner: hotels[0].owner }))),
            });
          if (path === '/api/property/accommodations/fx-hotel-a') return route.fulfill({ json: hotels[0] });
          if (path.endsWith('/notifications/unread-count')) return route.fulfill({ json: { count: 0 } });
          if (path.endsWith('/notifications')) return route.fulfill({ json: { items: [], nextCursor: null } });
          return serve(route, identity, { ...accounts[1], permissionCodes: [] }, unanswered);
        });
        await rememberConsoleSession(screen, origin, session);
        await screen.goto(`${origin}/${type === 'ADMIN' ? 'admin' : 'owner'}/subscriptions`);
        if (type === 'ADMIN') {
          await screen.getByRole('tab', { name: 'Khách đang dùng', exact: true }).click();
          await screen.getByRole('button', { name: 'Đổi / gia hạn', exact: true }).click();
          await screen.getByRole('combobox', { name: 'Gói', exact: true }).selectOption('ENTERPRISE');
          await screen.getByRole('button', { name: 'Tăng cơ sở', exact: true }).click();
          await screen.screenshot({ path: resolve(output, 'admin-contract.png'), fullPage: true });
          await screen.getByRole('button', { name: 'Lưu gói', exact: true }).click();
          await screen.getByRole('dialog').waitFor({ state: 'detached' });
          expect(writes).toHaveLength(1);
          expect(writes[0]).toMatchObject({
            subscriptionId: 'trial',
            expectedRevision: 'trial-revision',
            planCode: 'ENTERPRISE',
          });
        } else {
          await screen.getByRole('radio', { name: 'Starter', exact: true }).click();
          await screen.getByRole('checkbox', { name: 'Mộc Lam Boutique', exact: true }).uncheck();
          await screen
            .getByRole('region', { name: 'Gói của bạn', exact: true })
            .getByText('Tổng giá', { exact: true })
            .waitFor();
          await screen.getByRole('button', { name: 'Chốt gói', exact: true }).click();
          const dialog = screen.getByRole('dialog');
          await dialog.getByText('Cơ sở sẽ bị khóa khi kích hoạt gói mới:', { exact: true }).waitFor();
          expect(await dialog.getByText('Mộc Lam Boutique', { exact: true }).count()).toBe(1);
          expect(await dialog.getByText(hotels[0].name, { exact: true }).count()).toBe(0);
          expect(writes).toHaveLength(0);
          for (const width of [1440, 768, 390]) {
            await screen.setViewportSize({ width, height: 1000 });
            expect(
              await screen.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
            ).toBe(true);
            await screen.screenshot({ path: resolve(output, `owner-change-${width}.png`), fullPage: true });
          }
          await dialog.getByRole('button', { name: 'Đồng ý, tiếp tục', exact: true }).click();
          await dialog.waitFor({ state: 'detached' });
          expect(writes).toHaveLength(1);
          expect(writes[0].accommodationIds).toEqual(['fx-hotel-a']);
          await screen.getByText('Chưa thể hoàn tất thao tác. Vui lòng thử lại.', { exact: true }).waitFor();
          expect(await screen.getByRole('button', { name: 'Chốt gói', exact: true }).isEnabled()).toBe(true);
        }
        expect(errors).toEqual([]);
        expect(unanswered).toEqual([]);
        await screen.close();
      }
    } finally {
      await browser?.close();
      await stop();
    }
  },
  90000,
);

// GOI-review 2: the actual onboarding form keeps its draft and presents the bounded organization conflict.
it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'Owner organization conflict is shown by the real create-hotel form and leaves retry available',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const browserPage = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN' });
      const errors = [],
        unanswered = [],
        writes = [];
      const identity = {
        type: 'AGENCY',
        id: 'fx-agency-a',
        accommodationId: null,
        email: 'moclam.partner@example.test',
        name: 'Đối tác Mộc Lam',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const access = { ...accounts[0], permissionCodes: ['admin.client.read', 'admin.client.create'] };
      browserPage.on('pageerror', (error) => errors.push(error.message));
      await browserPage.route('**/api/**', (route) => {
        const request = route.request();
        if (new URL(request.url()).pathname === '/api/property/accommodations' && request.method() === 'POST') {
          writes.push(request.postDataJSON());
          return route.fulfill({
            status: 409,
            json: { code: 'PROPERTY_OWNER_AGENCY_MISMATCH', message: 'internal fixture wording' },
          });
        }
        if (new URL(request.url()).pathname === '/api/property/accommodations') {
          return route.fulfill({ json: page([hotels[0]]) });
        }
        if (new URL(request.url()).pathname === '/api/notification/agency/stream') {
          return route.fulfill({ status: 204 });
        }
        return serve(route, identity, access, unanswered);
      });
      await rememberConsoleSession(browserPage, origin, session);
      await browserPage.goto(`${origin}/provider/clients/create`);
      await browserPage.getByRole('textbox', { name: 'Tên khách sạn', exact: false }).fill('Khách sạn Biển Xanh 2');
      await browserPage.getByRole('textbox', { name: 'Mã khách sạn', exact: false }).fill('BIENXANH2');
      await browserPage.getByRole('button', { name: 'Tiếp tục →', exact: true }).click();
      await browserPage.getByRole('radio', { name: 'Chọn tài khoản có sẵn', exact: true }).click();
      await browserPage.getByRole('combobox', { name: 'Chủ khách sạn hiện có', exact: false }).click();
      await browserPage.getByRole('option').filter({ hasText: 'Nguyễn Thị Phương Anh' }).click();
      await browserPage.getByRole('button', { name: 'Tiếp tục →', exact: true }).click();
      const submit = browserPage.getByRole('button', { name: 'Tạo khách sạn', exact: true });
      await submit.click();
      const message =
        'Các khách sạn chưa xóa của cùng một chủ phải thuộc cùng một tổ chức Agency. Vui lòng kiểm tra tổ chức đang quản lý.';
      await browserPage.getByText(message, { exact: true }).waitFor();
      await expect.poll(() => submit.isEnabled()).toBe(true);
      expect(writes).toHaveLength(1);
      expect(writes[0].ownerId).toBe('fx-owner-a');
      expect(await browserPage.getByText('Khách sạn Biển Xanh 2', { exact: true }).isVisible()).toBe(true);
      expect(await browserPage.getByText('internal fixture wording', { exact: true }).count()).toBe(0);
      if (process.env.FE_OWNER_AGENCY_SCREENSHOTS) {
        const directory = resolve(process.env.FE_OWNER_AGENCY_SCREENSHOTS);
        await mkdir(directory, { recursive: true });
        await browserPage.screenshot({
          path: resolve(directory, 'owner-agency-conflict.png'),
          fullPage: true,
          animations: 'disabled',
        });
      }
      expect(errors).toEqual([]);
      expect(unanswered).toEqual([]);
    } finally {
      await browser?.close();
      await stop();
    }
  },
  60000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'request and apply require the displayed quote before sending and accept a new token at the same price',
  async () => {
    // The first quote and the writes are refused with a 503 on purpose.
    expectReports('api_5xx');
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const output = resolve('test-results/subscription-review');
      await mkdir(output, { recursive: true });
      for (const type of ['OWNER', 'ADMIN']) {
        const screen = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN' });
        const errors = [],
          unanswered = [],
          writes = [];
        screen.on('pageerror', (error) => errors.push(error.message));
        const identity = {
          type,
          id: type === 'OWNER' ? 'fx-owner-a' : 'fx-admin',
          accommodationId: null,
          email: 'selector@example.test',
          name: 'Subscription Selector',
          accommodationName: null,
          roomCode: null,
          roleCodes: [],
          permissionCodes: [],
          signedInAt: now,
        };
        const item = (code, kind, name, amount, roomLimit) => ({
          versionId: code + '-v1',
          code,
          kind,
          name,
          description: '',
          available: true,
          propertyLimit: kind === 'BASE' ? 1 : 0,
          roomLimit,
          staffLimit: kind === 'BASE' ? 5 : 0,
          prices: [{ months: 1, amount, currency: 'VND' }],
          componentCodes: [],
          permissionCodes: [],
        });
        const plans = [
          item('BASE', 'BASE', 'Nền lưu trú', 299000, 20),
          item('CAPACITY_ROOMS', 'CAPACITY', 'Thêm 10 phòng', 49000, 10),
        ];
        let failPreview = true,
          amount = 348000,
          quoteCount = 0;
        await screen.route('**/api/**', async (route) => {
          const path = new URL(route.request().url()).pathname;
          if (path.endsWith('/stream'))
            return route.fulfill({ contentType: 'text/event-stream', body: ': heartbeat\n\n' });
          if (path === '/api/subscriptions/plans') return route.fulfill({ json: plans });
          if (path === '/api/subscriptions/assignments')
            return route.fulfill({
              json: new URL(route.request().url()).searchParams.has('usageAccommodationIds')
                ? { subscriptions: [], usage: [{ accommodationId: 'fx-hotel-a', rooms: 30, staff: 5 }] }
                : [],
            });
          if (path === '/api/subscriptions/quote') {
            quoteCount++;
            if (failPreview) {
              failPreview = false;
              return route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE' } });
            }
            const input = route.request().postDataJSON();
            return route.fulfill({
              json: {
                ...input,
                token: 'quote-' + quoteCount,
                amount,
                propertyLimit: 1,
                roomLimit: 30,
                staffLimit: 5,
                lines: [
                  { code: 'BASE', name: 'Nền lưu trú', amount: 299000, quantity: 1 },
                  { code: 'CAPACITY_ROOMS', name: 'Thêm 10 phòng', amount: amount - 299000, quantity: 1 },
                ],
                capacityViolations: [],
                startsAt: now,
                expiresAt: later,
                replacedPlan: null,
              },
            });
          }
          if (
            (path === '/api/subscriptions/requests' && route.request().method() === 'POST') ||
            path === '/api/subscriptions/selection'
          ) {
            writes.push(route.request().postDataJSON());
            return route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE' } });
          }
          if (path === '/api/subscriptions/requests') return route.fulfill({ json: page([]) });
          if (path === '/api/property/accommodations') return route.fulfill({ json: page([hotels[0]]) });
          if (path === '/api/property/accommodations/fx-hotel-a') return route.fulfill({ json: hotels[0] });
          if (path.endsWith('/notifications/unread-count')) return route.fulfill({ json: { count: 0 } });
          if (path.endsWith('/notifications')) return route.fulfill({ json: { items: [], nextCursor: null } });
          return serve(
            route,
            identity,
            { ...accounts[1], permissionCodes: ['admin.client.read', 'admin.client.update'] },
            unanswered,
          );
        });
        await rememberConsoleSession(screen, origin, session);
        await screen.goto(`${origin}/${type === 'ADMIN' ? 'admin' : 'owner'}/subscriptions`);
        if (type === 'ADMIN') await screen.getByRole('tab', { name: 'Chọn gói sử dụng', exact: true }).click();
        const action = screen.getByRole('button', {
          name: type === 'ADMIN' ? 'Áp dụng ngay' : 'Chốt gói',
          exact: true,
        });
        const summary = screen.getByRole('region', { name: 'Gói của bạn', exact: true });
        const notice = screen.getByText('Giá vừa thay đổi. Vui lòng xem lại tổng giá rồi bấm Chốt gói.', {
          exact: true,
        });
        await summary.getByText('Chưa thể tính tổng giá. Vui lòng thử lại.', { exact: true }).waitFor();
        await action.click();
        await notice.waitFor();
        expect(writes).toHaveLength(0);
        await expect.poll(() => summary.innerText()).toContain('348.000');
        // The next quote has a different token, but the displayed summary is identical.
        await action.click();
        await screen.getByText('Chưa thể hoàn tất thao tác. Vui lòng thử lại.', { exact: true }).waitFor();
        expect(writes).toHaveLength(1);
        expect(writes[0].expectedQuote).toBe('quote-' + quoteCount);
        expect(writes[0].optionQuantities).toEqual({ CAPACITY_ROOMS: 1 });
        amount = 358000;
        await action.click();
        await notice.waitFor();
        expect(writes).toHaveLength(1);
        await expect.poll(() => summary.innerText()).toContain('358.000');
        await expect.poll(() => summary.innerText()).toContain('59.000');
        expect(await screen.getByRole('spinbutton', { name: 'Phòng', exact: true }).inputValue()).toBe('10');
        await screen.screenshot({
          path: resolve(output, `${type.toLowerCase()}-price-review.png`),
          fullPage: true,
        });
        await action.click();
        await expect.poll(() => writes.length).toBe(2);
        expect(writes[1].expectedQuote).toBe('quote-' + quoteCount);
        expect(writes[1].optionQuantities).toEqual({ CAPACITY_ROOMS: 1 });
        expect(errors).toEqual([]);
        expect(unanswered).toEqual([]);
        await screen.close();
      }
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  60000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1')(
  'Admin opens the separate StayFlow pricing page and publishes only changed combos',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    try {
      browser = await chromium.launch(browserOptions());
      const screen = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN' });
      const identity = {
        type: 'ADMIN',
        id: 'fx-admin',
        accommodationId: null,
        email: 'admin@example.test',
        name: 'Admin',
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const unanswered = [];
      const writes = [];
      let plans = [
        ['STARTER', 299000, 852000, 1615000, 2978000],
        ['PRO', 399000, 1137000, 2155000, 3974000],
        ['BUSINESS', 590000, 1682000, 3186000, 5876000],
      ].map(([code, ...amounts]) => ({
        code,
        versionId: code + '-v1',
        prices: [1, 3, 6, 12].map((months, index) => ({
          months,
          amount: amounts[index],
          discountBps: [null, 500, 1000, 1700][index],
          estimated: false,
        })),
      }));
      await screen.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/notification/admin/stream')
          return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': fixture heartbeat\n\n' });
        if (path === '/api/subscriptions/prices' && route.request().method() === 'GET')
          return route.fulfill({ json: plans });
        if (path === '/api/subscriptions/prices/preview' || path === '/api/subscriptions/prices') {
          const { changes } = route.request().postDataJSON();
          const preview = changes.map((change) => {
            const plan = plans.find((item) => item.code === change.code);
            expect(change.expectedVersionId).toBe(plan.versionId);
            const monthly = change.monthlyAmount ?? plan.prices[0].amount;
            return {
              ...plan,
              prices: plan.prices.map((term) => {
                if (term.months === 1) return { ...term, amount: monthly };
                const discount = change.discounts.find((item) => item.months === term.months);
                const bps = discount?.discountBps ?? term.discountBps;
                const amount = Math.round((monthly * term.months * (10000 - bps)) / 10000000) * 1000;
                return { ...term, amount, discountBps: bps };
              }),
            };
          });
          if (route.request().method() === 'PUT') {
            writes.push(changes.map(({ code }) => code));
            for (const plan of preview) plan.versionId += '-saved';
            plans = plans.map((plan) => preview.find(({ code }) => code === plan.code) ?? plan);
          }
          return route.fulfill({ json: preview });
        }
        return serve(route, identity, accounts[1], unanswered);
      });
      await rememberConsoleSession(screen, origin, session);
      await screen.goto(`${origin}/admin/subscription-prices`);
      await screen.getByRole('button', { name: 'Gói StayFlow', exact: true }).waitFor();
      await screen.getByRole('button', { name: 'Bảng giá StayFlow', exact: true }).waitFor();
      const monthly = screen.getByRole('textbox', { name: 'Giá 1 tháng (VND)', exact: true });
      await monthly.nth(1).fill('449000');
      await screen.getByRole('textbox', { name: 'Giảm kỳ 6 tháng (%)', exact: true }).nth(1).fill('12');
      await screen.getByText(/1\.280\.000\s*₫/).waitFor();
      await screen.getByText(/2\.371\.000\s*₫/).waitFor();
      expect(writes).toEqual([]);
      await screen.getByRole('button', { name: 'Lưu bảng giá', exact: true }).click();
      await screen.getByText('Đã lưu bảng giá.', { exact: true }).waitFor();
      expect(writes).toEqual([['PRO']]);
      await screen.reload();
      await screen.getByText(/1\.280\.000\s*₫/).waitFor();
      await monthly.nth(0).fill('310000');
      await monthly.nth(1).fill('450000');
      await monthly.nth(2).fill('650000');
      await screen.getByRole('button', { name: 'Lưu bảng giá', exact: true }).click();
      await screen.getByText('Đã lưu bảng giá.', { exact: true }).waitFor();
      expect(writes).toEqual([['PRO'], ['STARTER', 'PRO', 'BUSINESS']]);
      expect(unanswered).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);

it.runIf(process.env.FE_PROVIDER_PAGES_BROWSER_TEST === '1').each(['AGENCY', 'ADMIN'])(
  '%s plan request notification updates the bell and opens an older request with its current state',
  async (actor) => {
    const { origin, stop } = await startConsoleHost();
    let browser, announce;
    try {
      browser = await chromium.launch(browserOptions());
      const screen = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN' });
      const errors = [],
        unanswered = [],
        writes = [];
      screen.on('pageerror', (error) => errors.push(error.message));
      const account = accounts.find((item) => item.type === actor);
      const audience = actor.toLowerCase();
      const workspace = actor === 'ADMIN' ? 'admin' : 'provider';
      const identity = {
        type: actor,
        id: account.identityId,
        accommodationId: null,
        email: account.email,
        name: account.name,
        accommodationName: null,
        roomCode: null,
        roleCodes: [],
        permissionCodes: [],
        signedInAt: now,
      };
      const access = { ...account, permissionCodes: ['admin.client.read', 'admin.subscription.request'] };
      const request = {
        id: 'older-request',
        ownerId: 'fx-owner-a',
        agencyId: 'fx-agency-a',
        accommodationIds: ['fx-hotel-a'],
        subscriptionId: null,
        operation: 'RENEW',
        planCode: 'BASE',
        optionCodes: [],
        optionQuantities: {},
        months: 3,
        quotedAmount: 300000,
        status: actor === 'ADMIN' ? 'REJECTED' : 'CANCELLED',
        revision: 'decided',
        createdAt: now,
        updatedAt: now,
        forwardedAt: actor === 'ADMIN' ? now : null,
        forwardNote: null,
        decidedAt: now,
        rejectReason: actor === 'ADMIN' ? 'Thanh toán chưa đủ.' : null,
        agreedAmount: null,
      };
      const notice = {
        id: 'request-notice',
        kind: actor === 'ADMIN' ? 'SUBSCRIPTION_REQUEST_FORWARDED' : 'SUBSCRIPTION_REQUEST_SUBMITTED',
        ...(actor === 'ADMIN' ? { ticketId: null, subscriptionRequestId: request.id } : { targetId: request.id }),
        accommodationId: null,
        title: 'Có yêu cầu gói StayFlow mới',
        body: 'Stored fallback',
        params: { agencyName: agencies[0].name, propertyNames: hotels[0].name, planName: 'Business', months: 3 },
        createdAt: now,
        readAt: null,
      };
      let delivered = false,
        streamed = false,
        feedReads = 0,
        detailReads = 0,
        listReads = 0;
      const arrival = new Promise((resolve) => {
        announce = resolve;
      });
      await screen.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === `/api/notification/${audience}/stream`) {
          if (streamed) return route.fulfill({ status: 204 });
          streamed = true;
          await arrival;
          notice.createdAt = new Date().toISOString();
          delivered = true;
          return route.fulfill({
            contentType: 'text/event-stream',
            body: `event: resync\ndata: ${JSON.stringify({ [actor === 'ADMIN' ? 'adminId' : 'agencyId']: account.identityId })}\n\n`,
          });
        }
        if (path === `/api/notification/${audience}/notifications`) {
          feedReads++;
          return route.fulfill({ json: { items: delivered ? [notice] : [], nextCursor: null } });
        }
        if (path === `/api/notification/${audience}/notifications/unread-count`)
          return route.fulfill({ json: { count: delivered && !notice.readAt ? 1 : 0 } });
        if (path === `/api/notification/${audience}/notifications/request-notice/read`) {
          notice.readAt = now;
          return route.fulfill({ status: 200, body: '' });
        }
        if (path === '/api/subscriptions/plans')
          return route.fulfill({
            json: [
              {
                code: 'BASE',
                name: 'Tùy chỉnh',
                versionId: 'base-v1',
                kind: 'BASE',
                propertyLimit: 1,
                roomLimit: 20,
                staffLimit: 5,
                prices: [{ months: 1, amount: 100000, currency: 'VND' }],
                permissionCodes: [],
                available: true,
              },
            ],
          });
        if (path === '/api/subscriptions/requests/older-request') {
          detailReads++;
          return route.fulfill({ json: request });
        }
        if (path === '/api/subscriptions/requests') {
          listReads++;
          return route.fulfill({
            json: page([
              {
                ...request,
                id: 'newer-request',
                status: 'PENDING_AGENCY',
                decidedAt: null,
                forwardedAt: null,
                rejectReason: null,
              },
            ]),
          });
        }
        if (path.startsWith('/api/subscriptions/requests/') && route.request().method() === 'POST') writes.push(path);
        return serve(route, identity, access, unanswered);
      });
      await rememberConsoleSession(screen, origin, session);
      await screen.goto(`${origin}/${workspace}/subscriptions`);
      await screen.getByRole('button', { name: 'Thông báo', exact: true }).waitFor();
      await expect.poll(() => feedReads).toBeGreaterThan(0);
      announce();
      const bell = screen.getByRole('button', { name: 'Thông báo: 1 chưa đọc', exact: true });
      await bell.waitFor();
      const title =
        actor === 'ADMIN' ? `${agencies[0].name} đã chuyển yêu cầu gói StayFlow` : 'Có yêu cầu gói StayFlow mới';
      await screen.getByRole('region', { name: 'Thông báo', exact: true }).getByText(title, { exact: false }).waitFor();
      await bell.click();
      const inbox = screen.getByRole('dialog', { name: 'Thông báo', exact: true });
      const output = resolve(`test-results/${audience}-subscription-notifications`);
      await mkdir(output, { recursive: true });
      await screen.screenshot({ path: resolve(output, 'agency-plan-notification.png'), fullPage: true });
      await inbox.getByRole('button').filter({ hasText: title }).click();
      await expect.poll(() => new URL(screen.url()).searchParams.get('requestId')).toBe('older-request');
      expect(await screen.getByRole('tab', { name: 'Yêu cầu gói', exact: true }).getAttribute('aria-selected')).toBe(
        'true',
      );
      const main = screen.getByRole('main');
      await main.getByText(actor === 'ADMIN' ? 'Đã từ chối' : 'Đã rút', { exact: true }).waitFor();
      if (actor === 'ADMIN') {
        expect(await main.getByRole('button', { name: 'Kích hoạt', exact: true }).count()).toBe(0);
        expect(await main.getByRole('button', { name: 'Từ chối', exact: true }).count()).toBe(0);
      }
      expect(detailReads).toBeGreaterThan(0);
      expect(listReads).toBe(0);
      expect(await main.getByRole('button', { name: 'Chuyển StayFlow', exact: true }).count()).toBe(0);
      await screen.getByRole('button', { name: 'Thông báo', exact: true }).waitFor();
      for (const width of [1440, 768]) {
        await screen.setViewportSize({ width, height: 1000 });
        expect(
          await screen.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        ).toBe(true);
        await screen.screenshot({ path: resolve(output, `agency-plan-request-${width}.png`), fullPage: true });
      }
      await main.getByRole('button', { name: 'Xem tất cả yêu cầu', exact: true }).click();
      await main.getByText('Chờ Agency duyệt', { exact: true }).waitFor();
      if (actor === 'AGENCY') await main.getByRole('button', { name: 'Chuyển StayFlow', exact: true }).waitFor();
      expect(new URL(screen.url()).searchParams.has('requestId')).toBe(false);
      expect(listReads).toBeGreaterThan(0);
      expect(writes).toEqual([]);
      expect(unanswered).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      announce?.();
      await browser?.close();
      await stop();
    }
  },
  60000,
);
