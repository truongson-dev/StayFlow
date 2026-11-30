import { guestDeviceHeaders, guestDeviceSessionPath, identitySchema } from '@repo/entities/session';
import type { HttpClient } from '@repo/shared/api';

/** The writes of the guest device session: the browser keeps the HttpOnly credential these calls set and clear. */
export function createGuestDeviceSessionCommands(client: HttpClient) {
  return {
    exchange: (accessToken: string, signal?: AbortSignal) =>
      client.request(guestDeviceSessionPath, identitySchema, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { ...guestDeviceHeaders, Authorization: `Bearer ${accessToken}` },
        signal,
      }),
    revoke: (signal?: AbortSignal) =>
      client.requestVoid(guestDeviceSessionPath, {
        method: 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store',
        omitAuthorization: true,
        headers: guestDeviceHeaders,
        signal,
      }),
  };
}
