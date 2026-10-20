import { z } from 'zod';

/** The emailed confirmation code of a suspension: exactly six digits. */
export const availabilityCodeSchema = z.string().regex(/^[0-9]{6}$/);
