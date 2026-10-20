import { z } from 'zod';
import type { FileInput } from '@repo/shared/platform';
// Message.kt and MessageMediaPolicy.kt. Content signatures remain backend-authoritative.
const clientMessageId = z
  .string()
  .min(1)
  .max(200)
  .refine((value) => value.trim().length > 0, 'Message ID is required');
export const sendTextMessageSchema = z.object({ clientMessageId, body: z.string().trim().min(1).max(10000) });
export const sendMediaMessageSchema = z.object({ clientMessageId, body: z.string().trim().max(10000).nullable() });
export type SendTextMessageInput = z.infer<typeof sendTextMessageSchema>;
export type SendMediaMessageInput = z.infer<typeof sendMediaMessageSchema> & { files: readonly FileInput[] };
