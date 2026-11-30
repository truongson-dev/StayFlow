import { createdAccountLoginSchema, loginEmailSchema, newPasswordSchema } from '@repo/entities/session';
import { z } from 'zod';
import { accommodationInputSchema, accommodationSchema } from '@repo/entities/property';

// Agency-only onboarding: the backend derives agencyId from the session.
export const createAccommodationInputSchema = z
  .object({
    accommodation: accommodationInputSchema,
    ownerId: z.string().trim().min(1).optional(),
    customer: z
      .object({
        name: z.string().trim().min(1).max(200),
        email: loginEmailSchema,
        phone: z.string().max(50).nullable().optional(),
        password: newPasswordSchema,
      })
      .optional(),
  })
  .refine((input) => (input.customer === undefined) !== (input.ownerId === undefined), {
    message: 'Provide a new customer or an existing owner, not both',
  });
export type CreateAccommodationInput = z.infer<typeof createAccommodationInputSchema>;
/** A created hotel; `usesExistingLogin` is set when its new Owner's email already signed in, so they keep their password. */
export const createdAccommodationSchema = accommodationSchema.extend(createdAccountLoginSchema.shape);
export type CreatedAccommodation = z.infer<typeof createdAccommodationSchema>;
