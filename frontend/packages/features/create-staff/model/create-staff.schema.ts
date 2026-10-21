import { createdAccountLoginSchema, loginEmailSchema, newPasswordSchema } from '@repo/entities/session';
import { staffSchema } from '@repo/entities/staff';
import { z } from 'zod';
// StaffRequests.kt / StaffCreateMaterial.kt; the sign-in email follows the shared `loginEmailSchema`.
export const createStaffInputSchema = z.strictObject({
  email: loginEmailSchema,
  name: z.string().trim().min(1).max(200),
  phone: z
    .string()
    .trim()
    .max(50)
    .regex(/^[0-9+() .-]*$/)
    .nullable()
    .optional(),
  password: newPasswordSchema,
  roleCode: z.string().refine((value) => value.trim().length > 0, 'Role is required'),
});
export const staffVerificationCodeSchema = z.string().regex(/^\d{6}$/);
export type CreateStaffInput = z.infer<typeof createStaffInputSchema>;
/** A created member; `usesExistingLogin` says the email already signed in, so they keep their password. */
export const createdStaffSchema = staffSchema.extend(createdAccountLoginSchema.shape);
export type CreatedStaff = z.infer<typeof createdStaffSchema>;
