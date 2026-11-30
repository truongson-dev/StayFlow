import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  passwordResetChallengeSchema,
  type RequestPasswordResetInput,
  type ResetPasswordInput,
} from '../model/recover-password.schema';

export function createRecoverPasswordApi(client: HttpClient) {
  return {
    async requestReset(input: RequestPasswordResetInput) {
      return unwrapApiResult(
        await client.request('/api/authentication/forgot-password', passwordResetChallengeSchema, {
          method: 'POST',
          omitAuthorization: true,
          json: input,
        }),
      );
    },
    async resetPassword(challengeId: string, input: ResetPasswordInput) {
      unwrapApiResult(
        await client.requestVoid('/api/authentication/reset-password', {
          method: 'POST',
          omitAuthorization: true,
          json: { challengeId, ...input },
        }),
      );
    },
  };
}
