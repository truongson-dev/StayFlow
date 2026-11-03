import { expect, it } from 'vitest';
import { consoleCatalogs } from '../../shared/i18n';
import { canOpenTaskConsole, hotelNavigation, loginTypeFor, navigationFor, navigationSettled } from './navigation';

const allHotelPermissions = [
  ...hotelNavigation.flatMap((entry) => (typeof entry.permission === 'string' ? [entry.permission] : entry.permission)),
  'property.room.read',
  'staff.account.read',
  'communication.channel.read',
  'analytic.process.monitor',
  'property.accommodation.read',
  'chatbot.chat.use',
];
const allHotelContext = { permissions: allHotelPermissions, native: false };

it('exposes connected hotel administration to Owner without provider routes, external tabs included', () => {
  expect(navigationFor('OWNER', undefined, allHotelContext).map((item) => item.path)).toEqual([
    '/hotel/dashboard',
    '/owner/assistant',
    '/hotel/bookings',
    '/hotel/reservations',
    '/hotel/tasks',
    '/hotel/guests',
    '/owner/rooms',
    '/hotel/pricing',
    '/hotel/finance',
    '/hotel/inventory',
    '/hotel/einvoices',
    '/hotel/reports',
    '/hotel/analytics',
    '/hotel/audit',
    '/owner/members',
    '/owner/channels',
    '/owner/workflow',
    '/owner/settings',
    '/owner/subscriptions',
    '/owner/downloads',
    '/owner/tickets',
  ]);
  for (const type of ['AGENCY']) {
    expect(navigationFor(type).every((item) => item.path.startsWith('/provider/'))).toBe(true);
  }
});

it('gives every Owner menu entry its own icon, so the icon rail tells them apart (C12)', () => {
  const icons = navigationFor('OWNER', undefined, { permissions: allHotelPermissions, native: true }).map(
    (item) => item.icon,
  );
  expect(new Set(icons).size).toBe(icons.length);
});

it('keeps Admin routes separate and filters Agency navigation by current grants', () => {
  expect(navigationFor('ADMIN').map((n) => n.path)).toEqual([
    '/admin/clients',
    '/admin/trial-requests',
    '/admin/app-updates',
    '/admin/subscriptions',
    '/admin/subscription-prices',
    '/admin/agencies',
    '/admin/permissions',
    '/admin/downloads',
    '/admin/tickets',
  ]);
  expect(navigationFor('AGENCY', ['admin.client.read']).map((n) => n.path)).toEqual([
    '/provider/clients',
    '/provider/subscriptions',
    '/provider/team',
    '/provider/downloads',
    '/provider/tickets',
  ]);
  expect(navigationFor('AGENCY', ['admin.trial.read']).map((n) => n.path)).toEqual([
    '/provider/trial-requests',
    '/provider/team',
    '/provider/downloads',
    '/provider/tickets',
  ]);
  // Raising a ticket to Admin needs no grant, so tickets stay reachable for every Agency.
  expect(navigationFor('AGENCY', []).map((n) => n.path)).toEqual([
    '/provider/team',
    '/provider/downloads',
    '/provider/tickets',
  ]);
});

it('offers the app downloads to every Console type, above the tickets in the Hỗ trợ group, with no grant', () => {
  const menus = {
    OWNER: navigationFor('OWNER', undefined, { permissions: [], native: false }),
    // A hotel manager sees the Owner menu.
    MANAGER: navigationFor('STAFF', undefined, { permissions: [], native: false, roleCodes: ['manager'] }),
    ADMIN: navigationFor('ADMIN'),
    AGENCY: navigationFor('AGENCY', []),
  };
  const roots = { OWNER: 'owner', MANAGER: 'owner', ADMIN: 'admin', AGENCY: 'provider' } as const;
  for (const [type, menu] of Object.entries(menus) as [keyof typeof menus, (typeof menus)['OWNER']][]) {
    const support = menu.filter((item) => item.group === 'Hỗ trợ');
    expect(
      support.map((item) => [item.path, item.label, item.icon, item.permission]),
      type,
    ).toEqual([
      [`/${roots[type]}/downloads`, 'Tải ứng dụng', 'download', undefined],
      [`/${roots[type]}/tickets`, 'Ticket hỗ trợ', 'ticket', undefined],
    ]);
  }
  // Staff without the manager role have no Hỗ trợ group, so they get no download entry either.
  expect(
    navigationFor('STAFF', undefined, { permissions: ['booking.booking.read'], native: false }).map((n) => n.path),
  ).not.toContain('/owner/downloads');
});

it('keeps every menu label a translatable key', () => {
  const all = ['ADMIN', 'OWNER'].flatMap((type) => navigationFor(type));
  const agency = navigationFor('AGENCY', ['admin.access.read']);
  for (const { label } of [...all, ...agency]) {
    expect(consoleCatalogs.en[label], label).toBeDefined();
    expect(consoleCatalogs.ko[label], label).toBeDefined();
  }
});

it('builds the Staff menu from hotel permission codes only', () => {
  expect(navigationFor('STAFF')).toEqual([]);
  expect(navigationFor('STAFF', undefined, { permissions: [], native: true })).toEqual([]);
  expect(
    navigationFor('STAFF', undefined, { permissions: ['configuration.business_policy.read'], native: false }).map(
      (n) => n.path,
    ),
  ).toEqual(['/hotel/settings']);
  expect(
    navigationFor('STAFF', undefined, {
      permissions: ['booking.booking.read', 'guest.guest.read', 'reporting.report.export'],
      native: false,
    }).map((n) => n.path),
  ).toEqual(['/hotel/bookings', '/hotel/guests']);
});

it('shows the Console task workspace only to Owner, Manager and Receptionist', () => {
  const taskAccess = { permissions: ['task.task.read'], native: true };
  const paths = (type: string, roleCodes: string[] = []) =>
    navigationFor(type, undefined, { ...taskAccess, roleCodes }).map((item) => item.path);

  expect(paths('OWNER')).toContain('/hotel/tasks');
  expect(paths('STAFF', ['manager'])).toContain('/hotel/tasks');
  expect(paths('STAFF', ['receptionist'])).toContain('/hotel/tasks');
  expect(paths('STAFF', ['housekeeper', 'receptionist'])).toContain('/hotel/tasks');

  for (const roles of [[], ['housekeeper'], ['accountant'], ['storekeeper']]) {
    expect(paths('STAFF', roles)).not.toContain('/hotel/tasks');
  }
  expect(canOpenTaskConsole('ADMIN')).toBe(false);
  expect(canOpenTaskConsole('AGENCY')).toBe(false);
});

it('declares every hotel entry once, with a permission code and a hotel path', () => {
  const keys = hotelNavigation.map((entry) => entry.key);
  expect(new Set(keys).size).toBe(keys.length);
  for (const entry of hotelNavigation) {
    const codes = typeof entry.permission === 'string' ? [entry.permission] : entry.permission;
    expect(codes.length).toBeGreaterThan(0);
    for (const code of codes) expect(code).toMatch(/^[a-z_]+\.[a-z_]+\.[a-z_]+$/);
    expect(entry.path.startsWith('/hotel/')).toBe(true);
    expect(consoleCatalogs.en[entry.label], entry.label).toBeDefined();
    expect(consoleCatalogs.ko[entry.label], entry.label).toBeDefined();
  }
  // Owner gets every hotel operation and its own administration doors once; an external PMS blocks, never drops.
  for (const native of [true, false]) {
    const menu = navigationFor('OWNER', undefined, { permissions: allHotelPermissions, native });
    expect(menu.filter((item) => item.path.startsWith('/hotel/')).map((item) => item.path)).toEqual(
      hotelNavigation.filter((entry) => !entry.ownerPath).map((entry) => entry.path),
    );
    expect(new Set(menu.map((item) => item.path)).size).toBe(menu.length);
  }
  for (const entry of hotelNavigation.filter((item) => item.ownerPath))
    expect(navigationFor('OWNER', undefined, allHotelContext).some((item) => item.path === entry.ownerPath)).toBe(true);
});

it('opens the PMS back office in native mode and only for the matching read code', () => {
  const paths = (permissions: string[], native: boolean) =>
    navigationFor('STAFF', undefined, { permissions, native }).map((n) => n.path);
  expect(paths(['finance.cash_entry.read'], true)).toEqual(['/hotel/finance']);
  expect(paths(['finance.cash_entry.read', 'inventory.item.read', 'einvoice.invoice.read'], false)).toEqual([
    '/hotel/finance',
    '/hotel/inventory',
    '/hotel/einvoices',
  ]);
  expect(paths(['inventory.item.read', 'einvoice.invoice.read'], true)).toEqual([
    '/hotel/inventory',
    '/hotel/einvoices',
  ]);
  // Each back office screen opens with the read code of any one of its tabs.
  expect(paths(['finance.cash_shift.read'], true)).toEqual(['/hotel/finance']);
  expect(paths(['finance.debt.read'], true)).toEqual(['/hotel/finance']);
  expect(paths(['inventory.supplier.read'], true)).toEqual(['/hotel/inventory']);
  expect(paths(['inventory.document.read'], true)).toEqual(['/hotel/inventory']);
  expect(paths(['inventory.service_order.read'], true)).toEqual(['/hotel/inventory']);
  expect(paths(['einvoice.provider.manage'], true)).toEqual(['/hotel/einvoices']);
  expect(paths(['finance.cash_entry.create', 'inventory.item.manage', 'einvoice.invoice.issue'], true)).toEqual([]);
  expect(
    navigationFor('OWNER', undefined, { permissions: allHotelPermissions, native: true })
      .map((n) => n.path)
      .filter((path) => path.startsWith('/hotel/')),
  ).toEqual(expect.arrayContaining(['/hotel/finance', '/hotel/inventory', '/hotel/einvoices']));
  expect(
    navigationFor('OWNER', undefined, { permissions: allHotelPermissions, native: false })
      .filter((item) => ['/hotel/finance', '/hotel/inventory', '/hotel/einvoices'].includes(item.path))
      .every((item) => !!item.blockedReason),
  ).toBe(true);
});

it('redirects an unknown path only once rights and the hotel PMS mode have settled', () => {
  const state = { rightsLoaded: true, hotelReadable: true, hotelPending: false };
  // A hard reload of /hotel/inventory: while the hotel loads, native reads false and the entry stays hidden, not blocked.
  expect(
    navigationFor('STAFF', undefined, { permissions: ['inventory.item.read'], native: false, nativeKnown: false }).map(
      (n) => n.path,
    ),
  ).not.toContain('/hotel/inventory');
  expect(navigationSettled('STAFF', { ...state, hotelPending: true })).toBe(false);
  expect(navigationSettled('OWNER', { ...state, rightsLoaded: false, hotelPending: true })).toBe(false);
  expect(navigationSettled('STAFF', state)).toBe(true);
  expect(navigationSettled('OWNER', { ...state, rightsLoaded: false })).toBe(false);
  expect(navigationSettled('OWNER', state)).toBe(true);
  // Staff who may not read the hotel never get its record: nothing to wait for.
  expect(navigationSettled('STAFF', { ...state, hotelReadable: false, hotelPending: true })).toBe(true);
  expect(navigationSettled('STAFF', { ...state, rightsLoaded: false })).toBe(false);
  expect(navigationSettled('AGENCY', { ...state, rightsLoaded: false })).toBe(false);
  expect(navigationSettled('ADMIN', { rightsLoaded: true, hotelReadable: false, hotelPending: true })).toBe(true);
});

it('returns an expired session to the sign-in form of the account that was signed in', () => {
  expect(loginTypeFor('/hotel/inventory', 'STAFF')).toBe('CONSOLE');
  expect(loginTypeFor('/provider/clients', 'AGENCY')).toBe('CONSOLE');
  expect(loginTypeFor('/hotel/inventory')).toBe('CONSOLE');
  expect(loginTypeFor('/owner/rooms', 'OWNER')).toBe('CONSOLE');
  // A login path always wins, so the links between sign-in forms keep working.
  expect(loginTypeFor('/login', 'STAFF')).toBe('CONSOLE');
  expect(loginTypeFor('/login/staff')).toBe('CONSOLE');
  expect(loginTypeFor('/login/admin', 'STAFF')).toBe('ADMIN');
  expect(loginTypeFor('/login/agency')).toBe('CONSOLE');
});

it('exposes end-of-day checks independently from report-reading and excludes close-only access', () => {
  expect(
    navigationFor('STAFF', undefined, { permissions: ['finance.business_day.read'], native: true }).map((n) => n.path),
  ).toEqual(['/hotel/reports']);
  expect(
    navigationFor('STAFF', undefined, { permissions: ['reporting.night_audit.read'], native: true }).map((n) => n.path),
  ).toEqual(['/hotel/reports']);
  expect(navigationFor('STAFF', undefined, { permissions: ['finance.business_day.close'], native: true })).toEqual([]);
});

it('keeps operations before administration and support for every persona', () => {
  for (const type of ['OWNER', 'ADMIN', 'AGENCY']) {
    const menu = navigationFor(type, undefined, { permissions: allHotelPermissions, native: true });
    expect(menu[0]?.group).toBe('Vận hành');
    expect(menu.at(-1)?.group).toBe('Hỗ trợ');
    const admin = menu.findIndex((item) => item.group?.startsWith('Quản trị'));
    expect(menu.slice(admin).some((item) => item.group === 'Vận hành')).toBe(false);
    for (const item of menu) {
      expect(consoleCatalogs.en[item.group!], item.group).toBeDefined();
      expect(consoleCatalogs.ko[item.group!], item.group).toBeDefined();
    }
  }
});

it('filters both Owner and manager menus by current effective plan permissions', () => {
  for (const native of [false, true]) {
    const context = { permissions: allHotelPermissions, native, roleCodes: ['manager'] };
    expect(navigationFor('STAFF', undefined, context)).toEqual(
      navigationFor('OWNER', undefined, context).filter((item) => item.path !== '/owner/subscriptions'),
    );
    const reduced = { ...context, permissions: ['booking.booking.read', 'staff.account.read'] };
    expect(navigationFor('OWNER', undefined, reduced).map((item) => item.path)).toEqual([
      '/hotel/bookings',
      '/owner/members',
      '/owner/subscriptions',
      '/owner/downloads',
      '/owner/tickets',
    ]);
    expect(navigationFor('STAFF', undefined, reduced).map((item) => item.path)).toEqual([
      '/hotel/bookings',
      '/owner/members',
      '/owner/downloads',
      '/owner/tickets',
    ]);
    expect(
      navigationFor('STAFF', undefined, { ...reduced, roleCodes: ['receptionist'] }).map((item) => item.path),
    ).toEqual(['/hotel/bookings']);
  }
});

it('keeps support and subscription access without granting tenant features while rights are absent or empty', () => {
  for (const context of [undefined, { permissions: [], native: true }]) {
    expect(navigationFor('OWNER', undefined, context).map((item) => item.path)).toEqual([
      '/owner/subscriptions',
      '/owner/downloads',
      '/owner/tickets',
    ]);
  }
  expect(
    navigationFor('STAFF', undefined, { permissions: [], native: true, roleCodes: ['manager'] }).map(
      (item) => item.path,
    ),
  ).toEqual(['/owner/downloads', '/owner/tickets']);
});

it('opens canonical stays by their own read grant when PMS metadata is unknown, never inventing a native write grant', () => {
  const paths = (permissions: string[], native: boolean, nativeKnown: boolean) =>
    navigationFor('STAFF', undefined, { permissions, native, nativeKnown }).map((item) => item.path);
  expect(paths(['reservation.reservation.read'], true, true)).toEqual(['/hotel/reservations']);
  expect(paths(['reservation.reservation.read'], false, false)).toEqual(['/hotel/reservations']);
  expect(paths(['reservation.reservation.read'], false, true)).toEqual(['/hotel/reservations']);
  expect(paths(['booking.booking.read'], false, false)).toEqual(['/hotel/bookings']);
  expect(paths(['finance.cash_entry.read', 'inventory.item.read'], false, false)).toEqual([]);
});

it('shows internal Agency chat only with the read grant, including read-only members', () => {
  expect(navigationFor('AGENCY', ['admin.communication.read']).map((item) => item.path)).toContain(
    '/provider/conversation',
  );
  expect(navigationFor('AGENCY', ['admin.communication.send']).map((item) => item.path)).not.toContain(
    '/provider/conversation',
  );
  expect(navigationFor('ADMIN').map((item) => item.path)).not.toContain('/provider/conversation');
});

it('keeps subscription ownership controls out of the Staff manager menu', () => {
  expect(navigationFor('OWNER', undefined, allHotelContext).some((item) => item.path === '/owner/subscriptions')).toBe(
    true,
  );
  expect(
    navigationFor('STAFF', undefined, { roleCodes: ['manager'], permissions: [], native: true }).some(
      (item) => item.path === '/owner/subscriptions',
    ),
  ).toBe(false);
});

const blockedTabs = [
  '/hotel/reservations',
  '/hotel/pricing',
  '/hotel/finance',
  '/hotel/inventory',
  '/hotel/einvoices',
  '/hotel/reports',
];
const blockedPaths = (items: { path: string; blockedReason?: string }[]) =>
  items.filter((item) => item.blockedReason).map((item) => item.path);

it('shows the native-only tabs to an external-PMS hotel as blocked, the same for Owner, Manager and Staff', () => {
  const context = { permissions: allHotelPermissions, native: false, nativeKnown: true };
  const owner = navigationFor('OWNER', undefined, context);
  const manager = navigationFor('STAFF', undefined, { ...context, roleCodes: ['manager'] });
  const staff = navigationFor('STAFF', undefined, context);
  for (const menu of [owner, manager, staff]) expect(blockedPaths(menu)).toEqual(blockedTabs);
  // Everything else stays reachable and unblocked.
  expect(owner.filter((item) => !item.blockedReason).map((item) => item.path)).toEqual(
    expect.arrayContaining([
      '/hotel/dashboard',
      '/owner/assistant',
      '/hotel/bookings',
      '/hotel/guests',
      '/owner/rooms',
      '/hotel/analytics',
      '/hotel/audit',
      '/owner/members',
      '/owner/channels',
      '/owner/workflow',
      '/owner/settings',
      '/owner/subscriptions',
      '/owner/downloads',
      '/owner/tickets',
    ]),
  );
  expect(staff.filter((item) => !item.blockedReason).map((item) => item.path)).toEqual([
    '/hotel/dashboard',
    '/hotel/bookings',
    '/hotel/guests',
    '/hotel/analytics',
    '/hotel/audit',
    '/hotel/settings',
  ]);
});

it('leaves a native hotel exactly as it was, with nothing blocked', () => {
  for (const context of [
    { permissions: allHotelPermissions, native: true, nativeKnown: true },
    { permissions: allHotelPermissions, native: true },
  ]) {
    expect(blockedPaths(navigationFor('OWNER', undefined, context))).toEqual([]);
    expect(blockedPaths(navigationFor('STAFF', undefined, { ...context, roleCodes: ['manager'] }))).toEqual([]);
    expect(navigationFor('STAFF', undefined, context)).toEqual(
      hotelNavigation.filter((entry) => entry.key !== 'tasks'),
    );
  }
});

it('never blocks while the PMS mode is unknown: stays and prices and reports open, the money screens stay hidden', () => {
  const unknown = { permissions: allHotelPermissions, native: false, nativeKnown: false };
  for (const menu of [
    navigationFor('OWNER', undefined, unknown),
    navigationFor('STAFF', undefined, { ...unknown, roleCodes: ['manager'] }),
    navigationFor('STAFF', undefined, unknown),
  ]) {
    expect(blockedPaths(menu)).toEqual([]);
    const paths = menu.map((item) => item.path);
    expect(paths).toEqual(expect.arrayContaining(['/hotel/reservations', '/hotel/pricing', '/hotel/reports']));
    for (const hidden of ['/hotel/finance', '/hotel/inventory', '/hotel/einvoices'])
      expect(paths).not.toContain(hidden);
  }
});

it('still hides a blocked tab from someone without its read grant', () => {
  const external = { native: false, nativeKnown: true };
  expect(navigationFor('STAFF', undefined, { ...external, permissions: ['booking.booking.read'] })).toEqual([
    hotelNavigation.find((entry) => entry.key === 'bookings'),
  ]);
  expect(
    navigationFor('STAFF', undefined, {
      ...external,
      permissions: ['finance.cash_entry.create', 'inventory.item.manage', 'reporting.report.export'],
    }),
  ).toEqual([]);
  expect(
    navigationFor('STAFF', undefined, { ...external, permissions: ['finance.debt.read'] }).map((item) => [
      item.path,
      !!item.blockedReason,
    ]),
  ).toEqual([['/hotel/finance', true]]);
});

it('explains every blocked tab in each language, naming the hotel PMS', () => {
  const nativeOnly = hotelNavigation.filter((entry) => entry.nativeOnly);
  expect(nativeOnly.map((entry) => entry.path)).toEqual(blockedTabs);
  for (const { nativeOnly: rule } of nativeOnly) {
    for (const catalog of [consoleCatalogs.en, consoleCatalogs.ko])
      expect(catalog[rule!.reason], rule!.reason).toBeDefined();
    // The sentence names no software: StayFlow does not know which one an external hotel runs.
    expect(rule!.reason).not.toContain('{0}');
  }
  for (const text of ['Tính năng này không dùng cho khách sạn dùng PMS ngoài', 'Tôi hiểu rồi']) {
    expect(consoleCatalogs.en[text], text).toBeDefined();
    expect(consoleCatalogs.ko[text], text).toBeDefined();
  }
});

it('puts Phân tích right under Báo cáo, only for a viewer who holds the analytics grant, on any PMS', () => {
  const grants = ['reporting.report.read', 'reporting.analytics.read'];
  for (const native of [true, false]) {
    const paths = navigationFor('OWNER', undefined, { permissions: grants, native, nativeKnown: true });
    const analytics = paths.find((item) => item.path === '/hotel/analytics');
    expect(analytics?.label).toBe('Phân tích');
    expect(analytics?.blockedReason).toBeUndefined();
    expect(paths.map((item) => item.path).indexOf('/hotel/analytics')).toBe(
      paths.map((item) => item.path).indexOf('/hotel/reports') + 1,
    );
  }
  // A plan without the Operations insights cluster leaves the grant out of the effective permissions.
  expect(
    navigationFor('OWNER', undefined, { permissions: ['reporting.report.read'], native: true }).map(
      (item) => item.path,
    ),
  ).not.toContain('/hotel/analytics');
});
