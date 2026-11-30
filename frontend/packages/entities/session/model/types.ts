import type { z } from 'zod';
import type { authenticatedSessionSchema, identitySchema } from './session.schema';

export type AuthenticatedSession = z.infer<typeof authenticatedSessionSchema>;
export type Identity = z.infer<typeof identitySchema>;

/** Guest credentials have a separate contract and no human auth server-time anchor. */
export type GuestSession = Omit<AuthenticatedSession, 'serverTime'>;
