import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  bookingBillingPath,
  financialTargetSchema,
  folioBillingPath,
  folioKeys,
  paymentMethodSchema,
  paymentRecordSchema,
} from '@repo/entities/folio';
import { bookingKeys } from '@repo/entities/booking';
import { reservationKeys } from '@repo/entities/reservation';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { debtKeys } from '@repo/entities/debt';
import { reportKeys } from '@repo/entities/report';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export { refundFieldErrors, refundFieldOrder } from './model/field-errors';
export type { RefundField } from './model/field-errors';

// Source: billing/adapter/inbound/web/request/BillingRequests.kt (RefundPaymentRequest). A refund returns at most the
// overpaid part and never more than was paid (BILLING_REFUND_EXCEEDS_OVERPAYMENT); the reason is required.
export const refundPaymentInputSchema = financialTargetSchema.and(
  z
    .object({
      idempotencyKey: z.string().min(1).max(200),
      amount: z.number().int().min(1),
      method: paymentMethodSchema,
      sourcePaymentId: z.string().min(1).optional(),
      reason: z.string().trim().min(1).max(500),
    })
    .refine((input) => !input.sourcePaymentId || input.method === 'CASH' || input.method === 'BANK_TRANSFER', {
      path: ['method'],
      message: 'Settled receivable refunds require CASH or BANK_TRANSFER',
    }),
);
export type RefundPaymentInput = z.infer<typeof refundPaymentInputSchema>;

export interface RefundPaymentDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  getScope?: () => string | null;
}

export function refundPaymentMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  getScope,
}: RefundPaymentDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: RefundPaymentInput) => {
      const { bookingId, folioId, reservationId, idempotencyKey, ...body } = refundPaymentInputSchema.parse(input);
      if (getScope && getScope() !== sessionScope) throw new Error('Session changed');
      const path =
        bookingId !== undefined
          ? bookingBillingPath(accommodationId, bookingId, '/refunds')
          : folioBillingPath(accommodationId, folioId, '/refunds');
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
