import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  cashDenominations,
  cashShiftKeys,
  cashShiftPath,
  cashShiftSchema,
  closeMethodSchema,
} from '@repo/entities/cash-shift';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

// Source: finance/adapter/inbound/web/request (CloseCashShiftRequest) and CashShift.close. MANUAL sends the banknote
// count; QUICK_SYSTEM takes the expected cash and counts nothing. The rules that need the open shift (HANDOVER closes
// by count with a note, a variance needs a note) are `closeShiftProblem`.
const denomination = z.enum(cashDenominations.map(String) as [string, ...string[]]);
export const closeCashShiftInputSchema = z
  .object({
    shiftId: z.string().min(1),
    closeMethod: closeMethodSchema,
    countedDenominations: z.partialRecord(denomination, z.number().int().min(0)).optional(),
    handoverNote: z.string().trim().min(1).max(500).optional(),
  })
  .superRefine((input, context) => {
    if (input.closeMethod === 'MANUAL' && !input.countedDenominations)
      context.addIssue({ code: 'custom', path: ['countedDenominations'], message: 'Counted notes are required' });
    if (input.closeMethod === 'QUICK_SYSTEM' && input.countedDenominations)
      context.addIssue({
        code: 'custom',
        path: ['countedDenominations'],
        message: 'A quick close does not count notes',
      });
  });
export type CloseCashShiftInput = z.infer<typeof closeCashShiftInputSchema>;

export interface CloseCashShiftDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

export function closeCashShiftMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: CloseCashShiftDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: CloseCashShiftInput) => {
      const { shiftId, ...body } = closeCashShiftInputSchema.parse(input);
      return unwrapApiResult(
        await client.request(cashShiftPath(accommodationId, `/${encodeURIComponent(shiftId)}/close`), cashShiftSchema, {
          method: 'POST',
          json: body,
        }),
      );
    },
    onSuccess: async (shift) => {
      queryClient.setQueryData(cashShiftKeys.detail(sessionScope, accommodationId, shift.id), shift);
      await queryClient.invalidateQueries({ queryKey: cashShiftKeys.current(sessionScope, accommodationId) });
    },
  });
}

export {
  closeShiftProblem,
  closeTally,
  countStarted,
  parseDenominations,
  type CloseTally,
  type DenominationDrafts,
} from './model/close-shift';
