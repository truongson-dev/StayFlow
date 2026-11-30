import { authenticatedSessionSchema } from '@repo/entities/session';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export async function requestSessionRefresh(client: HttpClient, refreshToken: string, signal?: AbortSignal) {
  return unwrapApiResult(
    await client.request('/api/authentication/refresh', authenticatedSessionSchema, {
      method: 'POST',
      signal,
      omitAuthorization: true,
      json: { token: refreshToken },
    }),
  );
}
