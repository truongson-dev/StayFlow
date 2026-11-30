import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createSessionApi } from './session-api';

export const sessionKeys = {
  all: ['session'] as const,
  identity: (sessionScope: string) => ['session', sessionScope, 'identity'] as const,
};

/** Scope is an opaque app lifecycle key, never a token; replace it on identity changes. */
export function identityQueryOptions(client: HttpClient, sessionScope: string) {
  return queryOptions({
    queryKey: sessionKeys.identity(sessionScope),
    queryFn: async ({ signal }) => unwrapApiResult(await createSessionApi(client).getIdentity(signal)),
    retry: false,
    staleTime: 0,
  });
}
