vi.mock('@/shared/ui', () => ({
  ConsoleDataWorkspace: 'DataWorkspace',
  ConsoleDataView: 'DataView',
  ConsoleFilterFields: 'ConsoleFilterFields',
}));
import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import type { CheckOutProcessPort } from '@repo/features/check-out-process';
// What the page keeps between renders, by call order, the way React would; a setter changes it for the next render.
const memory = vi.hoisted(() => ({ slots: [] as unknown[], known: [] as boolean[], cursor: 0 }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const slot = memory.cursor++;
    if (!memory.known[slot]) {
      memory.slots[slot] = typeof initial === 'function' ? initial() : initial;
      memory.known[slot] = true;
    }
    return [
      memory.slots[slot],
      (next: unknown) => {
        memory.slots[slot] = typeof next === 'function' ? next(memory.slots[slot]) : next;
      },
    ];
  },
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: vi.fn(),
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    [
      'LoadFailedState',
      'ToastNotice',
      'Button',
      'DateRangePicker',
      'DatePicker',
      'SlidersHorizontal',
      'StatusPill',
      'Text',
      'ChevronLeft',
      'ChevronDown',
      'ChevronRight',
      'Maximize2',
      'Minimize2',
      'Plus',
      'Info',
    ].map((name) => [name, name]),
  ),
);
vi.mock('@di/ui/option-dialog.web', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('@di/ui/desktop.web', () => ({ Pagination: 'Pagination', SelectField: 'SelectField', surfaceStyles: {} }));
vi.mock('@di/ui/data-workspace.web', () => ({
  DataWorkspace: 'DataWorkspace',
  DataWorkspaceSearch: 'DataWorkspaceSearch',
  DataView: 'DataView',
}));
vi.mock('@/shared/platform', () => ({ useMediaQuery: () => false }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: String, intl: 'vi-VN' }),
}));
vi.mock('@/shared/lib', () => ({
  bookingStatusTone: () => 'neutral',
  followDay: (day: string) => day,
  formatDate: String,
  requestError: String,
  useFollowingToday: (today: string) => [today, vi.fn()],
  useHotelToday: () => '2026-11-07',
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({}),
  useQuery: () => ({ data: undefined, isPending: true, isError: false, error: null, refetch: vi.fn() }),
}));
vi.mock('@/widgets/manual-booking', () => ({
  ManualBookingDialog: 'ManualBookingDialog',
  EditBookingDialog: 'EditBookingDialog',
  BookingTransitionDialog: 'BookingTransitionDialog',
}));
vi.mock('@/widgets/reservation-actions', () => ({ BookingCheckoutDialog: 'BookingCheckoutDialog' }));
vi.mock('@/widgets/reservation-folio', () => ({ CheckoutSettlement: 'CheckoutSettlement' }));
vi.mock('@/widgets/booking-detail', () => ({ BookingDetailDrawer: 'BookingDetailDrawer' }));
vi.mock('./booking-kanban', () => ({ BookingKanban: 'BookingKanban' }));
vi.mock('./unassigned-rooms-indicator', () => ({ UnassignedRoomsIndicator: 'UnassignedRoomsIndicator' }));
vi.mock('./unassigned-rooms-dialog', () => ({ UnassignedRoomsDialog: 'UnassignedRoomsDialog' }));
import { HotelBookingsPage } from './hotel-bookings-page';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
const processSteps: CheckOutProcessPort = { openCase: vi.fn(), step: vi.fn(), abandon: vi.fn() };
const render = () => {
  memory.cursor = 0;
  return nodes(
    HotelBookingsPage({
      client: createHttpClient({ baseUrl: 'https://api.test' }),
      sessionScope: 'staff',
      accommodationId: 'hotel',
      timeZone: 'Asia/Ho_Chi_Minh',
      can: () => true,
      processSteps,
      initialBookingId: 'b-1',
      managedStays: true,
    }),
  );
};
beforeEach(() => {
  vi.stubGlobal('React', React);
  memory.slots = [];
  memory.known = [];
});
afterEach(() => vi.unstubAllGlobals());

it('gives the checkout dialog the process log when the desk checks a booking out from its drawer', () => {
  const drawer = render().find((node) => node.type === 'BookingDetailDrawer')!;
  (drawer.props.onCheckOut as () => void)();
  const dialog = render().find((node) => node.type === 'BookingCheckoutDialog')!;
  expect(dialog.props.bookingId).toBe('b-1');
  expect(dialog.props.processSteps).toBe(processSteps);
});
