import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { cashBookKeys, cashBookPath, voidCashEntryResultSchema } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';

// Source: backend finance VoidCashEntryRequest; the reason is required (FinanceTextLimits.REASON).
export const voidReasonSchema = z.string().trim().min(1).max(500);

export interface VoidCashEntryDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
}

/** Voids a manual line; the backend books the opposite line so the day's totals stay traceable. */
export function voidCashEntryMutationOptions(d: VoidCashEntryDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const json = { reason: voidReasonSchema.parse(reason) };
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const result = unwrapApiResult(
        await d.client.request(
          `${cashBookPath(d.accommodationId)}/${encodeURIComponent(id)}/void`,
          voidCashEntryResultSchema,
          { method: 'POST', json },
        ),
      );
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: cashBookKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: cashShiftKeys.all(d.sessionScope, d.accommodationId) }),
      ]);
      return result;
    },
  });
}
