import { z } from 'zod';

export const extendReservationInputSchema = z
  .object({ reservationId: z.string().min(1), checkOut: z.iso.datetime({ offset: true }) })
  .strict();
export type ExtendReservationInput = z.infer<typeof extendReservationInputSchema>;
