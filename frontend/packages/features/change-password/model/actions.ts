import { newPasswordSchema } from '@repo/entities/session';
import { z } from 'zod';
import { mutationOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: newPasswordSchema,
});
export function changePasswordMutationOptions(client: HttpClient) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: z.infer<typeof changePasswordSchema>) =>
      unwrapApiResult(
        await client.requestVoid('/api/authentication/password', {
          method: 'PUT',
          json: changePasswordSchema.parse(input),
        }),
      ),
  });
}
