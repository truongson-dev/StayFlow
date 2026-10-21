import { consoleAccountsSchema, type ConsoleCredentials } from '../model/sign-in.schema';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { signInResponseSchema, emailOtpChallengeSchema, type RequestEmailOtpInput } from '../model/sign-in.schema';

export function createSignInApi(client: HttpClient) {
  return {
    async resolveConsoleAccounts(input: ConsoleCredentials) {
      return unwrapApiResult(
        await client.request('/api/authentication/console/accounts/resolve', consoleAccountsSchema, {
          method: 'POST',
          omitAuthorization: true,
          json: input,
        }),
      );
    },
    async requestEmailOtp(input: RequestEmailOtpInput) {
      return unwrapApiResult(
        await client.request('/api/authentication/otp/request', emailOtpChallengeSchema, {
          method: 'POST',
          omitAuthorization: true,
          json: input,
        }),
      );
    },
    async verifyEmailOtp(challengeId: string, code: string) {
      return unwrapApiResult(
        await client.request('/api/authentication/otp/verify', signInResponseSchema, {
          method: 'POST',
          omitAuthorization: true,
          json: { challengeId, code },
        }),
      );
    },
  };
}
