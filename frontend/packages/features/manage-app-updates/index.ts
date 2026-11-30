import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import {
  appUpdateKeys,
  appUpdatePolicyPath,
  appUpdatePolicySchema,
  type AppUpdatePolicy,
} from '@repo/entities/app-update';
import type { ClientPlatform } from '@repo/shared/config';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export type SaveAppUpdatePolicy = Pick<AppUpdatePolicy, 'version' | 'build' | 'notes' | 'published'> & {
  platform: ClientPlatform;
  expectedRevision: number;
};
export function saveAppUpdatePolicyMutation(client: HttpClient, queryClient: QueryClient, scope: string) {
  return mutationOptions({
    mutationFn: async ({ platform, ...json }: SaveAppUpdatePolicy) =>
      unwrapApiResult(
        await client.request(appUpdatePolicyPath(platform), appUpdatePolicySchema, {
          method: 'PUT',
          json,
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: appUpdateKeys.policies(scope) }),
  });
}
export * from './model/field-errors';
