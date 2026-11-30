import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

/** Backend sign-out also closes a staff session's bound work shift. */
export async function requestSignOut(client: HttpClient, accessToken: string): Promise<void> {
  unwrapApiResult(
    await client.request('/api/authentication/sign-out', z.undefined(), {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  );
}
