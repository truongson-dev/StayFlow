import { z } from 'zod';

// Hotel details for PUT and the nested accommodation field of Agency onboarding; no client-owned status or agency field.
const nonblank = z.string().refine((value) => value.trim().length > 0, 'Required');
export const accommodationInputSchema = z.object({
  name: nonblank,
  code: nonblank,
  type: nonblank,
  address: z.string().nullable().optional(),
  hotline: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  // IANA zone id; omitted keeps the stored zone (AccommodationRequest.timeZone).
  timeZone: nonblank.optional(),
});
export type AccommodationInput = z.infer<typeof accommodationInputSchema>;
