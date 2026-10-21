import { mutationOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { newPasswordSchema } from '@repo/entities/session';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export { resetPasswordFieldErrors, resetPasswordFieldOrder, resetPasswordServerField } from './model/field-errors';
export type { ResetPasswordField } from './model/field-errors';

export const resetPasswordByLinkSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  password: newPasswordSchema,
});

export type ResetPasswordByLinkInput = z.infer<typeof resetPasswordByLinkSchema>;

export async function resetPasswordByLink(client: HttpClient, input: ResetPasswordByLinkInput) {
  const json = resetPasswordByLinkSchema.parse(input);
  unwrapApiResult(
    await client.requestVoid('/api/authentication/reset-password-by-link', { method: 'POST', json, cache: 'no-store' }),
  );
}

export function requestOwnerPasswordResetMutationOptions({
  client,
  sessionScope,
  getScope,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
}) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (ownerId: string) => {
      if (getScope() !== sessionScope) throw new Error('Session changed');
      const id = z.string().trim().min(1).parse(ownerId);
      unwrapApiResult(
        await client.requestVoid(`/api/authentication/owners/${encodeURIComponent(id)}/password-reset-link`, {
          method: 'POST',
          cache: 'no-store',
        }),
      );
      if (getScope() !== sessionScope) throw new Error('Session changed');
    },
  });
}
