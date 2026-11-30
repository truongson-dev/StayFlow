import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { myWorkShiftSchema, staffKeys } from '@repo/entities/staff';
import { taskKeys } from '@repo/entities/task';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export const startWorkShiftInputSchema = z.union([
  z.strictObject({
    durationHours: z.union([z.literal(4), z.literal(8), z.literal(12)]),
    resume: z.literal(false).optional(),
  }),
  z.strictObject({
    durationMinutes: z.number().int().min(60).max(720).multipleOf(30),
    resume: z.literal(false).optional(),
  }),
  z.strictObject({ resume: z.literal(true) }),
]);
export type StartWorkShiftInput = z.input<typeof startWorkShiftInputSchema>;
export interface StartWorkShiftDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  getSessionScope: () => string | null;
  now: () => number;
}

/** Start/resume duty with the existing login; no OTP or credential replacement. */
export function startWorkShiftMutationOptions(d: StartWorkShiftDependencies) {
  const check = () => {
    if (d.getSessionScope() !== d.sessionScope) throw new Error('Session changed');
  };
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: StartWorkShiftInput) => {
      const json = startWorkShiftInputSchema.parse(input);
      check();
      const readStartedAt = d.now();
      const result = unwrapApiResult(
        await d.client.request(
          `/api/staff/accommodations/${encodeURIComponent(d.accommodationId)}/work-shifts/current/start`,
          myWorkShiftSchema,
          { method: 'POST', json },
        ),
      );
      check();
      d.queryClient.setQueryData(staffKeys.myShift(d.sessionScope, d.accommodationId), { ...result, readStartedAt });
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: staffKeys.lists(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: taskKeys.lists(d.sessionScope, d.accommodationId) }),
      ]);
      return result;
    },
  });
}
