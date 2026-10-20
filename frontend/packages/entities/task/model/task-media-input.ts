import { z } from 'zod';

export const taskAttachmentInputSchema = z
  .object({
    purpose: z.enum(['request', 'evidence']),
    mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']),
    size: z
      .number()
      .int()
      .positive()
      .max(50 * 1024 * 1024),
  })
  .refine((input) => !input.mediaType.startsWith('image/') || input.size <= 10 * 1024 * 1024, {
    message: 'Task images must be at most 10 MiB',
  });
