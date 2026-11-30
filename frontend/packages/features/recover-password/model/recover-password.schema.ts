import { newPasswordSchema } from '@repo/entities/session';
import { z } from 'zod';

/**
 * Authentication ForgotPasswordRequest: the email alone. One email is one login identity, so recovery names no
 * account type and no hotel; only the separate Admin recovery says `ADMIN`. Older apps also sent a type and a hotel
 * scope, which the server still accepts and ignores.
 */
export const requestPasswordResetSchema = z.object({
  type: z.literal('ADMIN').optional(),
  email: z.email().max(254),
});
export const resetPasswordSchema = z.object({
  code: z.string().regex(/^[0-9]{6}$/),
  password: newPasswordSchema,
});
export const passwordResetChallengeSchema = z.object({ challengeId: z.string().min(1).max(255) });
export type RequestPasswordResetInput = z.infer<typeof requestPasswordResetSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
