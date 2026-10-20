import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { bookingBillingPath, folioBillingPath, folioKeys, paymentRecordSchema } from '@repo/entities/folio';
import { bookingKeys } from '@repo/entities/booking';
import { reservationKeys } from '@repo/entities/reservation';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { debtKeys } from '@repo/entities/debt';
import { reportKeys } from '@repo/entities/report';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { recordPaymentInputSchema, type RecordPaymentInput } from './model/input';

export { paymentFieldErrors, paymentFieldOrder } from './model/field-errors';
export type { PaymentField } from './model/field-errors';

export { recordPaymentBodySchema, recordPaymentInputSchema, type RecordPaymentInput } from './model/input';

export interface RecordPaymentDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  getScope?: () => string | null;
}

export function recordPaymentMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  getScope,
}: RecordPaymentDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: RecordPaymentInput) => {
      const { bookingId, folioId, reservationId, idempotencyKey, ...body } = recordPaymentInputSchema.parse(input);
      if (getScope && getScope() !== sessionScope) throw new Error('Session changed');
      const path =
        bookingId !== undefined
          ? bookingBillingPath(accommodationId, bookingId, '/payments')
          : folioBillingPath(accommodationId, folioId, '/payments');
      const result = unwrapApiResult(
        await client.request(path, paymentRecordSchema, {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          query: reservationId === undefined ? undefined : { reservationId },
          json: body,
        }),
      );
      if (getScope && getScope() !== sessionScope) throw new Error('Session changed');
      return result;
    },
    onSuccess: async () => {
      if (getScope && getScope() !== sessionScope) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: folioKeys.all(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: bookingKeys.all(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: reservationKeys.scope(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: cashBookKeys.scope(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: cashShiftKeys.all(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: debtKeys.scope(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: reportKeys.all(sessionScope, accommodationId) }),
      ]);
    },
  });
}
