import type { ConsoleNavigationItem } from '@/widgets/console-shell';

/**
 * A screen that exists only for a hotel running StayFlow PMS. A hotel on an external PMS still sees the tab, marked
 * blocked, and opening it explains why instead of showing the screen. `reason` is the translatable Vietnamese
 * sentence of that explanation; it names no software. `openWhileUnknown` keeps the tab usable
 * while the hotel record that decides the PMS mode has not loaded: the screen mounts without that record, so it
 * must not vanish nor be blocked on a guess. Screens that need the record stay hidden until the mode is known.
 */
export type NativeOnly = { reason: string; openWhileUnknown?: boolean };

/**
 * Hotel workspace items, the single declaration later PMS slices extend. `permission` is the hotel permission
 * code, or the codes of which any one suffices, that must be granted (never a role name); a screen with several
 * tabs lists the read code of every tab. `nativeOnly` items are blocked while the hotel runs an external PMS.
 * Staff, Managers and Owners see only effective hotel grants, already intersected with the current plan.
 * `ownerPath` points administrators to the corresponding shared administration screen.
 */
export type HotelNavigationEntry = ConsoleNavigationItem & {
  key: string;
  permission: string | readonly string[];
  nativeOnly?: NativeOnly;
  ownerPath?: string;
};
export const hotelNavigation: readonly HotelNavigationEntry[] = [
  {
    group: 'Vận hành',
    key: 'dashboard',
    path: '/hotel/dashboard',
    label: 'Tổng quan',
    icon: 'dashboard',
    permission: 'reporting.dashboard.read',
  },
  {
    group: 'Vận hành',
    key: 'bookings',
    path: '/hotel/bookings',
    label: 'Đặt phòng',
    icon: 'bookings',
    permission: 'booking.booking.read',
  },
  {
    group: 'Vận hành',
    key: 'reservations',
    path: '/hotel/reservations',
    label: 'Lưu trú',
    icon: 'reservations',
    permission: 'reservation.reservation.read',
    nativeOnly: {
      reason:
        'Khách sạn của bạn đang nhận phòng và trả phòng trên PMS ngoài. Lưu trú được ghi nhận ở PMS đó, StayFlow không xử lý nhận hay trả phòng để tránh lệch số liệu.',
      openWhileUnknown: true,
    },
  },
  {
    group: 'Vận hành',
    key: 'tasks',
    path: '/hotel/tasks',
    label: 'Công việc',
    icon: 'tasks',
    permission: 'task.task.read',
  },
  {
    group: 'Vận hành',
    key: 'guests',
    path: '/hotel/guests',
    label: 'Hồ sơ khách',
    icon: 'guests',
    permission: 'guest.guest.read',
  },
  {
    group: 'Kinh doanh & thu chi',
    key: 'pricing',
    path: '/hotel/pricing',
    label: 'Giá & khuyến mãi',
    icon: 'pricing',
    permission: 'pricing.rate.read',
    nativeOnly: {
      reason:
        'Khách sạn của bạn đang quản lý giá phòng và khuyến mãi trên PMS ngoài. Bảng giá được cập nhật ở PMS đó, StayFlow không lưu giá để tránh lệch số liệu.',
      openWhileUnknown: true,
    },
  },
  {
    group: 'Kinh doanh & thu chi',
    key: 'finance',
    path: '/hotel/finance',
    label: 'Thu chi',
    icon: 'finance',
    permission: ['finance.cash_entry.read', 'finance.cash_shift.read', 'finance.debt.read'],
    nativeOnly: {
      reason:
        'Khách sạn của bạn đang quản lý tiền, giá và hóa đơn trên PMS ngoài. Thu chi được ghi nhận ở PMS đó, StayFlow không lưu tiền để tránh lệch số liệu.',
    },
  },
  {
    group: 'Kinh doanh & thu chi',
    key: 'inventory',
    path: '/hotel/inventory',
    label: 'Kho',
    icon: 'inventory',
    permission: [
      'inventory.item.read',
      'inventory.supplier.read',
      'inventory.document.read',
      'inventory.service_order.read',
    ],
    nativeOnly: {
      reason:
        'Khách sạn của bạn đang quản lý bán hàng và tiền kho trên PMS ngoài. Nhập xuất kho và tiền dịch vụ được ghi nhận ở PMS đó, StayFlow không lưu tiền để tránh lệch số liệu.',
    },
  },
  {
    group: 'Kinh doanh & thu chi',
    key: 'einvoices',
    path: '/hotel/einvoices',
    label: 'Hóa đơn điện tử',
    icon: 'invoice',
    permission: ['einvoice.invoice.read', 'einvoice.provider.manage'],
    nativeOnly: {
      reason:
        'Khách sạn của bạn đang quản lý hóa đơn trên PMS ngoài. Hóa đơn điện tử được phát hành ở PMS đó, StayFlow không lưu hóa đơn để tránh lệch số liệu.',
    },
  },
  {
    group: 'Kinh doanh & thu chi',
    key: 'reports',
    path: '/hotel/reports',
    label: 'Báo cáo',
    icon: 'reports',
    permission: ['reporting.report.read', 'reporting.night_audit.read', 'finance.business_day.read'],
    nativeOnly: {
      reason:
        'Khách sạn của bạn đang quản lý doanh thu và số liệu tài chính trên PMS ngoài. Báo cáo được lập ở PMS đó, StayFlow không lưu tiền nên không có số liệu để báo cáo.',
      openWhileUnknown: true,
    },
  },
  {
    // Owner and manager only: `reporting.analytics.read` is not assignable to staff, and the plan must hold the
    // Operations insights cluster. A hotel on an external PMS keeps the page: guests and demand come from the
    // bookings StayFlow holds; only the cash tab is hidden by the page itself, as there is no cash book to read.
    group: 'Kinh doanh & thu chi',
    key: 'analytics',
    path: '/hotel/analytics',
    label: 'Phân tích',
    icon: 'analytics',
    permission: 'reporting.analytics.read',
  },
  {
    group: 'Quản trị khách sạn',
    key: 'audit',
    path: '/hotel/audit',
    label: 'Lịch sử hoạt động',
    icon: 'audit',
    permission: 'audit.event.read',
  },
  {
    group: 'Quản trị khách sạn',
    key: 'settings',
    path: '/hotel/settings',
    label: 'Cấu hình khách sạn',
    icon: 'settings',
    permission: 'configuration.business_policy.read',
    ownerPath: '/owner/settings',
  },
];
/** Effective hotel permissions come from Authorization for every hotel persona, including Owner. */
export type HotelNavigationContext = {
  permissions: readonly string[];
  native: boolean;
  nativeKnown?: boolean;
  roleCodes?: readonly string[];
};
/** Whether [codes] hold [permission], or any one of the listed codes. */
const holds = (permission: string | readonly string[], codes: readonly string[]) =>
  typeof permission === 'string' ? codes.includes(permission) : permission.some((code) => codes.includes(code));

const TASK_CONSOLE_STAFF_ROLES = new Set(['manager', 'receptionist']);

/** The Console task workspace is for hotel oversight and dispatch; task workers use the Staff app. */
export const canOpenTaskConsole = (type: string, roleCodes: readonly string[] = []) =>
  type === 'OWNER' || (type === 'STAFF' && roleCodes.some((role) => TASK_CONSOLE_STAFF_ROLES.has(role)));
/**
 * How a `nativeOnly` entry meets the hotel's PMS mode. Native hotels open everything. While the mode is unknown
 * (`nativeKnown === false`) an entry either stays open (`openWhileUnknown`, e.g. canonical stays, whose read grant
 * supplies its own safe hotel context and is never treated as a native write grant) or stays hidden. Only a hotel
 * known to run an external PMS gets the entry blocked.
 */
const nativeAccess = (entry: HotelNavigationEntry, context: HotelNavigationContext): 'open' | 'blocked' | 'hidden' =>
  !entry.nativeOnly || context.native
    ? 'open'
    : context.nativeKnown === false
      ? entry.nativeOnly.openWhileUnknown
        ? 'open'
        : 'hidden'
      : 'blocked';
/** The hotel entries this persona may see: those granted by permission, the blocked ones carrying their reason. */
const visibleEntries = (entries: readonly HotelNavigationEntry[], context: HotelNavigationContext, type: string) =>
  entries.flatMap((entry): HotelNavigationEntry[] => {
    if (entry.key === 'tasks' && !canOpenTaskConsole(type, context.roleCodes)) return [];
    if (!holds(entry.permission, context.permissions)) return [];
    const access = nativeAccess(entry, context);
    return access === 'hidden'
      ? []
      : [access === 'blocked' ? { ...entry, blockedReason: entry.nativeOnly!.reason } : entry];
  });

/** Operations lead the hotel menu; hotel administration and help remain distinct groups below. */
const ownerNavigation = (
  hotelEntries: readonly HotelNavigationEntry[],
  subscriptions: boolean,
  permissions: readonly string[],
): ConsoleNavigationItem[] =>
  (
    [
      ...hotelEntries.filter((entry) => entry.key === 'dashboard'),
      {
        permission: 'chatbot.chat.use',
        path: '/owner/assistant',
        label: 'Trợ lý AI',
        icon: 'assistant',
        group: 'Vận hành',
      },
      ...hotelEntries.filter((entry) => ['bookings', 'reservations', 'tasks', 'guests'].includes(entry.key)),
      { permission: 'property.room.read', path: '/owner/rooms', label: 'Phòng', icon: 'hotel', group: 'Vận hành' },
      ...hotelEntries.filter(
        (entry) => !['dashboard', 'bookings', 'reservations', 'tasks', 'guests'].includes(entry.key),
      ),
      {
        permission: 'staff.account.read',
        path: '/owner/members',
        label: 'Thành viên',
        icon: 'users',
        group: 'Quản trị khách sạn',
      },
      {
        permission: 'communication.channel.read',
        path: '/owner/channels',
        label: 'Kênh liên lạc',
        icon: 'channels',
        group: 'Quản trị khách sạn',
      },
      {
        permission: 'analytic.process.monitor',
        path: '/owner/workflow',
        label: 'Vận hành',
        icon: 'workflow',
        group: 'Quản trị khách sạn',
      },
      {
        permission: ['property.accommodation.read', 'configuration.business_policy.read'],
        path: '/owner/settings',
        label: 'Cấu hình khách sạn',
        icon: 'settings',
        group: 'Quản trị khách sạn',
      },
      ...(subscriptions
        ? [{ path: '/owner/subscriptions', label: 'Gói StayFlow', icon: 'plans' as const, group: 'Quản trị khách sạn' }]
        : []),
      { path: '/owner/downloads', label: 'Tải ứng dụng', icon: 'download', group: 'Hỗ trợ' },
      { path: '/owner/tickets', label: 'Ticket hỗ trợ', icon: 'ticket', group: 'Hỗ trợ' },
    ] as ConsoleNavigationItem[]
  ).filter((item) => !item.permission || holds(item.permission, permissions));

/** Labels are Vietnamese source keys; the app translates them at render so they follow a language switch. */
export const navigationFor = (
  type: string,
  permissions?: readonly string[],
  hotel?: HotelNavigationContext,
): ConsoleNavigationItem[] =>
  type === 'STAFF'
    ? hotel?.roleCodes?.includes('manager')
      ? ownerNavigation(
          visibleEntries(
            hotelNavigation.filter((entry) => !entry.ownerPath),
            hotel,
            type,
          ),
          false,
          hotel.permissions,
        )
      : hotel
        ? visibleEntries(hotelNavigation, hotel, type)
        : []
    : type === 'ADMIN'
      ? [
          { path: '/admin/clients', label: 'Khách hàng', icon: 'hotel', group: 'Vận hành' },
          { path: '/admin/trial-requests', label: 'Đăng ký dùng thử', icon: 'trial', group: 'Vận hành' },
          { path: '/admin/app-updates', label: 'Cập nhật ứng dụng', icon: 'settings', group: 'Quản trị hệ thống' },
          { path: '/admin/subscriptions', label: 'Gói StayFlow', icon: 'plans', group: 'Quản trị hệ thống' },
          { path: '/admin/subscription-prices', label: 'Bảng giá StayFlow', icon: 'plans', group: 'Quản trị hệ thống' },
          { path: '/admin/agencies', label: 'Đối tác', icon: 'users', group: 'Quản trị hệ thống' },
          { path: '/admin/permissions', label: 'Phân quyền', icon: 'permissions', group: 'Quản trị hệ thống' },
          { path: '/admin/downloads', label: 'Tải ứng dụng', icon: 'download', group: 'Hỗ trợ' },
          { path: '/admin/tickets', label: 'Ticket hỗ trợ', icon: 'ticket', group: 'Hỗ trợ' },
        ]
      : type === 'AGENCY'
        ? (
            [
              { path: '/provider/clients', label: 'Khách hàng', icon: 'hotel', permission: 'admin.client.read' },
              {
                path: '/provider/subscriptions',
                label: 'Gói StayFlow',
                icon: 'plans',
                permission: 'admin.client.read',
              },
              { path: '/provider/team', label: 'Đội ngũ', icon: 'users' },
              {
                path: '/provider/conversation',
                label: 'Trao đổi Agency',
                icon: 'channels',
                permission: 'admin.communication.read',
              },
              // Everyone may download the apps, so the entry has no grant.
              { path: '/provider/downloads', label: 'Tải ứng dụng', icon: 'download' },
              // Every Agency may raise its own tickets to Admin; the hotel ticket inbox inside keeps its grant.
              { path: '/provider/tickets', label: 'Ticket hỗ trợ', icon: 'ticket' },
              {
                path: '/provider/trial-requests',
                label: 'Đăng ký dùng thử',
                icon: 'trial',
                permission: 'admin.trial.read',
              },
              ...(permissions?.includes('admin.access.read') || permissions?.includes('admin.template.update')
                ? [
                    {
                      path: '/provider/permissions',
                      label: 'Phân quyền',
                      icon: 'permissions',
                    },
                  ]
                : []),
            ] as ConsoleNavigationItem[]
          )
            .filter((item) => !permissions || !item.permission || holds(item.permission, permissions))
            .sort((a, b) => {
              const order = [
                '/provider/clients',
                '/provider/trial-requests',
                '/provider/subscriptions',
                '/provider/team',
                '/provider/conversation',
                '/provider/permissions',
                '/provider/downloads',
                '/provider/tickets',
              ];
              return order.indexOf(a.path) - order.indexOf(b.path);
            })
            .map((item) => ({
              ...item,
              group:
                item.icon === 'ticket' || item.icon === 'download'
                  ? 'Hỗ trợ'
                  : item.path === '/provider/team' || item.path === '/provider/conversation'
                    ? 'Agency'
                    : item.icon === 'permissions'
                      ? 'Quản trị tài khoản'
                      : 'Vận hành',
            }))
        : ownerNavigation(
            hotel
              ? visibleEntries(
                  hotelNavigation.filter((entry) => !entry.ownerPath),
                  hotel,
                  type,
                )
              : [],
            true,
            hotel?.permissions ?? [],
          );

/**
 * Whether the menu is final, so an unknown path may be redirected. Admin, Agency and Staff rights must be loaded, and
 * the hotel record that decides the PMS mode must have settled: while it loads `native` reads false, and a hard
 * reload of a native-only screen (finance, inventory, e-invoices) would bounce to the first menu entry. Staff
 * without `property.accommodation.read` get no hotel record, so nothing is waited for.
 */
export function navigationSettled(
  type: string,
  state: { rightsLoaded: boolean; hotelReadable: boolean; hotelPending: boolean },
): boolean {
  if (type === 'OWNER') return state.rightsLoaded && !state.hotelPending;
  if (!state.rightsLoaded) return false;
  return type !== 'STAFF' || !state.hotelReadable || !state.hotelPending;
}

/** Legacy Agency/Staff entrances now open the same Console form. Admin remains separate. */
export function loginTypeFor(pathname: string, lastType?: string): 'CONSOLE' | 'ADMIN' {
  if (pathname === '/login/admin') return 'ADMIN';
  if (pathname === '/login' || pathname === '/login/agency' || pathname === '/login/staff') return 'CONSOLE';
  return lastType === 'ADMIN' ? 'ADMIN' : 'CONSOLE';
}
