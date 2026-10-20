import { z } from 'zod';
import { MAX_HANDOVER_REASON } from '@repo/entities/task';

/** Reception must say why it closes the request (TASK_REASON_REQUIRED); the guest never sees the reason. */
export const closeGuestRequestInputSchema = z.object({
  reason: z.string().trim().min(1).max(MAX_HANDOVER_REASON),
});
export type CloseGuestRequestInput = z.input<typeof closeGuestRequestInputSchema>;
