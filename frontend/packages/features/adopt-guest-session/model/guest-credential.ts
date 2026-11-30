import { z } from 'zod';

export const guestCredentialSchema = z.object({
  accessToken: z.string().min(1),
  expiresAt: z.iso.datetime({ offset: true }),
  accommodationId: z.string().min(1).optional(),
  reservationId: z.string().min(1),
});
export type GuestCredential = z.infer<typeof guestCredentialSchema>;
