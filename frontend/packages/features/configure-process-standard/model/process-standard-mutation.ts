import { z } from 'zod';
import type { QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { processMapKeys, processMapPath } from '@repo/entities/process-map';

export const processStandardInputSchema = z
  .object({
    processVersion: z.number().int().positive(),
    elementId: z.string().min(1),
    metricType: z.enum(['WAITING', 'PROCESSING']),
    mode: z.enum(['AUTO', 'MANUAL']),
    manualSeconds: z
      .number()
      .int()
      .min(1)
      .max(24 * 60 * 60)
      .optional(),
  })
  .refine((input) => (input.mode === 'MANUAL') === (input.manualSeconds !== undefined));
export type ProcessStandardInput = z.infer<typeof processStandardInputSchema>;

/** One step's standard: follow the recent average (AUTO) or hold the hotel's own value (MANUAL). */
export function processStandardMutationOptions(
  client: HttpClient,
  queryClient: QueryClient,
  scope: string,
  hotelId: string,
  processId: string,
) {
  return {
    mutationFn: async (input: ProcessStandardInput) =>
      unwrapApiResult(
        await client.requestVoid(`${processMapPath(hotelId, processId)}/standards`, {
          method: 'PUT',
          json: processStandardInputSchema.parse(input),
        }),
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: [...processMapKeys.scope(scope, hotelId), 'report', processId] }),
  };
}
