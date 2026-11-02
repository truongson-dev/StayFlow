import type { QueryClient } from '@tanstack/react-query';
import { isSubscriptionLockError } from '@repo/entities/access';
import type { HttpClient } from '@repo/shared/api';
import { identityQueryOptions, type Identity } from '@repo/entities/session';
import { myAdminAccessQueryOptions } from '@repo/entities/admin-access';
import { accessDuringWorkShift, myAccessQueryOptions } from '@repo/entities/access';
import { accommodationCollectionQueryOptions, accommodationQueryOptions } from '@repo/entities/property';
import { myWorkShiftQueryOptions, workShiftRemainingMs } from '@repo/entities/staff';
import { ownerWorkspaceHotel, readsStaffHotel } from '../config/hotel-handoff';

export interface WorkspaceSource {
  queryClient: QueryClient;
  client: HttpClient;
  sessionScope: string;
  /** The session store's clock, the one the Workspace reads the work shift with. */
  now: () => number;
  /** The Console route the Workspace opens on, without the base path. */
  pathname: string;
  search: Pick<URLSearchParams, 'getAll'>;
}

/**
 * Caches what the Workspace reads before it can paint a destination: the account, then its rights (platform rights,
 * the opened hotel's rights for an Owner, the assigned hotel's rights, work shift and record for Staff). Hotel choice
 * and readability use the Workspace's own decisions (`ownerWorkspaceHotel`, `readsStaffHotel`); routing stays in the
 * Workspace. Rights that need only the account type start beside the account request. Rejects with the first failed
 * request.
 */
export async function loadWorkspace(source: WorkspaceSource, signedInAs?: string): Promise<void> {
  const { queryClient, client, sessionScope } = source;
  const identity = queryClient.ensureQueryData(identityQueryOptions(client, sessionScope));
  const early = signedInAs ? loadRights(source, signedInAs) : Promise.resolve();
  const [account] = await Promise.all([identity, early]);
  // The account decides; a different type than requested loads its own rights (already cached when it matched).
  await loadRights(source, account.type, account);
}

async function loadRights(source: WorkspaceSource, type: string, account?: Identity): Promise<void> {
  const { queryClient, client, sessionScope, now } = source;
  if (type === 'ADMIN' || type === 'AGENCY') {
    await queryClient.ensureQueryData(myAdminAccessQueryOptions(client, sessionScope));
    return;
  }
  if (type === 'OWNER') {
    const hotels = await queryClient.ensureQueryData(accommodationCollectionQueryOptions(client, sessionScope));
    // At sign-in nothing is chosen yet; the route alone picks the hotel.
    const hotel = ownerWorkspaceHotel(hotels, source.pathname, source.search, '');
    if (hotel) await queryClient.ensureQueryData(myAccessQueryOptions(client, sessionScope, hotel.id));
    return;
  }
  const hotelId = type === 'STAFF' ? account?.accommodationId : undefined;
  if (!hotelId) return;
  const [access, shift] = await Promise.all([
    queryClient.ensureQueryData(myAccessQueryOptions(client, sessionScope, hotelId)),
    // A hotel without a usable plan refuses the shift read; its Staff meets the lock dialog, which needs no shift.
    queryClient
      .ensureQueryData(myWorkShiftQueryOptions(client, sessionScope, hotelId, now))
      .catch((failure: unknown) => {
        if (isSubscriptionLockError(failure)) return undefined;
        throw failure;
      }),
  ]);
  if (readsStaffHotel(accessDuringWorkShift(access, workShiftRemainingMs(shift, now()) > 0)))
    await queryClient.ensureQueryData(accommodationQueryOptions(client, sessionScope, hotelId));
}
