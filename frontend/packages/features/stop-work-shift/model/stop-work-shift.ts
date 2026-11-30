import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { stoppedWorkShiftSchema, staffKeys } from '@repo/entities/staff';
import { taskKeys } from '@repo/entities/task';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export interface StopWorkShiftDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  getSessionScope: () => string | null;
  /** Current clients retain login; app disposes only duty-specific resources. */
  onShiftEnded?: () => void | Promise<void>;
}
export function stopWorkShiftMutationOptions(deps: StopWorkShiftDependencies) {
  const check = () => {
    if (deps.getSessionScope() !== deps.sessionScope) throw new Error('Session changed');
  };
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      check();
      const result = unwrapApiResult(
        await deps.client.request(
          `/api/staff/accommodations/${encodeURIComponent(deps.accommodationId)}/work-shifts/current/stop`,
          stoppedWorkShiftSchema,
          { method: 'POST' },
        ),
      );
      check();
      if (deps.onShiftEnded) await deps.onShiftEnded();
      await Promise.all([
        deps.queryClient.invalidateQueries({ queryKey: staffKeys.myShift(deps.sessionScope, deps.accommodationId) }),
        deps.queryClient.invalidateQueries({ queryKey: staffKeys.lists(deps.sessionScope, deps.accommodationId) }),
        deps.queryClient.invalidateQueries({ queryKey: taskKeys.lists(deps.sessionScope, deps.accommodationId) }),
      ]);
      return result;
    },
  });
}
