import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from '@di/ui';
import { bookingDepositQueryOptions } from '@repo/entities/configuration';
import type { PaymentMethod } from '@repo/entities/folio';
import {
  paymentFieldErrors,
  paymentFieldOrder,
  recordPaymentMutationOptions,
  type RecordPaymentDependencies,
} from '@repo/features/record-payment';
import { parseMoney, translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { newIdempotencyKey } from '@/shared/lib';

export const DEPOSIT_METHODS = ['CASH', 'BANK_TRANSFER'] as const satisfies readonly PaymentMethod[];
export type DepositMethod = (typeof DEPOSIT_METHODS)[number];

interface DepositRequest {
  bookingId: string;
  amount: number;
  method: DepositMethod;
  idempotencyKey: string;
}

/**
 * The deposit of a new booking: what the desk types, and taking it right after the booking is created. The request is
 * fixed once, key included, so a retry can never charge twice. It is one payment on the booking, without a room label:
 * reservations exist only from check-in, and the money is spread over the rooms by price when the folio is cut, so it
 * covers the whole group, or that room when there is one.
 *
 * A desk that may not take money, or may not read the hotel's policies, gets the form without a deposit: whether the
 * hotel asks for one is not known to it, and the money can still be taken at check-in.
 */
export function useBookingDeposit({
  dependencies: d,
  can,
  onDone,
}: {
  dependencies: RecordPaymentDependencies;
  can: (permission: string) => boolean;
  /** The booking is finished with: its deposit is taken, was not asked for, or is left for later. */
  onDone: (bookingId: string) => void;
}) {
  const { message } = useConsoleText();
  const policy = useQuery({
    ...bookingDepositQueryOptions(d.client, d.sessionScope, d.accommodationId),
    enabled: can('billing.payment.create') && can('configuration.business_policy.read'),
  });
  const percent = policy.data?.enabled ? policy.data.percent : null;
  const shown = percent !== null;
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<DepositMethod>('CASH');
  const money = parseMoney(amount);
  const form = useForm({
    errors: shown && amount ? translateFieldErrors(paymentFieldErrors({ amount: money }), message) : {},
    order: paymentFieldOrder,
  });
  const pay = useMutation(recordPaymentMutationOptions(d));
  const [charge, setCharge] = useState<{ code: string; request: DepositRequest } | null>(null);
  const [failed, setFailed] = useState(false);
  const record = (request: DepositRequest) =>
    pay.mutate(request, {
      onSuccess: () => onDone(request.bookingId),
      onError: () => setFailed(true),
    });
  return {
    percent,
    loadFailed: policy.isError && !policy.data,
    reload: () => void policy.refetch(),
    amount,
    setAmount,
    method,
    setMethod,
    /** The amount the bar counts as taken today; blank and refused text count as none. */
    money: money ?? 0,
    form,
    dirty: amount !== '',
    /** From the moment the booking exists until its deposit is settled: the form must not send it again. */
    charging: charge !== null,
    /** Takes the deposit of the booking just created, when one is asked for. */
    collect: (booking: { id: string; code: string }) => {
      if (!shown || !money) {
        onDone(booking.id);
        return;
      }
      const request = { bookingId: booking.id, amount: money, method, idempotencyKey: newIdempotencyKey() };
      setCharge({ code: booking.code, request });
      record(request);
    },
    failure: failed && charge ? { code: charge.code, amount: charge.request.amount } : null,
    retrying: pay.isPending,
    error: pay.error,
    retry: () => {
      if (charge) record(charge.request);
    },
    later: () => {
      if (charge) onDone(charge.request.bookingId);
    },
  };
}
export type BookingDepositDraft = ReturnType<typeof useBookingDeposit>;
