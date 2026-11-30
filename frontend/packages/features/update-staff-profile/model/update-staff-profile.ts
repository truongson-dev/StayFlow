import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { loginEmailSchema, loginEmailSchemaForEdit } from '@repo/entities/session';
import { staffKeys, staffSchema } from '@repo/entities/staff';
import { taskKeys } from '@repo/entities/task';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export const updateStaffProfileInputSchema = z.strictObject({
  staffId: z.string().min(1),
  name: z.string().trim().min(1).max(200),
  email: loginEmailSchema,
  phone: z
    .string()
    .trim()
    .max(50)
    .regex(/^[0-9+() .-]*$/)
    .nullable()
    .transform((value) => value || null),
});
export type UpdateStaffProfileInput = z.input<typeof updateStaffProfileInputSchema> & { originalEmail?: string };
export const staffProfileEditSchema = (originalEmail?: string) =>
  updateStaffProfileInputSchema.extend({ email: loginEmailSchemaForEdit(originalEmail) });
export interface UpdateStaffProfileDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  actorStaffId: string | null;
  actorEmail: string | null;
  getSessionScope: () => string | null;
  onSessionRevoked: () => void | Promise<void>;
}

export function updateStaffProfileMutationOptions(deps: UpdateStaffProfileDependencies) {
  const check = () => {
    if (deps.getSessionScope() !== deps.sessionScope) throw new Error('Session changed');
  };
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (raw: UpdateStaffProfileInput) => {
      check();
      const { originalEmail, ...draft } = raw;
      const { staffId, ...profile } = staffProfileEditSchema(originalEmail).parse(draft);
      const result = unwrapApiResult(
        await deps.client.request(
          `/api/staff/accommodations/${encodeURIComponent(deps.accommodationId)}/staff/${encodeURIComponent(staffId)}`,
          staffSchema,
          { method: 'PUT', json: profile },
        ),
      );
      check();
      // Authentication revokes the target's sessions when the normalized email changes.
      if (staffId === deps.actorStaffId && result.email.toLowerCase() !== deps.actorEmail?.trim().toLowerCase()) {
        await deps.onSessionRevoked();
        return result;
      }
      await Promise.all([
        deps.queryClient.invalidateQueries({ queryKey: staffKeys.scope(deps.sessionScope, deps.accommodationId) }),
        deps.queryClient.invalidateQueries({
          queryKey: taskKeys.scope(deps.sessionScope, deps.accommodationId),
          predicate: (query) => query.queryKey.at(-1) === 'eligible-staff',
        }),
      ]);
      return result;
    },
  });
}
