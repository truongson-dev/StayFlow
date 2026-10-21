import { z } from 'zod';

/** Whether an Owner account may sign in; an agency or the Admin switches it for the owners they manage. */
export const ownerAccountStatusSchema = z.object({ ownerId: z.string(), active: z.boolean() });
export type OwnerAccountStatus = z.infer<typeof ownerAccountStatusSchema>;
