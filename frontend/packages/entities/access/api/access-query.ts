import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createAccessApi } from './access-api';

export const accessKeys = {
  all: ['access'] as const,
  permissions: (scope: string) => ['access', scope, 'permissions'] as const,
  roleTemplates: (scope: string) => ['access', scope, 'role-templates'] as const,
  staff: (scope: string, accommodationId: string, staffId: string) =>
    ['access', scope, accommodationId, 'staff', staffId] as const,
  history: (scope: string, accommodationId: string) => ['access', scope, accommodationId, 'changes'] as const,
  mine: (sessionScope: string, accommodationId: string) => ['access', sessionScope, accommodationId, 'me'] as const,
};

/**
 * The signed-in account's rights in one hotel. Display only: the server checks the live rights on every action. It is
 * read when a screen opens, after the account's own changes invalidate it and when the window or app is focused again,
 * never on a timer. It takes the shared client's retry: one retry of a transient failure.
 */
export function myAccessQueryOptions(client: HttpClient, sessionScope: string, accommodationId: string) {
  return queryOptions({
    queryKey: accessKeys.mine(sessionScope, accommodationId),
    queryFn: async ({ signal }) => unwrapApiResult(await createAccessApi(client).getMyAccess(accommodationId, signal)),
    staleTime: 0,
  });
}

/**
 * Mobile admits writes only on a settled read, so a failed one is tried again until it settles. It is not a poll: a
 * read that succeeded stops, and the rights are not re-read.
 */
export function retryFailedAccessRead(query: { state: { status: string } }): number | false {
  return query.state.status === 'error' ? 30_000 : false;
}

export function permissionsQueryOptions(client: HttpClient, scope: string) {
  return queryOptions({
    queryKey: accessKeys.permissions(scope),
    queryFn: async ({ signal }) => unwrapApiResult(await createAccessApi(client).getPermissions(signal)),
    retry: false,
  });
}
export function roleTemplatesQueryOptions(client: HttpClient, scope: string) {
  return queryOptions({
    queryKey: accessKeys.roleTemplates(scope),
    queryFn: async ({ signal }) => unwrapApiResult(await createAccessApi(client).getRoleTemplates(signal)),
    retry: false,
  });
}
export function staffAccessQueryOptions(client: HttpClient, scope: string, accommodationId: string, staffId: string) {
  return queryOptions({
    queryKey: accessKeys.staff(scope, accommodationId, staffId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createAccessApi(client).getStaffAccess(accommodationId, staffId, signal)),
    retry: false,
    staleTime: 0,
  });
}
