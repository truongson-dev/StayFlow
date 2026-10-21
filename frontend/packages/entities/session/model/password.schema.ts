import { z } from 'zod';

/** Account creation and password changes; existing credentials remain valid at sign-in. */
export const newPasswordSchema = z.string().min(6).max(128).regex(/\p{L}/u).regex(/[0-9]/);
