import { mutationOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { z } from 'zod';

/**
 * The case Analytics allocates; a guest request task must be created with exactly one unused case. The response also
 * names the process and its version, which only Analytics resolves from the case, so they are not kept.
 */
export const serviceRequestCaseSchema = z.object({
  caseId: z.string().min(1),
});
export type ServiceRequestCase = z.infer<typeof serviceRequestCaseSchema>;

export interface StartServiceRequestCaseDependencies {
  client: HttpClient;
  accommodationId: string;
}

/**
 * Showing the request form (or the minimart) opens the case; one never submitted is aborted by the backend after 30
 * minutes or when the stay ends (BPMN-02). No cache changes.
 */
export function startServiceRequestCaseMutationOptions({
  client,
  accommodationId,
}: StartServiceRequestCaseDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async () =>
      unwrapApiResult(
        await client.request(
          `/api/analytic/accommodations/${encodeURIComponent(accommodationId)}/guest-service-requests`,
          serviceRequestCaseSchema,
          { method: 'POST' },
        ),
      ),
  });
}
