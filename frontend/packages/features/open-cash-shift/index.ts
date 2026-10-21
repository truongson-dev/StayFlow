import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { cashShiftKeys, cashShiftPath, cashShiftSchema } from '@repo/entities/cash-shift';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { openCashShiftInputSchema, type OpenCashShiftInput } from './model/input';

export { openCashShiftInputSchema, type OpenCashShiftInput } from './model/input';

export interface OpenCashShiftDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

export function openCashShiftMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: OpenCashShiftDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: OpenCashShiftInput) =>
      unwrapApiResult(
        await client.request(cashShiftPath(accommodationId), cashShiftSchema, {
          method: 'POST',
          json: openCashShiftInputSchema.parse(input),
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: cashShiftKeys.all(sessionScope, accommodationId) });
    },
  });
}
export { openCashShiftFieldErrors, openCashShiftFieldOrder, type OpenCashShiftField } from './model/field-errors';
