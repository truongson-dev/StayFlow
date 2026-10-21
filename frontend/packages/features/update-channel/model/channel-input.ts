import { z } from 'zod';
// CommunicationRequests.kt and Channel.kt: update is a full metadata replacement.
export const updateChannelSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  sortOrder: z.number().int().min(-2147483648).max(2147483647).optional(),
});
export type UpdateChannelInput = z.infer<typeof updateChannelSchema>;
