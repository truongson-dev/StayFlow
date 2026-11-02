import { useEffect, useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ProcessMonitoringThreshold } from '@repo/entities/configuration';
import { createConfigureBusinessPolicyFeature } from '@repo/features/configure-business-policy';
import type { HttpClient } from '@repo/shared/api';

/** What the hook reads of the stored `process.monitoring` policy. */
interface ProcessMonitoringPolicy {
  stored?: boolean;
  value?: { revision: number; entries: ProcessMonitoringThreshold[] } | null;
}

export interface ProcessThresholdEntry {
  processId: string;
  processVersion: number;
  elementId: string;
  thresholdSeconds: number;
}

/** Saves late-alert marks of the hotel's `process.monitoring` policy in one write, on top of the revision last read. */
export function useProcessThresholdSave({
  client,
  sessionScope,
  accommodationId,
  policy,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  policy: ProcessMonitoringPolicy | undefined;
}) {
  const queryClient = useQueryClient();
  const feature = useMemo(
    () =>
      createConfigureBusinessPolicyFeature(
        { client, queryClient, accommodationId, sessionScope, getSessionScope: () => sessionScope },
        'process.monitoring',
      ),
    [client, sessionScope, accommodationId, queryClient],
  );
  useEffect(() => () => feature.reset(), [feature]);
  const mutation = useMutation(policy?.stored ? feature.updateMutationOptions : feature.createMutationOptions);
  const save = async (changes: readonly ProcessThresholdEntry[]) => {
    if (!policy) throw new Error('process.monitoring policy is not loaded');
    const replaced = (item: ProcessMonitoringThreshold) =>
      item.metricType === 'PROCESSING' &&
      changes.some(
        (entry) =>
          entry.processId === item.processId &&
          entry.processVersion === item.processVersion &&
          entry.elementId === item.elementId,
      );
    await mutation.mutateAsync({
      value: {
        revision: (policy.value?.revision ?? 0) + 1,
        entries: [
          ...(policy.value?.entries ?? []).filter((item) => !replaced(item)),
          ...changes.map((entry) => ({ ...entry, metricType: 'PROCESSING' as const })),
        ],
      },
    });
  };
  return { save, pending: mutation.isPending };
}
