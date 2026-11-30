import { z } from 'zod';

// CommunicationResponses.kt: wire models are already suitable for the headless client.
export const messageSchema = z.object({
  id: z.string(),
  channelId: z.string(),
  senderStaffId: z.string().nullable(),
  senderOwnerId: z.string().nullable().optional(),
  senderReservationId: z.string().nullable(),
  senderName: z.string().nullable().optional(),
  body: z.string().nullable(),
  clientMessageId: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  attachments: z.array(
    z.object({
      id: z.string(),
      mediaType: z.string(),
      originalFilename: z.string().nullable(),
      sizeBytes: z.number().int().safe().nonnegative(),
    }),
  ),
});
export const channelSchema = z.object({
  id: z.string(),
  accommodationId: z.string(),
  taskId: z.string().nullable(),
  checkoutReservationId: z.string().nullable().optional(),
  name: z.string(),
  description: z.string().nullable(),
  sortOrder: z.number().int(),
  active: z.boolean(),
  voiceOpen: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** The newest message on the channel list (null before the first one; absent on other routes and older servers). */
  /** R6-web-16: every message in the channel; absent from older servers. */
  messageCount: z.number().int().safe().nonnegative().optional(),
  /** R6-web-16: when the newest message was sent; null while the channel has none, absent from older servers. */
  lastMessageAt: z.iso.datetime().nullish(),
  lastMessage: messageSchema.nullable().optional(),
});
export const channelPageSchema = z.object({
  items: z.array(channelSchema),
  nextAfterId: z.string().nullable(),
});
export type Channel = z.infer<typeof channelSchema>;
export type ChannelPage = z.infer<typeof channelPageSchema>;
export type Message = z.infer<typeof messageSchema>;
export interface MessagePageInput {
  afterId?: string;
  limit?: number;
}
export interface ChannelPageInput extends MessagePageInput {
  taskId?: string;
}
