import { z } from 'zod';
import type { QueryClient } from '@tanstack/react-query';
import { ApiRequestError, unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createScopedOperation } from '@repo/shared/lib';
import { accessKeys, staffAccessSchema, staffAccessQueryOptions } from '@repo/entities/access';
import { sessionKeys } from '@repo/entities/session';

// AuthorizationRequests.kt and StaffAccessMutation.validate: Set<String>, <=100, nonblank; Long >=0.
export const inputSchema = z.object({
  delegatablePermissionCodes: z
    .array(z.string().refine((code) => code.trim().length > 0))
    .transform((codes) => [...new Set(codes)])
    .pipe(z.array(z.string()).max(100)),
  expectedRevision: z.number().int().safe().nonnegative(),
});
export type SetStaffDelegationsInput = z.input<typeof inputSchema>;
export interface SetStaffDelegationsDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  /** Current app selection and authenticated actor; null while signed out. No credentials. */
  getContext: () => { sessionScope: string; accommodationId: string; actorId: string; actorType: string } | null;
  staffId: string;
  /** App can reevaluate other permission-dependent resource queries after changing own access. */
  onOwnAccessChanged?: () => void | Promise<void>;
}

/** Direct authorized mutation; expectedRevision prevents stale permission changes. */
export function createSetStaffDelegations(deps: SetStaffDelegationsDependencies) {
  const context = deps.getContext();
  if (!context || !['OWNER', 'STAFF'].includes(context.actorType))
    throw new Error('Authenticated owner or staff context required');
  if (!context.accommodationId.trim() || !deps.staffId.trim()) throw new Error('Accommodation and staff required');
  const scope = JSON.stringify(context);
  const current = () => JSON.stringify(deps.getContext()) === scope;
  const base = `/api/authorization/accommodations/${encodeURIComponent(context.accommodationId)}/staff/${encodeURIComponent(deps.staffId)}/delegations`;
  const refreshAccess = async () => {
    if (!current()) return;
    await Promise.all([
      deps.queryClient.invalidateQueries({
        queryKey: accessKeys.staff(context.sessionScope, context.accommodationId, deps.staffId),
      }),
      deps.queryClient.invalidateQueries({
        queryKey: accessKeys.history(context.sessionScope, context.accommodationId),
      }),
      ...(context.actorType === 'STAFF' && context.actorId === deps.staffId
        ? [
            deps.queryClient.invalidateQueries({
              queryKey: accessKeys.mine(context.sessionScope, context.accommodationId),
            }),
            deps.queryClient.invalidateQueries({ queryKey: sessionKeys.identity(context.sessionScope) }),
          ]
        : []),
    ]);
    if (current() && context.actorType === 'STAFF' && context.actorId === deps.staffId)
      await deps.onOwnAccessChanged?.();
  };
  const flow = createScopedOperation({
    getScope: () => (current() ? scope : null),
    execute: async (input: z.output<typeof inputSchema>, signal: AbortSignal) =>
      unwrapApiResult(await deps.client.request(base, staffAccessSchema, { method: 'PUT', json: input, signal })),
  });
  return {
    reset: flow.reset,
    submit: async (input: z.input<typeof inputSchema>) => {
      try {
        const result = await flow.execute(inputSchema.parse(input));
        await refreshAccess();
        return result;
      } catch (error: unknown) {
        if (
          error instanceof ApiRequestError &&
          error.error.kind === 'http' &&
          error.error.status === 409 &&
          current()
        ) {
          await refreshAccess();
          if (current())
            await deps.queryClient
              .fetchQuery(
                staffAccessQueryOptions(deps.client, context.sessionScope, context.accommodationId, deps.staffId),
              )
              .catch(() => undefined);
        }
        throw error;
      }
    },
  };
}
