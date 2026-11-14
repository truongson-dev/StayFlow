import type { QueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { identityQueryOptions } from '@repo/entities/session';
import { myAccessQueryOptions } from '@repo/entities/access';

export interface SessionSource {
  queryClient: QueryClient;
  client: HttpClient;
  sessionScope: string;
  /** The configured hotel an Owner signs in to. */
  ownerAccommodationId: string;
}

/**
 * Caches what the signed-in step reads before it paints: the account and its hotel rights (the configured hotel for
 * an Owner, started beside the account; the assigned hotel for Staff). Rejects with the first failed request.
 */
export async function loadSession(source: SessionSource, signedInAs?: string): Promise<void> {
  const { queryClient, client, sessionScope, ownerAccommodationId } = source;
  const rights = (hotelId: string | null | undefined) =>
    hotelId ? queryClient.ensureQueryData(myAccessQueryOptions(client, sessionScope, hotelId)) : undefined;
  const identity = queryClient.ensureQueryData(identityQueryOptions(client, sessionScope));
  const early = signedInAs === 'OWNER' ? rights(ownerAccommodationId) : undefined;
  const [account] = await Promise.all([identity, early]);
  if (account.type === 'OWNER') await rights(ownerAccommodationId);
  else if (account.type === 'STAFF') await rights(account.accommodationId);
}
