import { z } from 'zod';
// Clearing text is valid only when existing attachments remain; backend owns that decision.
export const editMessageSchema = z.object({ body: z.string().trim().max(10000).nullable() });
export type EditMessageInput = z.infer<typeof editMessageSchema>;
