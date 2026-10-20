import type { HttpClient } from '@repo/shared/api';
import { identitySchema } from '../model/session.schema';

/** Marks first-party guest device requests; the browser owns the HttpOnly credential. */
export const guestDeviceHeaders = { 'X-StayFlow-Guest': '1' } as const;
export const guestDeviceSessionPath = '/api/authentication/guest-device-session';

export function createGuestDeviceSessionApi(client: HttpClient) {
  return {
    restore: (signal?: AbortSignal) =>
      client.request(guestDeviceSessionPath, identitySchema, {
        credentials: 'same-origin',
        cache: 'no-store',
        omitAuthorization: true,
        headers: guestDeviceHeaders,
        signal,
      }),
  };
}
