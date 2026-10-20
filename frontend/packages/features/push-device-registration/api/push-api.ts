import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import type { Locale } from '@repo/shared/i18n';
export const pushTokenSchema = z
  .string()
  .min(20)
  .max(4096)
  .regex(/^\S+$/)
  .refine((token) => !/^(ExponentPushToken|ExpoPushToken)\[/.test(token), 'Native FCM token required');
export const deviceIdSchema = z
  .string()
  .min(1)
  .max(200)
  .refine((value) => value.trim().length > 0);
export const pushDeviceResponseSchema = z.object({ id: z.string(), deviceId: z.string(), active: z.boolean() });
export function createPushDeviceActions(client: HttpClient, accommodationId: string) {
  const path = (deviceId: string) =>
    `/api/notification/accommodations/${encodeURIComponent(accommodationId)}/push/devices/${encodeURIComponent(deviceIdSchema.parse(deviceId))}`;
  return {
    /** `language` localizes backend push copy; omitting it keeps the backend default. */
    async register(deviceId: string, token: string, language?: Locale, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(path(deviceId), pushDeviceResponseSchema, {
          method: 'PUT',
          json: { token: pushTokenSchema.parse(token), ...(language ? { language } : {}) },
          cache: 'no-store',
          signal,
        }),
      );
    },
    async revoke(deviceId: string, signal?: AbortSignal) {
      return unwrapApiResult(await client.requestVoid(`${path(deviceId)}/revoke`, { method: 'POST', signal }));
    },
  };
}
