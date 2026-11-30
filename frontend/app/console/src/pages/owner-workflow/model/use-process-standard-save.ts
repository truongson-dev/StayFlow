import { useMutation, useQueryClient } from '@tanstack/react-query';
import { processStandardMutationOptions, type ProcessStandardInput } from '@repo/features/configure-process-standard';
import type { HttpClient } from '@repo/shared/api';

/** Saves the standard of one step of any process, then reads that process's report again. */
export function useProcessStandardSave({
  client,
  sessionScope,
  accommodationId,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async ({ processId, input }: { processId: string; input: ProcessStandardInput }) => {
      const options = processStandardMutationOptions(client, queryClient, sessionScope, accommodationId, processId);
      await options.mutationFn(input);
      await options.onSuccess();
    },
  });
  return mutation.mutateAsync;
}
