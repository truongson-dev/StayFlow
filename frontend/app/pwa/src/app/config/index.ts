import { createAppConfig } from '@repo/shared/config';

/** Browser requests stay on this PWA origin; Next proxies /api to the configured BE. */
export function createPwaConfig(origin: string) {
  return createAppConfig({ apiBaseUrl: new URL(origin).origin });
}

export { guestManifest, guestManifestResponse } from './guest-manifest';
export { appVersion } from './client-version';
export { basePath } from './base-path';
