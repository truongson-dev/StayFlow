import { runAbortable } from '@repo/shared/lib';
import type { HttpClient } from '@repo/shared/api';
import {
  checkinLinkSchema,
  identitySchema,
  guestPageSchema,
  guestSchema,
  receptionCheckinGroupSchema,
  type GuestSource,
} from '../model/guest.schema';

export const guestPath = (accommodationId: string, path: string) =>
  `/api/guest/accommodations/${encodeURIComponent(accommodationId)}${path}`;

/** `GET /guests`: [q] is a name, phone, email or code fragment; blank lists everyone. */
export interface GuestListInput {
  q?: string;
  source?: GuestSource;
  page: number;
  size?: number;
}

export function createGuestApi(client: HttpClient) {
  return {
    list: (accommodationId: string, input: GuestListInput, signal?: AbortSignal) =>
      client.request(guestPath(accommodationId, '/guests'), guestPageSchema, {
        signal,
        query: { ...input, q: input.q?.trim() || undefined },
      }),
    identity: (accommodationId: string, identityId: string, signal?: AbortSignal) =>
      runAbortable(
        (requestSignal) =>
          client.request(guestPath(accommodationId, `/identities/${encodeURIComponent(identityId)}`), identitySchema, {
            signal: requestSignal,
            cache: 'no-store',
          }),
        { signal, timeoutMs: 15000 },
      ),
    detail: (accommodationId: string, guestId: string, signal?: AbortSignal) =>
      client.request(guestPath(accommodationId, `/guests/${encodeURIComponent(guestId)}`), guestSchema, { signal }),
    checkinGroup: (accommodationId: string, code: string, signal?: AbortSignal) =>
      client.request(
        guestPath(accommodationId, `/checkin-groups/${encodeURIComponent(code.trim().toUpperCase())}`),
        receptionCheckinGroupSchema,
        { signal, cache: 'no-store' },
      ),
    checkinLink: (accommodationId: string, signal?: AbortSignal) =>
      client.request(guestPath(accommodationId, '/checkin-link'), checkinLinkSchema, { signal }),
  };
}
