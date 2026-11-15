import { useMutation } from '@tanstack/react-query';
import { staffKeys, type CurrentWorkShiftView } from '@repo/entities/staff';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { WorkspaceOperations } from './use-workspace-features';

/** Ends the staff member's shift from the end-shift screen and publishes the closed shift before any screen returns. */
export function useEndShift({
  runtime,
  scope,
  accommodationId,
  operations,
  setEndingShift,
  onEnded,
}: {
  runtime: PlatformRuntime;
  scope: string;
  accommodationId: string;
  operations: WorkspaceOperations | null;
  setEndingShift: (ending: boolean) => void;
  onEnded: () => void;
}) {
  return useMutation({
    mutationFn: async () => {
      if (!operations) throw new Error('Session operations are not ready');
      setEndingShift(true);
      // Cancel reads before the runtime starts rejecting requests during its duty transition.
      await runtime.queryClient.cancelQueries({ predicate: (query) => query.queryKey[1] === scope });
      return operations.stopWorkShift();
    },
    retry: false,
    gcTime: 0,
    onSuccess: () => {
      // Publish the confirmed closed shift before exposing any operational screen again.
      runtime.queryClient.setQueryData<NonNullable<CurrentWorkShiftView['data']>>(
        staffKeys.myShift(scope, accommodationId),
        (previous) => (previous ? { ...previous, shift: null } : previous),
      );
      onEnded();
    },
    onSettled: () => setEndingShift(false),
  });
}
