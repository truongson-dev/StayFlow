import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { BookingDetail } from '@repo/entities/booking';
import type { GroupPaymentMode } from '@repo/entities/checkin-group';
import { bookingFoliosQueryOptions } from '@repo/entities/folio';
import type { HttpClient } from '@repo/shared/api';
import type { FieldErrors } from '@repo/shared/lib';

export const groupPaymentFieldOrder = ['paymentMode'] as const;
export type GroupPaymentFormField = (typeof groupPaymentFieldOrder)[number];

/**
 * A booking pays as a group from two rooms that stay sold: the backend splits on them, and before the first check-in
 * no sold room has left yet. `folio` is what the backend shows this caller of the booking's money: an external PMS hotel
 * holds none, and a caller without `billing.folio.read` reads neither the folios nor `folioLockedAt`.
 */
const paysAsGroup = (booking: BookingDetail) =>
  booking.folio !== null &&
  booking.rooms.filter((room) => room.status !== 'CANCELLED' && room.status !== 'NO_SHOW').length > 1;

export interface GroupPaymentState {
  /** False for a single room or no money to show: nothing to render, ask or send. */
  shown: boolean;
  /** The first room checked in: the way of paying only reads back from the folios. */
  locked: boolean;
  /** The desk's choice, else the declared one, else nothing: the screen never invents a default. */
  value: GroupPaymentMode | null;
  choose: (mode: GroupPaymentMode) => void;
  /** Drops the desk's choice, when the form starts over for another room. */
  reset: () => void;
  /** Reading the locked way of paying, and why that failed. */
  loading: boolean;
  loadError: unknown;
  retry: () => void;
  errors: FieldErrors<GroupPaymentFormField>;
  /** Merged into the room check-in request. */
  request: { paymentMode?: GroupPaymentMode };
}

const missing: FieldErrors<GroupPaymentFormField> = { paymentMode: { key: 'Vui lòng chọn một mục.' } };

/** The whole group-payment state of a check-in screen; `declared` comes from the reception group lookup. */
export function useGroupPaymentMode(
  d: { client: HttpClient; sessionScope: string; accommodationId: string },
  booking: BookingDetail | undefined,
  declared?: GroupPaymentMode | null,
): GroupPaymentState {
  const [chosen, setChosen] = useState<GroupPaymentMode | null>(null);
  const shown = !!booking && paysAsGroup(booking);
  const locked = shown && !!booking.folioLockedAt;
  const applied = useQuery({
    ...bookingFoliosQueryOptions(d.client, d.sessionScope, d.accommodationId, booking?.id ?? ''),
    enabled: locked,
    staleTime: 0,
  });
  const open = shown && !locked;
  const value = locked ? (applied.data?.mode ?? null) : (chosen ?? declared ?? null);
  return {
    shown,
    locked,
    value,
    choose: setChosen,
    reset: () => setChosen(null),
    loading: applied.isLoading,
    loadError: applied.error,
    retry: () => void applied.refetch(),
    errors: open && !value ? missing : {},
    request: open && value ? { paymentMode: value } : {},
  };
}
