import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  cashBookKeys,
  cashBookPath,
  cashDirectionSchema,
  cashEntrySchema,
  cashGroupSchema,
  manualCashGroupsByDirection,
  paymentMethodSchema,
} from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';

// Source: backend finance CreateCashEntryRequest and FinanceTextLimits.
export const cashEntryInputSchema = z
  .strictObject({
    direction: cashDirectionSchema,
    group: cashGroupSchema,
    amount: z.number().int().min(1),
    method: paymentMethodSchema,
    note: z.string().trim().max(500).optional(),
  })
  .refine((input) => manualCashGroupsByDirection[input.direction].includes(input.group), {
    path: ['group'],
    message: 'The group is not a manual group of the direction',
  });
export type CashEntryInput = z.input<typeof cashEntryInputSchema>;

export interface RecordCashEntryDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
}

/**
 * Manual income or expense line. The caller keeps one `idempotencyKey` per form so a retried submit returns the
 * stored line instead of booking it twice.
 */
export function recordCashEntryMutationOptions(d: RecordCashEntryDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async ({ idempotencyKey, ...input }: CashEntryInput & { idempotencyKey: string }) => {
      const body = cashEntryInputSchema.parse(input);
      const key = z.string().trim().min(1).max(200).parse(idempotencyKey);
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const entry = unwrapApiResult(
        await d.client.request(cashBookPath(d.accommodationId), cashEntrySchema, {
          method: 'POST',
          json: { ...body, note: body.note || undefined },
          headers: { 'Idempotency-Key': key },
        }),
      );
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: cashBookKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: cashShiftKeys.all(d.sessionScope, d.accommodationId) }),
      ]);
      return entry;
    },
  });
}
