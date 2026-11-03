import type { ReactNode } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { ReceivedReservation } from '@repo/entities/reservation';
import type { HttpClient } from '@repo/shared/api';
import type { CheckOutProcessPort } from '@repo/features/check-out-process';

export type ReservationAction =
  { kind: 'receive'; roomId?: string } | { kind: 'extend' | 'move' | 'checkout'; reservationId: string };

export interface ReservationActionDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

export interface ReservationActionDialogProps {
  action: ReservationAction;
  /** Only authenticated Staff can explicitly claim a checkout conversation. */
  checkoutStaffId?: string;
  /** Where the checkout dialogs report the moments they show to the BPMN process log. */
  processSteps: CheckOutProcessPort;
  deps: ReservationActionDependencies;
  timeZone: string;
  can: (permission: string) => boolean;
  onClose: () => void;
  /** The credential remains in the receipt component's memory; callers must not persist this receipt. */
  onReceived?: (receipt: ReceivedReservation) => void;
  onChanged?: (reservationId: string) => void;
  renderSettlement?: (options: {
    stay: { id: string; bookingId: string | null };
    /** The account the server settles next for this departure. */
    folioId?: string | null;
    wholeBooking?: boolean;
    onPending: (pending: boolean) => void;
    required: boolean;
    busy: boolean;
    billHeading: string;
    billDetails: readonly { label: string; value: string }[];
    onSettled: () => void;
    onPrinted?: () => void | Promise<void>;
  }) => ReactNode;
  onOpenServices?: (reservationId: string) => void;
}
