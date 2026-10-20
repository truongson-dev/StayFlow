import { z } from 'zod';

/** ReservationResponses.kt: transport Instants remain ISO strings; no model mapping is needed. */
export const reservationSchema = z.object({
  id: z.string(),
  code: z.string().regex(/^[A-Z0-9]{8}$/),
  roomId: z.string(),
  startsAt: z.iso.datetime({ offset: true }).nullable().optional(),
  expiresAt: z.iso.datetime({ offset: true }),
});

export type Reservation = z.infer<typeof reservationSchema>;

/** Short-lived guest credential; never persist it in query state or device storage. */
export const reservationQrSchema = z.object({
  accessToken: z.string(),
  expiresAt: z.iso.datetime({ offset: true }),
  guestUrl: z.string(),
  reservationId: z.string().min(1),
});
export type ReservationQr = z.infer<typeof reservationQrSchema>;
export const registeredReservationSchema = z.object({
  reservation: reservationSchema,
  guestCredential: reservationQrSchema,
});
export type RegisteredReservation = z.infer<typeof registeredReservationSchema>;
