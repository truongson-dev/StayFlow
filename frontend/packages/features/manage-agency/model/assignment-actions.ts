import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  agencyClientAssignmentSchema,
  agencyClientKindSchema,
  agencyResponsibilitySchema,
  agencyKeys,
} from '@repo/entities/agency';
import { propertyKeys } from '@repo/entities/property';
import { trialRequestKeys } from '@repo/entities/trial-request';
export const agencyAssignmentInputSchema = z.object({
  kind: agencyClientKindSchema,
  targetId: z.string().min(1),
  responsibility: agencyResponsibilitySchema,
  membershipId: z.string().min(1).nullable(),
  expectedAssignmentId: z.string().min(1).nullable(),
});
export type AgencyAssignmentInput = z.infer<typeof agencyAssignmentInputSchema>;
export function agencyAssignmentMutationOptions({
  client,
  queryClient,
  sessionScope,
  getScope,
}: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
}) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: AgencyAssignmentInput) => {
      if (getScope() !== sessionScope) throw new Error('Session changed');
      const json = agencyAssignmentInputSchema.parse(input);
      const result = unwrapApiResult(
        await client.request('/api/agency/workspace/assignments', agencyClientAssignmentSchema.array(), {
          method: 'PUT',
          json,
        }),
      );
      if (getScope() !== sessionScope) throw new Error('Session changed');
      await Promise.all(
        [
          agencyKeys.all(sessionScope),
          propertyKeys.accommodationLists(sessionScope),
          propertyKeys.accommodation(sessionScope, input.targetId),
          trialRequestKeys.all(sessionScope),
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
      return result;
    },
  });
}
