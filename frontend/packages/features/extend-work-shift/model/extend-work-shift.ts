import { mutationOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { stoppedWorkShiftSchema } from '@repo/entities/staff';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

/** WorkShift.EXTENSION_MINUTES: overtime is asked for in these steps only. */
export const SHIFT_EXTENSION_MINUTES = [30, 60, 120] as const;
export const extendWorkShiftInputSchema = z.object({
  minutes: z.literal(SHIFT_EXTENSION_MINUTES),
  /** The end the staff member saw; a changed end is rejected with STAFF_SHIFT_STALE so one answer moves it once. */
  expectedEndAt: z.iso.datetime({ offset: true }),
});
export type ExtendWorkShiftInput = z.input<typeof extendWorkShiftInputSchema>;

export interface ExtendWorkShiftDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  getSessionScope: () => string | null;
  /** The session carries the shift end; the app refreshes it so the new end applies at once. */
  onShiftExtended: () => Promise<unknown>;
}

export function extendWorkShiftMutationOptions(deps: ExtendWorkShiftDependencies) {
  const check = () => {
    if (deps.getSessionScope() !== deps.sessionScope) throw new Error('Session changed');
  };
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: ExtendWorkShiftInput) => {
      check();
      const result = unwrapApiResult(
        await deps.client.request(
          `/api/staff/accommodations/${encodeURIComponent(deps.accommodationId)}/work-shifts/current/extend`,
          stoppedWorkShiftSchema,
          // Query, never a body: Android's expo/fetch sends a body-less POST as one byte the backend does not read.
          { method: 'POST', query: extendWorkShiftInputSchema.parse(input) },
        ),
      );
      check();
      await deps.onShiftExtended();
      return result;
    },
  });
}
