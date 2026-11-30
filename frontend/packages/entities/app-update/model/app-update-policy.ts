import { z } from 'zod';
import { clientPlatformSchema } from '@repo/shared/config';

/**
 * A shipped build: Android versionCode `3294`, iOS CFBundleVersion `12.3294` (staging) or `13` (production), extension
 * manifest version `0.1.12.3294` (staging) or `0.1.12` (production). The backend refuses any other form.
 */
export const appBuildPattern = /^\d{1,10}(?:\.\d{1,10}){0,3}$/;
export const appUpdatePolicySchema = z.object({
  platform: clientPlatformSchema,
  version: z.string().regex(/^\d{1,6}\.\d{1,6}\.\d{1,6}(?:\.\d{1,6})?$/),
  build: z.string().regex(appBuildPattern),
  notes: z.string().max(500),
  storeUrl: z.string().nullable(),
  published: z.boolean(),
  revision: z.number().int().positive(),
  updatedAt: z.string(),
});
export type AppUpdatePolicy = z.infer<typeof appUpdatePolicySchema>;
/**
 * Whether the published build is newer than the installed one. Builds compare part by part as numbers, a missing part
 * counting as 0, so `13` > `12.3294` > `12.3200` and `0.1.12.3294` > `0.1.12`. Never lexical, never a downgrade; a
 * malformed value is never newer. The Console compares opaque build IDs instead.
 */
export function isNewerAppBuild(candidate: string, current: string): boolean {
  if (!appBuildPattern.test(candidate) || !appBuildPattern.test(current)) return false;
  const a = candidate.split('.').map(Number),
    b = current.split('.').map(Number);
  for (let i = 0; i < 4; i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}
