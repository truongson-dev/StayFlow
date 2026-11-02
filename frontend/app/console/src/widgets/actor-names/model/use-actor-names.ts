import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { accommodationOwnerQueryOptions } from '@repo/entities/property';
import { staffCollectionQueryOptions } from '@repo/entities/staff';
import { noStaffNames, staffNameMap, withOwnerName } from '@/shared/lib';

/**
 * The one source of "who did this" names for the back office: the hotel's staff (when the viewer may list them) and
 * its Owner by real name. The Owner read is allowed to the Owner and tenant administrators only; for anyone else it
 * fails quietly and the Owner keeps the kind label.
 */
export function useActorNames(d: {
  client: HttpClient;
  sessionScope: string;
  accommodation: { id: string; ownerId: string };
  canReadStaff: boolean;
}) {
  const { client, sessionScope, accommodation, canReadStaff } = d;
  const staff = useQuery({
    ...staffCollectionQueryOptions({ client, sessionScope, accommodationId: accommodation.id }),
    enabled: canReadStaff,
    select: staffNameMap,
  });
  const owner = useQuery({
    ...accommodationOwnerQueryOptions(client, sessionScope, accommodation.id),
    retry: false,
  });
  return useMemo(
    () =>
      withOwnerName(
        staff.data ?? noStaffNames,
        owner.data ? { id: accommodation.ownerId, name: owner.data.name } : null,
      ),
    [staff.data, owner.data, accommodation.ownerId],
  );
}
