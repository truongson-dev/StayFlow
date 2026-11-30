import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { bookingBillingPath, folioBillingPath, folioKeys, folioSchema } from '@repo/entities/folio';
import { bookingKeys } from '@repo/entities/booking';
import { reservationKeys } from '@repo/entities/reservation';
import { einvoiceKeys } from '@repo/entities/einvoice';
import { reportKeys } from '@repo/entities/report';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { adjustFolioInputSchema, type AdjustFolioInput } from './model/input';

export { adjustmentFieldErrors, adjustmentFieldOrder } from './model/field-errors';
export type { AdjustmentField } from './model/field-errors';

export { adjustFolioInputSchema, type AdjustFolioInput } from './model/input';

export interface AdjustFolioDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  getScope?: () => string | null;
}

export function adjustFolioMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  getScope,
}: AdjustFolioDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async ({ idempotencyKey, ...input }: AdjustFolioInput & { idempotencyKey: string }) => {
      const key = z.string().trim().min(1).max(200).parse(idempotencyKey);
      const { bookingId, folioId, reservationId, amount, reason } = adjustFolioInputSchema.parse(input);
      const body = { amount, reason, ...(reservationId === undefined ? {} : { reservationId }) };
      if (getScope && getScope() !== sessionScope) throw new Error('Session changed');
      const path =
        bookingId !== undefined
          ? bookingBillingPath(accommodationId, bookingId, '/folio/adjustments')
          : folioBillingPath(accommodationId, folioId, '/adjustments');
      const result = unwrapApiResult(
        await client.request(path, folioSchema, {
          method: 'POST',
          json: body,
          headers: { 'Idempotency-Key': key },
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
        queryClient.invalidateQueries({ queryKey: einvoiceKeys.invoices(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: reportKeys.all(sessionScope, accommodationId) }),
      ]);
    },
  });
}
