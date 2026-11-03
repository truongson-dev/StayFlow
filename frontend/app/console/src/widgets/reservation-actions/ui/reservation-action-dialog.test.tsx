import * as React from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import type { CheckOutProcessPort } from '@repo/features/check-out-process';
const state = vi.hoisted(() => ({
  bookingId: null as string | null,
  checkout: null as unknown,
  failed: false,
  loading: false,
}));
vi.mock('@di/ui', () => Object.fromEntries(['Button', 'LoadFailedState', 'Text', 'ToastNotice'].map((x) => [x, x])));
vi.mock('@di/ui/desktop.web', () => ({ DesktopOverlay: 'DesktopOverlay' }));
vi.mock('@/shared/i18n', () => ({ useConsoleText: () => ({ t: (key: string) => key, message: String }) }));
vi.mock('@/shared/lib', () => ({ requestError: String }));
vi.mock('./receive-reservation-dialog', () => ({ ReceiveReservationDialog: 'ReceiveReservationDialog' }));
vi.mock('./change-reservation-dialog', () => ({ ChangeReservationDialog: 'ChangeReservationDialog' }));
vi.mock('./checkout-reservation-dialog', () => ({ CheckoutReservationDialog: 'CheckoutReservationDialog' }));
vi.mock('./booking-checkout-dialog', () => ({ BookingCheckoutDialog: 'BookingCheckoutDialog' }));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQuery: ({ queryKey }: { queryKey: string[] }) =>
    queryKey[0] === 'booking'
      ? {
          data: { checkout: state.checkout },
          isSuccess: !state.failed && !state.loading,
          isPending: state.loading,
          isError: state.failed,
          refetch: vi.fn(),
        }
      : { data: { id: 'stay', bookingId: state.bookingId, nativePms: true, status: 'IN_HOUSE' }, isError: false },
}));
import { ReservationActionDialog } from './reservation-action-dialog';
type Element = { type: unknown; props: Record<string, unknown> };
const processSteps: CheckOutProcessPort = { openCase: vi.fn(), step: vi.fn(), abandon: vi.fn() };
const onOpenServices = vi.fn();
const render = () => {
  let element = ReservationActionDialog({
    action: { kind: 'checkout', reservationId: 'stay' },
    processSteps,
    onOpenServices,
    deps: {
      client: createHttpClient({ baseUrl: 'https://api.test' }),
      queryClient: new QueryClient(),
      sessionScope: 's',
      accommodationId: 'hotel',
    },
    can: () => true,
    onClose: vi.fn(),
    timeZone: 'Asia/Ho_Chi_Minh',
  }) as Element;
  while (typeof element.type === 'function') element = element.type(element.props) as Element;
  return element;
};
beforeEach(() => {
  vi.stubGlobal('React', React);
  state.bookingId = null;
  state.checkout = null;
  state.failed = false;
  state.loading = false;
});
afterEach(() => vi.unstubAllGlobals());
it('resumes active booking checkout from a stay rather than mounting a conflicting room mutation', () => {
  state.bookingId = 'booking';
  state.checkout = { id: 'attempt', finalizedAt: null };
  const ui = render();
  expect(ui.type).toBe('BookingCheckoutDialog');
  expect(ui.props.bookingId).toBe('booking');
  expect(ui.props.processSteps).toBe(processSteps);
  expect(ui.props.onOpenServices).toBe(onOpenServices);
});
it('keeps native walk-in and individual booked-room departures on their own workflow', () => {
  expect(render().type).toBe('CheckoutReservationDialog');
  expect(render().props.processSteps).toBe(processSteps);
  state.bookingId = 'booking';
  expect(render().type).toBe('CheckoutReservationDialog');
});
it.each(['failed', 'loading'] as const)('does not guess the checkout scope when authoritative read is %s', (key) => {
  state.bookingId = 'booking';
  state[key] = true;
  expect(render().type).toBe('DesktopOverlay');
});
it('does not resume a finalized booking attempt', () => {
  state.bookingId = 'booking';
  state.checkout = { finalizedAt: '2026-10-24T00:00:00Z' };
  expect(render().type).toBe('CheckoutReservationDialog');
});
