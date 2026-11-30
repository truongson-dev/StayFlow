import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { createScopedOperation } from '@repo/shared/lib';
import { z } from 'zod';
import {
  businessPolicyValueSchemas,
  configurationEntrySchema,
  configurationKeys,
  type BusinessPolicyKey,
  type BusinessPolicyValue,
} from '@repo/entities/configuration';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

/** Input for one policy key; the value is checked with the same limits the backend enforces. */
export const businessPolicyInputSchemaFor = <K extends BusinessPolicyKey>(key: K) =>
  z.strictObject({ value: businessPolicyValueSchemas[key] }) as unknown as z.ZodType<BusinessPolicyInput<K>>;
export const businessPolicyInputSchema = businessPolicyInputSchemaFor('task.sla');
export type BusinessPolicyInput<K extends BusinessPolicyKey = 'task.sla'> = { value: BusinessPolicyValue<K> };
export interface BusinessPolicyDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  accommodationId: string;
  sessionScope: string;
  /** Read the current scope at execution time, not a captured session snapshot. */
  getSessionScope: () => string | null;
}

/** One pending command per feature instance and policy key; reset cancels stale responses. */
function configureBusinessPolicy<K extends BusinessPolicyKey>(deps: BusinessPolicyDependencies, key: K) {
  const { client, queryClient, accommodationId, sessionScope, getSessionScope } = deps;
  const base = `/api/configuration/accommodations/${encodeURIComponent(accommodationId)}/business-policies`;
  const path = `${base}/${encodeURIComponent(key)}`;
  const inputSchema = businessPolicyInputSchemaFor(key);
  type Command =
    | { operation: 'create' | 'update'; payload: BusinessPolicyInput<K> }
    | { operation: 'delete'; payload: Record<string, never> };
  const workflow = createScopedOperation({
    getScope: () => (getSessionScope() === sessionScope ? sessionScope : null),
    execute: async ({ operation, payload }: Command, signal) =>
      unwrapApiResult(
        await client.request(
          operation === 'create' ? base : path,
          configurationEntrySchema.refine((entry) => entry.key === key),
          {
            method: operation === 'create' ? 'POST' : operation === 'update' ? 'PUT' : 'DELETE',
            json: { ...payload, ...(operation === 'create' ? { key: key } : {}) },
            signal,
          },
        ),
      ),
  });
  const execute = async (command: Command) => {
    const entry = await workflow.execute(command);
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: configurationKeys.list(sessionScope, accommodationId, 'business-policies'),
        exact: true,
      }),
      queryClient.invalidateQueries({
        queryKey: configurationKeys.detail(sessionScope, accommodationId, 'business-policies', key),
        exact: true,
      }),
    ]);
    return entry;
  };
  return {
    reset: workflow.reset,
    createMutationOptions: mutationOptions({
      retry: false,
      mutationFn: (input: BusinessPolicyInput<K>) =>
        execute({ operation: 'create', payload: inputSchema.parse(input) }),
    }),
    updateMutationOptions: mutationOptions({
      retry: false,
      mutationFn: (input: BusinessPolicyInput<K>) =>
        execute({ operation: 'update', payload: inputSchema.parse(input) }),
    }),
    deleteMutationOptions: mutationOptions({
      retry: false,
      mutationFn: () => execute({ operation: 'delete', payload: {} }),
    }),
  };
}

export type ConfigureBusinessPolicyFeature<K extends BusinessPolicyKey = 'task.sla'> = ReturnType<
  typeof configureBusinessPolicy<K>
>;
/**
 * Without a key the feature edits `task.sla`, the collection's primary entry. The keyless overload is
 * declared last so `ReturnType<typeof createConfigureBusinessPolicyFeature>` stays the `task.sla` feature.
 */
export function createConfigureBusinessPolicyFeature<K extends BusinessPolicyKey>(
  deps: BusinessPolicyDependencies,
  key: K,
): ConfigureBusinessPolicyFeature<K>;
export function createConfigureBusinessPolicyFeature(deps: BusinessPolicyDependencies): ConfigureBusinessPolicyFeature;
export function createConfigureBusinessPolicyFeature<K extends BusinessPolicyKey>(
  deps: BusinessPolicyDependencies,
  key: K = 'task.sla' as K,
) {
  return configureBusinessPolicy(deps, key);
}
