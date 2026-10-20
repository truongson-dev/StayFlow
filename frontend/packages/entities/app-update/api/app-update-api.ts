import { z } from 'zod';
import type { ClientPlatform } from '@repo/shared/config';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { appUpdatePolicySchema } from '../model/app-update-policy';

export const appUpdatePoliciesPath = '/api/configuration/app-updates';
export const appUpdatePolicyPath = (platform: ClientPlatform) => `${appUpdatePoliciesPath}/${platform}`;

/** The policy the release pipeline published for a platform; null when none is published. Public, no session. */
export async function readPublishedAppUpdate(client: HttpClient, platform: ClientPlatform, signal?: AbortSignal) {
  const response = unwrapApiResult(
    await client.request(
      `${appUpdatePoliciesPath}/public/${platform}`,
      z.object({ policy: appUpdatePolicySchema.nullable() }),
      { signal, omitAuthorization: true, cache: 'no-store' },
    ),
  );
  if (response.policy && response.policy.platform !== platform) throw new Error('Update platform mismatch');
  return response.policy?.published ? response.policy : null;
}
