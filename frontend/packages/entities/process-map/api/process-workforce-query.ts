import { z } from 'zod';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { processMapPath } from './process-map-api';
import { processMapKeys } from './process-map-query';

export const processWorkforceSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      onDuty: z.boolean(),
      roleCodes: z.array(z.string()).default([]),
      shiftStartedAt: z.string().nullable(),
      shiftEndsAt: z.string().nullable(),
      completedSince: z.string(),
      completedCount: z.number().int().nonnegative(),
      completed: z.array(
        z.object({ taskId: z.string(), caseId: z.string(), elementId: z.string(), completedAt: z.string() }),
      ),
    }),
  ),
  page: z.number().int().nonnegative(),
  size: z.number().int().positive(),
  hasNext: z.boolean(),
  observedAt: z.string(),
});
export type ProcessWorkforce = z.infer<typeof processWorkforceSchema>;

export function processWorkforceQueryOptions(
  client: HttpClient,
  scope: string,
  hotelId: string,
  processId: string,
  page = 0,
  onDuty?: boolean,
  size = 20,
) {
  return queryOptions({
    queryKey: [...processMapKeys.scope(scope, hotelId), 'workforce', processId, page, size, onDuty],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(`${processMapPath(hotelId, processId)}/workforce`, processWorkforceSchema, {
          signal,
          cache: 'no-store',
          query: { page, size, onDuty },
        }),
      ),
    refetchInterval: 30000,
  });
}
