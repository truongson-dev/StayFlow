import { z } from 'zod';
import { createdAccountLoginSchema } from '@repo/entities/session';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { agencyKeys, agencyMemberRoleSchema, agencyMemberSchema } from '@repo/entities/agency';
import { createAgencySchema, agencyAccountSchema, agencyAccountEditSchema } from './actions';
import { adminAccessKeys } from '@repo/entities/admin-access';
const memberActionSchema = z.object({
  id: z.string().min(1),
  action: z.enum(['END', 'ADMINISTRATOR', 'CONSULTANT', 'CUSTOMER_CARE']),
  expectedRole: agencyMemberRoleSchema,
});
export type AgencyMemberAction = z.infer<typeof memberActionSchema>;
export function agencyMembershipMutationOptions({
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
    mutationFn: async (input: AgencyMemberAction) => {
      if (getScope() !== sessionScope) throw new Error('Session changed');
      const action = memberActionSchema.parse(input);
      unwrapApiResult(
        await client.requestVoid(
          `/api/agency/workspace/members/${encodeURIComponent(action.id)}/${action.action === 'END' ? 'end' : 'role'}`,
          action.action === 'END'
            ? { method: 'POST', query: { expectedRole: action.expectedRole } }
            : { method: 'PUT', json: { role: action.action, expectedRole: action.expectedRole } },
        ),
      );
      if (getScope() !== sessionScope) throw new Error('Session changed');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: agencyKeys.all(sessionScope) }),
        queryClient.invalidateQueries({ queryKey: adminAccessKeys.all(sessionScope) }),
      ]);
    },
  });
}

export const createAgencyMemberSchema = createAgencySchema.extend({ role: agencyMemberRoleSchema });
/** A created member; `usesExistingLogin` says the email already signed in, so they keep their password. */
export const createdAgencyMemberSchema = agencyMemberSchema.extend(createdAccountLoginSchema.shape);
export type CreateAgencyMemberInput = z.infer<typeof createAgencyMemberSchema>;
export function createAgencyMemberMutationOptions({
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
    mutationFn: async (input: CreateAgencyMemberInput) => {
      if (getScope() !== sessionScope) throw new Error('Session changed');
      const result = unwrapApiResult(
        await client.request('/api/agency/workspace/members', createdAgencyMemberSchema, {
          method: 'POST',
          json: createAgencyMemberSchema.parse(input),
        }),
      );
      if (getScope() !== sessionScope) throw new Error('Session changed');
      await queryClient.invalidateQueries({ queryKey: agencyKeys.all(sessionScope) });
      return result;
    },
  });
}

export const updateAgencyMemberSchema = agencyAccountSchema.extend({
  id: z.string().min(1),
  expectedUpdatedAt: z.iso.datetime(),
});
export const agencyMemberEditSchema = (originalEmail?: string) =>
  updateAgencyMemberSchema.extend({ email: agencyAccountEditSchema(originalEmail).shape.email });
export type UpdateAgencyMemberInput = z.infer<typeof updateAgencyMemberSchema> & { originalEmail?: string };
const statusSchema = z.object({ id: z.string().min(1), active: z.boolean(), expectedUpdatedAt: z.iso.datetime() });
export type AgencyMemberAccountAction =
  { kind: 'update'; input: UpdateAgencyMemberInput } | { kind: 'status'; input: z.infer<typeof statusSchema> };
export function manageAgencyMemberAccountMutationOptions({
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
    mutationFn: async (action: AgencyMemberAccountAction) => {
      if (getScope() !== sessionScope) throw new Error('Session changed');
      const { id, ...json } =
        action.kind === 'update'
          ? agencyMemberEditSchema(action.input.originalEmail).parse(action.input)
          : statusSchema.parse(action.input);
      const result = unwrapApiResult(
        await client.request(
          `/api/agency/workspace/members/${encodeURIComponent(id)}${action.kind === 'status' ? '/status' : ''}`,
          agencyMemberSchema,
          { method: 'PUT', json },
        ),
      );
      if (getScope() !== sessionScope) throw new Error('Session changed');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: agencyKeys.all(sessionScope) }),
        queryClient.invalidateQueries({ queryKey: adminAccessKeys.all(sessionScope) }),
      ]);
      return result;
    },
  });
}
