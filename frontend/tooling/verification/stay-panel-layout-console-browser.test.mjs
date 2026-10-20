import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { nativeReservationConsoleFixture } from './native-reservation-console-fixture.mjs';
import { cleanupAll } from './cleanup.mjs';

const longName = 'Nguyễn Thị Phương Anh Thư Trần Hoàng Quốc Việt Lê Đặng Bảo Ngọc'; // 60 characters
const longType = 'Phòng gia đình cao cấp hướng biển có ban công rộng nhìn ra vịnh Đà Nẵng và bán đảo Sơn Trà';
const guests = [longName, 'Phạm Văn Một', 'Lê Thị Hai Mươi Ba Cẩm Tú Quyên Trần Nguyễn Phương Vy', 'Võ Hoàng Yến'];

const text = {
  'vi-VN': {
    extend: 'Gia hạn',
    move: 'Đổi phòng',
    documents: 'Xem giấy tờ',
    booking: 'Xem đặt phòng gốc',
    checkout: 'Trả phòng',
  },
  'en-US': {
    extend: 'Extend stay',
    move: 'Change room',
    documents: 'View documents',
    booking: 'View original booking',
    checkout: 'Check-out',
  },
  'ko-KR': {
    extend: '투숙 연장',
    move: '객실 변경',
    documents: '신분증 보기',
    booking: '원본 예약 보기',
    checkout: '체크아웃',
  },
};
const viewports = [
  { width: 1536, height: 900 },
  { width: 1024, height: 800 },
  { width: 390, height: 800 },
];

/** Geometry of the open stay panel, measured in the browser: which blocks share an edge and whether any text is cut. */
function measurePanel({ labels, names }) {
  const panel = [...globalThis.document.querySelectorAll('section')].find((section) =>
    section.querySelector(':scope > header h2')?.textContent.includes('101'),
  );
  const headings = [...panel.querySelectorAll('h2')];
  const root = headings[1].closest('section').parentElement;
  const rect = (el) => el.getBoundingClientRect();
  const textEdges = (el) => {
    const range = globalThis.document.createRange();
    range.selectNodeContents(el);
    return { left: rect(range).left, right: rect(range).right };
  };
  const button = (name) => [...panel.querySelectorAll('button')].find((el) => el.textContent.trim() === name);
  // Text edge of a ghost action: its glyphs (icon and label), not its padding.
  const glyphEdges = (el) => {
    const parts = [...el.querySelectorAll('svg, span, p')].map(rect).filter((box) => box.width);
    const children = [...el.children].map(rect).filter((box) => box.width);
    const boxes = parts.length ? parts : children;
    return { left: Math.min(...boxes.map((box) => box.left)), right: Math.max(...boxes.map((box) => box.right)) };
  };
  const edge = { left: rect(root).left, right: rect(root).right };
  const occupants = [...panel.querySelectorAll('li')].map((li) => {
    const name = [...li.querySelectorAll('span')].find((child) => names.includes(child.textContent.trim()));
    const action = li.querySelector('button');
    const box = rect(li);
    const range = globalThis.document.createRange();
    if (name) range.selectNodeContents(name);
    return {
      name: name?.textContent.trim(),
      lines: name ? new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size : 0,
      clipped: name ? name.scrollWidth > name.clientWidth + 1 || name.scrollHeight > name.clientHeight + 1 : null,
      nameInside: name ? rect(name).left >= box.left - 1 && rect(name).right <= box.right + 1 : null,
      nameClearsAction: name && action ? rect(name).right <= rect(action).left + 1 : null,
      actionGlyphRight: action ? glyphEdges(action).right : null,
      actionInside: action ? rect(action).bottom <= box.bottom + 12 && rect(action).top >= box.top - 12 : null,
    };
  });
  const figure = [...root.querySelectorAll('dd')].at(-1);
  const body = [...panel.querySelectorAll('div')].find((el) => globalThis.getComputedStyle(el).overflowY === 'auto');
  const footer = panel.querySelector('footer');
  const booking = button(labels.booking);
  const extend = button(labels.extend);
  const move = button(labels.move);
  return {
    edge,
    pageOverflow: globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth,
    bodyOverflow: body ? body.scrollWidth - body.clientWidth : 0,
    // The panel clips what sticks out of it: an action pulled past the content edge needs the panel's gutter.
    panelOverflow: panel.scrollWidth - panel.clientWidth,
    dates: { left: textEdges(root.querySelector('time').parentElement).left },
    headingIcons: headings.slice(1).map((h) => rect(h.previousElementSibling ?? h).left),
    extendRight: extend ? glyphEdges(extend).right : null,
    moveRight: move ? glyphEdges(move).right : null,
    bookingLeft: booking ? glyphEdges(booking).left : null,
    chevronRight: booking ? rect([...booking.querySelectorAll('svg')].at(-1)).right : null,
    figureRight: figure && /\d/.test(figure.textContent) ? textEdges(figure).right : null,
    occupants,
    roomType: [...root.querySelectorAll('dd')].map((dd) => ({
      text: dd.textContent.trim(),
      clipped: dd.scrollWidth > dd.clientWidth + 1,
      right: textEdges(dd).right,
    })),
    footer: footer ? { bottom: rect(footer).bottom, innerHeight: globalThis.innerHeight } : null,
    buttons: [...panel.querySelectorAll('button')].map((el) => el.textContent.trim()),
    labels: [...root.querySelectorAll('dt, li > span:first-child')].map((el) => el.textContent.trim()),
    pills: [...root.querySelectorAll('[role="status"], span')].map((el) => el.textContent.trim()),
  };
}

// Real built Console with synthetic HTTP. The Lưu trú tab is one flat column: every block shares one left and right
// edge, each action sits at the right edge of the line it acts on, and long names wrap inside their own column.
it.runIf(process.env.FE_STAY_PANEL_LAYOUT_BROWSER_TEST === '1')(
  'lays out the stay tab on one edge and wraps long guest and room type names without clipping',
  async () => {
    const host = await startConsoleHost();
    const fixture = nativeReservationConsoleFixture();
    fixture.identity.permissionCodes.push('booking.booking.read');
    Object.assign(fixture.stays[0], {
      roomTypeName: longType,
      occupants: guests.map((fullName, index) => ({
        identityId: `person-${index + 1}`,
        guestId: null,
        ageGroup: 'ADULT',
        isPrimary: index === 0,
        erased: false,
        fullName,
      })),
    });
    fixture.handle = async ({ path, json }) => {
      if (
        path.endsWith('/staff/roster') ||
        path.endsWith('/tasks') ||
        path.endsWith('/guests') ||
        path.endsWith('/activities')
      ) {
        await json({ items: [], page: 0, size: 100, hasNext: false, nextCursor: null });
        return true;
      }
      if (path.includes('/configuration/')) {
        await json({ values: [] });
        return true;
      }
      return false;
    };
    let browser;
    const open = async (locale, viewport) => {
      const context = await browser.newContext({ viewport, locale });
      const page = await context.newPage();
      await fixture.install(page);
      await rememberConsoleSession(page, host.origin, fixture.session);
      await page.goto(`${host.origin}/hotel/reservations/stay-1`);
      const panelHeading = page.getByRole('heading', { name: /101/ }).first();
      await panelHeading.waitFor();
      await page.locator('section time').first().waitFor();
      return { context, page };
    };
    const measure = (page, locale) => page.evaluate(measurePanel, { labels: text[locale], names: guests });
    try {
      browser = await chromium.launch(browserOptions());
      for (const locale of Object.keys(text)) {
        const labels = text[locale];
        for (const viewport of viewports) {
          const where = `${locale} ${viewport.width}`;
          const { context, page } = await open(locale, viewport);
          const m = await measure(page, locale);
          const near = (a, b, message) =>
            expect(Math.abs(a - b), `${where}: ${message} (${a} vs ${b})`).toBeLessThanOrEqual(1.5);
          expect(m.pageOverflow, `${where}: page scrolls sideways`).toBeLessThanOrEqual(0);
          expect(m.bodyOverflow, `${where}: panel scrolls sideways`).toBeLessThanOrEqual(0);
          expect(m.panelOverflow, `${where}: panel content sticks out of the panel`).toBeLessThanOrEqual(0);
          // One left edge: dates, section icons and the booking row start at the same x.
          near(m.dates.left, m.edge.left, 'dates start at the shared left edge');
          for (const left of m.headingIcons) near(left, m.edge.left, 'section icon starts at the shared left edge');
          near(m.bookingLeft, m.edge.left, 'booking row icon starts at the shared left edge');
          // One right edge: each action, the amount and the chevron end where the rows end.
          near(m.extendRight, m.edge.right, `"${labels.extend}" ends at the shared right edge`);
          near(m.moveRight, m.edge.right, `"${labels.move}" ends at the shared right edge`);
          near(m.chevronRight, m.edge.right, 'booking chevron ends at the shared right edge');
          near(m.figureRight, m.edge.right, 'amount ends at the shared right edge');
          // Every guest is fully readable and keeps "documents" inside its own row.
          expect(
            m.occupants.map((person) => person.name),
            `${where}: guests`,
          ).toEqual(guests);
          for (const person of m.occupants) {
            expect(person.clipped, `${where}: "${person.name}" is clipped`).toBe(false);
            expect(person.nameInside, `${where}: "${person.name}" leaves its row`).toBe(true);
            expect(person.nameClearsAction, `${where}: "${person.name}" runs under its action`).toBe(true);
            expect(person.actionInside, `${where}: action of "${person.name}" leaves its row`).toBe(true);
            near(
              person.actionGlyphRight,
              m.edge.right,
              `"${labels.documents}" of "${person.name}" ends at the shared right edge`,
            );
          }
          expect(m.occupants[0].lines, `${where}: the 60-character name wraps instead of being cut`).toBeGreaterThan(1);
          for (const room of m.roomType) expect(room.clipped, `${where}: "${room.text}" is clipped`).toBe(false);
          expect(m.roomType.map((room) => room.text)).toContain(longType);
          // Check-out stays reachable while the long content scrolls (the desktop pane pins it to the panel bottom).
          expect(m.buttons).toContain(labels.checkout);
          if (viewport.width >= 1100)
            expect(m.footer.bottom, `${where}: check-out is pinned`).toBeLessThanOrEqual(m.footer.innerHeight + 1);
          await context.close();
        }
      }
      expect(fixture.errors).toEqual([]);
      expect(fixture.unexpected).toEqual([]);
    } finally {
      await cleanupAll(() => browser?.close(), host.stop);
    }
  },
  300000,
);

const stayFixture = (change) => {
  const fixture = nativeReservationConsoleFixture();
  fixture.identity.permissionCodes.push('booking.booking.read');
  fixture.handle = async ({ path, json }) => {
    if (
      path.endsWith('/staff/roster') ||
      path.endsWith('/tasks') ||
      path.endsWith('/guests') ||
      path.endsWith('/activities')
    ) {
      await json({ items: [], page: 0, size: 100, hasNext: false, nextCursor: null });
      return true;
    }
    if (path.includes('/configuration/')) {
      await json({ values: [] });
      return true;
    }
    return false;
  };
  change(fixture);
  return fixture;
};
const without = (fixture, ...codes) => {
  fixture.identity.permissionCodes = fixture.identity.permissionCodes.filter((code) => !codes.includes(code));
};

// Each permission and stay state changes what the tab shows; none may leave a gap, a stray action or a lost row.
it.runIf(process.env.FE_STAY_PANEL_LAYOUT_BROWSER_TEST === '1')(
  'keeps every permission and state of the stay tab',
  async () => {
    const host = await startConsoleHost();
    let browser;
    const states = [
      {
        name: 'in house, everything allowed',
        change: () => {},
        shown: [
          'Gia hạn',
          'Đổi phòng',
          'Xem giấy tờ',
          'Xem đặt phòng gốc',
          'Trả phòng',
          'Hạng phòng',
          'Gói giá',
          'Tiền phòng',
          'Khách đại diện',
          'Khách trải nghiệm 1',
        ],
        hidden: ['Đã trả phòng lúc', 'Giờ UTC'],
      },
      {
        name: 'no identity permission',
        change: (fixture) => without(fixture, 'guest.identity.read'),
        shown: ['Khách đại diện', 'Khách lưu trú 1', 'Gia hạn'],
        hidden: ['Xem giấy tờ', 'Khách trải nghiệm 1'],
      },
      {
        name: 'no folio permission, no rate plan, no booking',
        change: (fixture) => {
          without(fixture, 'billing.folio.read');
          fixture.stays[0].ratePlan = null;
          fixture.stays[0].bookingId = null;
        },
        shown: ['Hạng phòng', 'Xem giấy tờ'],
        hidden: ['Tiền phòng', 'Gói giá', 'Xem đặt phòng gốc'],
      },
      {
        name: 'cannot update the stay',
        change: (fixture) => without(fixture, 'reservation.reservation.update'),
        shown: ['Xem giấy tờ', 'Trả phòng'],
        hidden: ['Gia hạn', 'Đổi phòng'],
      },
      {
        name: 'external PMS is read only',
        change: (fixture) => {
          // The stay is external; the Console's native-only route gate is outside this layout test.
          fixture.stays[0].nativePms = false;
          fixture.stays[0].price = null;
        },
        shown: ['Xem giấy tờ', 'Hạng phòng'],
        hidden: ['Gia hạn', 'Đổi phòng', 'Trả phòng', 'Tiền phòng'],
      },
      {
        name: 'no occupants',
        change: (fixture) => {
          fixture.stays[0].occupants = [];
        },
        shown: ['Chưa có thông tin người lưu trú.', 'Gia hạn'],
        hidden: ['Xem giấy tờ', 'Khách đại diện'],
      },
      {
        name: 'checked out',
        change: (fixture) => {
          Object.assign(fixture.stays[0], { status: 'CHECKED_OUT', checkedOutAt: fixture.now });
        },
        shown: ['Đã trả phòng lúc', 'Xem giấy tờ', 'Xem đặt phòng gốc', 'Hạng phòng', 'Tiền phòng'],
        hidden: ['Gia hạn', 'Đổi phòng', 'Trả phòng', 'Đang ở'],
      },
    ];
    try {
      browser = await chromium.launch(browserOptions());
      for (const state of states) {
        const fixture = stayFixture(state.change);
        const context = await browser.newContext({ viewport: { width: 1536, height: 900 }, locale: 'vi-VN' });
        const page = await context.newPage();
        await fixture.install(page);
        await rememberConsoleSession(page, host.origin, fixture.session);
        await page.goto(`${host.origin}/hotel/reservations/stay-1`);
        const panel = page.getByRole('region', { name: 'Chi tiết lưu trú', exact: true });
        await panel.getByRole('heading', { name: /101/ }).waitFor();
        await panel.getByText('Hạng phòng', { exact: true }).waitFor();
        const present = async (label) =>
          (await panel.getByText(label, { exact: true }).count()) +
            (await panel.getByRole('button', { name: label, exact: true }).count()) >
          0;
        for (const label of state.shown) expect(await present(label), `${state.name}: "${label}" is shown`).toBe(true);
        for (const label of state.hidden)
          expect(await present(label), `${state.name}: "${label}" is hidden`).toBe(false);
        expect(fixture.errors, state.name).toEqual([]);
        expect(fixture.unexpected, state.name).toEqual([]);
        await context.close();
      }
    } finally {
      await cleanupAll(() => browser?.close(), host.stop);
    }
  },
  300000,
);
