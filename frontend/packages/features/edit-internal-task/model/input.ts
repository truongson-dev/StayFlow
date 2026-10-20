import { z } from 'zod';

export const editInternalTaskSchema = z.strictObject({
  content: z.string().trim().min(1).max(10000),
  expectedUpdatedAt: z.iso.datetime({ offset: true }),
  retainedAttachmentIds: z.array(z.string().min(1)),
});
