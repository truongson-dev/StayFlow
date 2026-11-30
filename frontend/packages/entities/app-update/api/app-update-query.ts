import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { appUpdatePolicySchema } from '../model/app-update-policy';
import { appUpdatePoliciesPath } from './app-update-api';

export const appUpdateKeys = {
  policies: (scope: string) => ['app-update-policies', scope] as const,
};

export function appUpdatePoliciesQuery(client: HttpClient, scope: string) {
  return queryOptions({
    queryKey: appUpdateKeys.policies(scope),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await client.request(appUpdatePoliciesPath, appUpdatePolicySchema.array(), { signal })),
  });
}
