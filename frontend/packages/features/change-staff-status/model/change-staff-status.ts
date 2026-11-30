import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { staffKeys, staffSchema } from '@repo/entities/staff';
import { taskKeys } from '@repo/entities/task';
import { accessKeys } from '@repo/entities/access';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export interface ChangeStaffStatusDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  actorStaffId: string | null;
  getSessionScope: () => string | null;
  onSessionRevoked: () => void | Promise<void>;
}
const inputSchema = z.strictObject({ staffId: z.string().min(1), active: z.boolean() });
export function changeStaffStatusMutationOptions(deps: ChangeStaffStatusDependencies) {
  const check = () => {
    if (deps.getSessionScope() !== deps.sessionScope) throw new Error('Session changed');
  };
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (raw: z.infer<typeof inputSchema>) => {
      check();
      const { staffId, active } = inputSchema.parse(raw);
      const result = unwrapApiResult(
        await deps.client.request(
          `/api/staff/accommodations/${encodeURIComponent(deps.accommodationId)}/staff/${encodeURIComponent(staffId)}/status`,
          staffSchema,
          { method: 'PUT', json: { active } },
        ),
      );
      check();
      if (!active && staffId === deps.actorStaffId) {
        await deps.onSessionRevoked();
        return result;
      }
      await Promise.all([
        deps.queryClient.invalidateQueries({ queryKey: staffKeys.lists(deps.sessionScope, deps.accommodationId) }),
        deps.queryClient.invalidateQueries({
          queryKey: accessKeys.staff(deps.sessionScope, deps.accommodationId, staffId),
        }),
        // Eligibility is nested per task; only refresh eligible-staff reads, not every task.
        deps.queryClient.invalidateQueries({
          queryKey: taskKeys.scope(deps.sessionScope, deps.accommodationId),
          predicate: (query) => query.queryKey.at(-1) === 'eligible-staff',
        }),
      ]);
      return result;
    },
  });
}
