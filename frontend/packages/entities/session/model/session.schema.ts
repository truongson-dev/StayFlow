import { z } from 'zod';
import type { components } from './generated-contract';

/** Shared by sign-in and refresh; no credentials are persisted by this entity. */
export const authenticatedSessionSchema = z.object({
  status: z.literal('AUTHENTICATED'),
  accessToken: z.string().min(1),
  refreshToken: z.string().nullable(),
  expiresAt: z.iso.datetime({ offset: true }),
  serverTime: z.iso.datetime({ offset: true }),
  tokenType: z.string().min(1),
}) satisfies z.ZodType<components['schemas']['AuthenticatedSession']>;

export const identitySchema = z.object({
  type: z.string(),
  id: z.string(),
  accommodationId: z.string().nullable(),
  email: z.string().nullable(),
  /** The caller's own display name; Staff always have one, Guests and Agency accounts get null. */
  name: z.string().nullable(),
  /** The caller's own contact phone (Staff profile, Owner account); null otherwise, absent from older servers. */
  phone: z.string().nullish(),
  roleCodes: z.array(z.string()),
  permissionCodes: z.array(z.string()),
  /** Guests only: the hotel holding their own reservation; null for every other subject. */
  accommodationName: z.string().nullable(),
  /** Guests only: their own reservation's room code; null for every other subject. */
  roomCode: z.string().nullable(),
  /** Guests only: StayFlow itself is the PMS of their hotel; null for every other subject, absent from older servers. */
  nativePms: z.boolean().nullish(),
  /** Human sessions only: when this sign-in happened (token refreshes keep it); null for Guests. */
  signedInAt: z.iso.datetime({ offset: true }).nullish(),
}) satisfies z.ZodType<components['schemas']['Identity']>;

/**
 * What a create response adds when an Owner, Staff, Agency or Agency member account is made: whether the email already
 * signed in to StayFlow, so the account joined that login. Features extend their created entity with its shape.
 */
export const createdAccountLoginSchema = z.object({
  usesExistingLogin: z.boolean().optional(),
}) satisfies z.ZodType<components['schemas']['CreatedAccountLogin']>;
