import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiRequestError, unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  businessDayKeys,
  businessDayPath,
  businessDaySchema,
  closedBusinessDayQueryOptions,
} from '@repo/entities/business-day';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';

export const closeBusinessDayInputSchema = z.object({
  date: z.iso.date(),
  note: z.string().trim().max(500).optional(),
});
export type CloseBusinessDayInput = z.infer<typeof closeBusinessDayInputSchema>;
export interface CloseBusinessDayDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** The date shown in confirmation is immutable input; a retry never reads a newly advanced date. */
export function closeBusinessDayMutationOptions(d: CloseBusinessDayDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: CloseBusinessDayInput) => {
      const { date, note } = closeBusinessDayInputSchema.parse(input);
      const responseSchema = businessDaySchema.extend({
        accommodationId: z.literal(d.accommodationId),
        businessDate: z.literal(date),
        closedAt: z.iso.datetime({ offset: true }),
        closedByActorType: z.enum(['OWNER', 'STAFF']),
        closedByActorId: z.string().min(1),
      });
      try {
        return unwrapApiResult(
          await d.client.request(
            businessDayPath(d.accommodationId, `/${encodeURIComponent(date)}/close`),
            responseSchema,
            { method: 'POST', query: { note: note || undefined } },
          ),
        );
      } catch (error) {
        if (error instanceof ApiRequestError && error.error.kind === 'network') {
          try {
            // A receipt is a scoped read even if native mode changed after the accepted POST.
            return await d.queryClient.fetchQuery({
              ...closedBusinessDayQueryOptions(d.client, d.sessionScope, d.accommodationId, date),
              staleTime: 0,
            });
          } catch {
            // Missing/unreachable receipt does not prove failure; retain the original date for explicit retry.
          }
        }
        throw error;
      }
    },
    // Even a conflict or lost response needs a fresh server checklist, not an optimistic next date.
    onSettled: async () => {
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: businessDayKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: cashBookKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: cashShiftKeys.all(d.sessionScope, d.accommodationId) }),
      ]);
    },
  });
}
