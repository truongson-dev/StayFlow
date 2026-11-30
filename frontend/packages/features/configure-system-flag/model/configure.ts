import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { createScopedOperation } from '@repo/shared/lib';
import { z } from 'zod';
import { configurationEntrySchema, configurationKeys } from '@repo/entities/configuration';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export const systemFlagInputSchema = z.strictObject({ enabled: z.boolean() });
export type SystemFlagInput = z.infer<typeof systemFlagInputSchema>;
export interface SystemFlagDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  accommodationId: string;
  sessionScope: string;
  /** Read the current scope at execution time, not a captured session snapshot. */
  getSessionScope: () => string | null;
}

/** One pending command per feature instance; reset cancels stale responses. */
export function createConfigureSystemFlagFeature(deps: SystemFlagDependencies) {
  const { client, queryClient, accommodationId, sessionScope, getSessionScope } = deps;
  const base = `/api/configuration/accommodations/${encodeURIComponent(accommodationId)}/system-flags`;
  type Command =
    | { operation: 'create' | 'update'; payload: SystemFlagInput }
    | { operation: 'delete'; payload: Record<string, never> };
  const workflow = createScopedOperation({
    getScope: () => (getSessionScope() === sessionScope ? sessionScope : null),
    execute: async ({ operation, payload }: Command, signal) =>
      unwrapApiResult(
        await client.request(
          operation === 'create' ? base : `${base}/task.sla.reminder_enabled`,
          configurationEntrySchema.refine((entry) => entry.key === 'task.sla.reminder_enabled'),
          {
            method: operation === 'create' ? 'POST' : operation === 'update' ? 'PUT' : 'DELETE',
            json: { ...payload, ...(operation === 'create' ? { key: 'task.sla.reminder_enabled' } : {}) },
            signal,
          },
        ),
      ),
  });
  const execute = async (command: Command) => {
    const entry = await workflow.execute(command);
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: configurationKeys.list(sessionScope, accommodationId, 'system-flags'),
        exact: true,
      }),
      queryClient.invalidateQueries({
        queryKey: configurationKeys.detail(sessionScope, accommodationId, 'system-flags', 'task.sla.reminder_enabled'),
        exact: true,
      }),
    ]);
    return entry;
  };
  return {
    reset: workflow.reset,
    createMutationOptions: mutationOptions({
      retry: false,
      mutationFn: (input: SystemFlagInput) =>
        execute({ operation: 'create', payload: systemFlagInputSchema.parse(input) }),
    }),
    updateMutationOptions: mutationOptions({
      retry: false,
      mutationFn: (input: SystemFlagInput) =>
        execute({ operation: 'update', payload: systemFlagInputSchema.parse(input) }),
    }),
    deleteMutationOptions: mutationOptions({
      retry: false,
      mutationFn: () => execute({ operation: 'delete', payload: {} }),
    }),
  };
}
