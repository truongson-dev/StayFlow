import {
  createdAccountLoginSchema,
  loginEmailSchema,
  loginEmailSchemaForEdit,
  newPasswordSchema,
} from '@repo/entities/session';
import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { adminAccessKeys } from '@repo/entities/admin-access';
import { propertyKeys } from '@repo/entities/property';
import { supportKeys } from '@repo/entities/support';
import { agencySchema, agencyKeys } from '@repo/entities/agency';
/** The organization's contact details: its email is a contact address, not a sign-in. */
export const agencyProfileSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.email(),
  phone: z.string().max(50).nullable().optional(),
});
/** An Agency account (the first administrator of an organization, or a member): its email is the sign-in. */
export const agencyAccountSchema = agencyProfileSchema.extend({ email: loginEmailSchema });
export const agencyAccountEditSchema = (originalEmail?: string) =>
  agencyAccountSchema.extend({ email: loginEmailSchemaForEdit(originalEmail) });
export const createAgencySchema = agencyAccountSchema.extend({
  password: newPasswordSchema,
});
/** An Agency as the save answers: `usesExistingLogin` is set only when creating one on an email that already signs in. */
export const savedAgencySchema = agencySchema.extend(createdAccountLoginSchema.shape);
export type AgencyAction =
  | { kind: 'create'; input: z.infer<typeof createAgencySchema> }
  | { kind: 'update'; id: string; input: z.infer<typeof agencyProfileSchema> }
  | {
      kind: 'status';
      id: string;
      active: boolean;
      transferToAgencyId?: string;
    };
export function manageAgencyMutationOptions({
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
    mutationFn: async (action: AgencyAction) => {
      if (getScope() !== sessionScope) throw new Error('Session changed');
      const suffix =
        action.kind === 'create'
          ? ''
          : '/' + encodeURIComponent(action.id) + (action.kind === 'status' ? '/status' : '');
      const json =
        action.kind === 'create'
          ? createAgencySchema.parse(action.input)
          : action.kind === 'update'
            ? agencyProfileSchema.parse(action.input)
            : {
                active: z.boolean().parse(action.active),
                ...(action.transferToAgencyId
                  ? {
                      transferToAgencyId: z.string().min(1).parse(action.transferToAgencyId),
                    }
                  : {}),
              };
      const result = unwrapApiResult(
        await client.request('/api/agency/organizations' + suffix, savedAgencySchema, {
          method: action.kind === 'create' ? 'POST' : 'PUT',
          json,
        }),
      );
      if (getScope() !== sessionScope) throw new Error('Session changed');
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: agencyKeys.all(sessionScope),
        }),
        queryClient.invalidateQueries({
          queryKey: adminAccessKeys.all(sessionScope),
        }),
        queryClient.invalidateQueries({
          queryKey: supportKeys.all(sessionScope),
        }),
        queryClient.invalidateQueries({
          queryKey: propertyKeys.accommodationLists(sessionScope),
        }),
      ]);
      return result;
    },
  });
}
