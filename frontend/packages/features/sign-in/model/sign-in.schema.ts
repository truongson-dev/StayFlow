import { z } from 'zod';
import { authenticatedSessionSchema } from '@repo/entities/session';
import type { components } from './generated-contract';

const credentials = {
  email: z.email().max(254),
  password: z.string().min(1).max(128),
};

/** OTP completes authentication for every human account; duty is a separate Staff action. */
export const signInResponseSchema = authenticatedSessionSchema satisfies z.ZodType<
  components['schemas']['SignInResponse']
>;
export type SignInResponse = z.infer<typeof signInResponseSchema>;

/**
 * Authentication RequestOtpRequest: the person proves the one password of their email, then an email OTP.
 * `type` is only a hint of the application: absent is the hotel entrance (Mobile and Extension: the one Owner or
 * Staff role of the email), OWNER, AGENCY and STAFF name the role a Console person picked, ADMIN is the separate Admin
 * login. GUEST cannot sign in here. Older apps also sent HOTEL or a hotel scope, which the server still accepts.
 */
export const requestEmailOtpSchema = z.object({
  type: z.enum(['OWNER', 'AGENCY', 'STAFF', 'ADMIN']).optional(),
  ...credentials,
}) satisfies z.ZodType<components['schemas']['RequestOtpRequest']>;
export const emailOtpCodeSchema = z.string().regex(/^[0-9]{6}$/);
export const emailOtpChallengeSchema = z.object({ challengeId: z.string().min(1).max(255) });
export type RequestEmailOtpInput = z.input<typeof requestEmailOtpSchema>;

/** Console resolves the password-proven roles of one email. Admin uses its separate entrance. */
export const consoleCredentialsSchema = z.object(credentials) satisfies z.ZodType<
  components['schemas']['ConsoleCredentials']
>;
export const consoleAccountTypeSchema = z.enum(['OWNER', 'AGENCY', 'STAFF']);
/** One role the person can enter, with the context that tells it from the others (names come from the server). */
export const consoleRoleSchema = z.object({
  type: consoleAccountTypeSchema,
  hotelName: z.string().nullable(),
  otherHotelCount: z.number().int().min(0),
  agencyName: z.string().nullable(),
  staffRoleCodes: z.array(z.string()),
}) satisfies z.ZodType<components['schemas']['ConsoleRole']>;
export const consoleAccountsSchema = z.object({
  roles: z
    .array(consoleRoleSchema)
    .min(1)
    .max(3)
    .refine((roles) => new Set(roles.map((role) => role.type)).size === roles.length),
}) satisfies z.ZodType<components['schemas']['ConsoleAccounts']>;
export type ConsoleCredentials = z.input<typeof consoleCredentialsSchema>;
export type ConsoleAccountType = z.infer<typeof consoleAccountTypeSchema>;
export type ConsoleRole = z.infer<typeof consoleRoleSchema>;
