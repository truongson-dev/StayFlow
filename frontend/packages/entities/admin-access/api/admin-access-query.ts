import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  adminPermissionSchema,
  adminAccountAccessSchema,
  adminTemplateSchema,
  adminAccessChangeSchema,
  adminPageSchema,
  type AdminAccountAccess,
} from '../model/admin-access.schema';
export const adminAccessPath = '/api/authorization/admin';
export const adminAccessKeys = {
  all: (scope: string) => ['admin-access', scope] as const,
};
export const myAdminAccessQueryOptions = (client: HttpClient, scope: string) =>
  queryOptions({
    queryKey: [...adminAccessKeys.all(scope), 'me'],
    queryFn: async ({ signal }) =>
      unwrapApiResult(await client.request(adminAccessPath + '/me', adminAccountAccessSchema, { signal })),
    refetchInterval: 15000,
  });
export const adminPermissionsQueryOptions = (client: HttpClient, scope: string) =>
  queryOptions({
    queryKey: [...adminAccessKeys.all(scope), 'permissions'],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(adminAccessPath + '/permissions', adminPermissionSchema.array(), { signal }),
      ),
  });
export const adminTemplatesQueryOptions = (client: HttpClient, scope: string) =>
  queryOptions({
    queryKey: [...adminAccessKeys.all(scope), 'templates'],
    queryFn: async ({ signal }) =>
      unwrapApiResult(await client.request(adminAccessPath + '/templates', adminTemplateSchema.array(), { signal })),
  });
export const adminAccountQueryOptions = (client: HttpClient, scope: string, id: string) =>
  queryOptions({
    queryKey: [...adminAccessKeys.all(scope), 'account', id],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(adminAccessPath + '/accounts/' + encodeURIComponent(id), adminAccountAccessSchema, {
          signal,
        }),
      ),
    refetchInterval: 15000,
  });
export const adminHistoryQueryOptions = (client: HttpClient, scope: string, id: string, page = 0) =>
  queryOptions({
    queryKey: [...adminAccessKeys.all(scope), 'history', id, page],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(
          adminAccessPath + '/accounts/' + encodeURIComponent(id) + '/changes',
          adminPageSchema(adminAccessChangeSchema),
          { signal, query: { page, size: 20 } },
        ),
      ),
  });
export const adminAccountsQueryOptions = (client: HttpClient, scope: string) =>
  queryOptions({
    queryKey: [...adminAccessKeys.all(scope), 'accounts'],
    queryFn: async ({ signal }) => {
      const items: AdminAccountAccess[] = [];
      for (let page = 0; ; page++) {
        signal.throwIfAborted();
        const result = unwrapApiResult(
          await client.request(adminAccessPath + '/accounts', adminPageSchema(adminAccountAccessSchema), {
            signal,
            query: { page, size: 100 },
          }),
        );
        items.push(...result.items);
        if (!result.hasNext) return items;
      }
    },
    refetchInterval: 15000,
  });
