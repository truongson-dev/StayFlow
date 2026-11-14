import { createAppConfig } from '@repo/shared/config';

/** Build-time permission for the configured API origin, never arbitrary hosts. */
export function apiHostPermissions(apiBaseUrl: string): string[] {
  const config = createAppConfig({ apiBaseUrl });
  const url = new URL(config.apiBaseUrl);
  if (url.username || url.password) throw new Error('API URL must not contain credentials');
  if (url.hostname === 'example.invalid') return [];
  return [`${url.origin}/*`];
}
