import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { identityQueryOptions } from '@repo/entities/session';
import { accommodationCollectionQueryOptions } from '@repo/entities/property';
import { myAccessQueryOptions, retryFailedAccessRead } from '@repo/entities/access';
import type { HttpClient } from '@repo/shared/api';
import { accommodationConfig } from '../config';
import type { PlatformRuntime } from '../providers/platform-runtime';
import { resolveOwnerAccommodationId } from './owner-accommodation';

/** Who is signed in, which hotel the workspace serves and the access granted there. */
export function useWorkspaceAccount({
  client,
  scope,
  signedIn,
  transition,
  foreground,
}: {
  client: HttpClient;
  scope: string;
  signedIn: boolean;
  transition: ReturnType<PlatformRuntime['getTransition']>;
  foreground: boolean;
}) {
  // Native credential persistence can outlive session establishment; wait until its auth transition finishes.
  const identity = useQuery({
    ...identityQueryOptions(client, scope),
    enabled: signedIn && transition === null,
  });
  const [selectedOwnerAccommodation, setSelectedOwnerAccommodation] = useState('');
  const ownerAccommodations = useQuery({
    ...accommodationCollectionQueryOptions(client, scope),
    enabled: identity.data?.type === 'OWNER',
  });
  const ownedAccommodations = ownerAccommodations.data?.filter((item) => item.ownerId === identity.data?.id) ?? [];
  const accommodationId =
    identity.data?.type === 'STAFF'
      ? (identity.data.accommodationId ?? '')
      : identity.data?.type === 'OWNER'
        ? resolveOwnerAccommodationId(
            ownedAccommodations,
            identity.data.id,
            accommodationConfig.id,
            selectedOwnerAccommodation,
          )
        : '';
  const grantedAccess = useQuery({
    ...myAccessQueryOptions(client, scope, accommodationId),
    enabled: Boolean(accommodationId) && identity.isSuccess,
    refetchInterval: foreground ? retryFailedAccessRead : false,
  });
  return {
    identity,
    ownerAccommodations,
    ownedAccommodations,
    setSelectedOwnerAccommodation,
    accommodationId,
    grantedAccess,
  };
}
