import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createCheckinGroupApi } from './checkin-group-api';

/** `scope` names one group-token generation of the runtime; keys never contain the token itself. */
export const checkinGroupKeys = {
  all: ['checkin-group'] as const,
  scope: (scope: string, accommodationId: string) => ['checkin-group', scope, accommodationId] as const,
  own: (scope: string, accommodationId: string) => ['checkin-group', scope, accommodationId, 'own'] as const,
};

export interface CheckinGroupReadDependencies {
  client: HttpClient;
  scope: string;
  accommodationId: string;
}

export function ownCheckinGroupQueryOptions({ client, scope, accommodationId }: CheckinGroupReadDependencies) {
  return queryOptions({
    queryKey: checkinGroupKeys.own(scope, accommodationId),
    queryFn: async ({ signal }) => unwrapApiResult(await createCheckinGroupApi(client).getOwn(accommodationId, signal)),
  });
}
