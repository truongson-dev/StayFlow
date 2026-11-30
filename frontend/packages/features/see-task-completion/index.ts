import { mutationOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { taskPath, taskSchema } from '@repo/entities/task';

export interface SeeTaskCompletionDependencies {
  client: HttpClient;
  accommodationId: string;
}

/** The guest of a request saw it completed. The backend takes the sight once; seeing it again is the same success. */
export function seeTaskCompletionMutationOptions({ client, accommodationId }: SeeTaskCompletionDependencies) {
  return mutationOptions({
    // A lost sight is retried a couple of times and then left: the screen never waits on it nor shows it.
    retry: 2,
    mutationFn: async (id: string) =>
      unwrapApiResult(
        await client.request(`${taskPath(accommodationId, id)}/completion-seen`, taskSchema, { method: 'POST' }),
      ),
  });
}
