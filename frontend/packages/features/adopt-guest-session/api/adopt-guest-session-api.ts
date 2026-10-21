import { identitySchema } from '@repo/entities/session';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

/** Explicit candidate token overrides any current credential; it is never query-cache data. */
export async function verifyGuestIdentity(client: HttpClient, accessToken: string) {
  return unwrapApiResult(
    await client.request('/api/authentication/me', identitySchema, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }),
  );
}
