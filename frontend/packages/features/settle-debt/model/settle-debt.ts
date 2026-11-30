import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { debtKeys, debtPath, settleDebtResultSchema, settlementMethodSchema } from '@repo/entities/debt';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { inventoryKeys } from '@repo/entities/inventory';

// Source: backend finance SettleDebtRequest and FinanceTextLimits.
export const settleDebtInputSchema = z.strictObject({
  amount: z.number().int().min(1),
  method: settlementMethodSchema,
  reference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
});
export type SettleDebtInput = z.input<typeof settleDebtInputSchema>;

export interface SettleDebtDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
}

/**
 * Records a (partial) settlement and its cash line. The amount may not exceed the remaining balance
 * (`FINANCE_SETTLE_EXCEEDS_BALANCE`); one `idempotencyKey` per form makes a retry safe.
 */
export function settleDebtMutationOptions(d: SettleDebtDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async ({ id, idempotencyKey, ...input }: SettleDebtInput & { id: string; idempotencyKey: string }) => {
      const body = settleDebtInputSchema.parse(input);
      const key = z.string().trim().min(1).max(200).parse(idempotencyKey);
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const result = unwrapApiResult(
        await d.client.request(`${debtPath(d.accommodationId, id)}/settlements`, settleDebtResultSchema, {
          method: 'POST',
          json: { ...body, reference: body.reference || undefined, note: body.note || undefined },
          headers: { 'Idempotency-Key': key },
        }),
      );
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: debtKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: cashBookKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: cashShiftKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({
          queryKey: inventoryKeys.resource(d.sessionScope, d.accommodationId, 'suppliers'),
        }),
      ]);
      return result;
    },
  });
}
