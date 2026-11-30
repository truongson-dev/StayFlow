import { z } from 'zod';
import { reservationQrSchema, reservationSchema } from './reservation.schema';

// Source: ManagedReservationResponses.kt. Permission-redacted names/prices stay null, never zero or another person's data.
const amount = z.number().int().safe();
export const managedReservationCheckoutStageSchema = z.enum(['IN_PROGRESS', 'AWAITING_INSPECTION', 'AWAITING_PAYMENT']);
export const managedReservationStatusSchema = z.enum(['IN_HOUSE', 'CHECKED_OUT']);
export const managedReservationSchema = z.object({
  nativePms: z.boolean().optional(),
  timeZone: z.string().min(1).optional(),
  id: z.string().min(1),
  bookingId: z.string().nullable(),
  code: z.string().regex(/^[A-Z0-9]{8}$/),
  status: managedReservationStatusSchema,
  checkoutStage: managedReservationCheckoutStageSchema.nullable().optional(),
  roomId: z.string().min(1),
  roomCode: z.string(),
  roomTypeId: z.string().min(1),
  roomTypeName: z.string(),
  // Null for a stay an external PMS prices (T11).
  ratePlan: z.enum(['HOUR', 'DAY', 'OVERNIGHT']).nullable(),
  checkIn: z.iso.datetime({ offset: true }),
  checkOut: z.iso.datetime({ offset: true }),
  checkedOutAt: z.iso.datetime({ offset: true }).nullable(),
  overdue: z.boolean(),
  occupants: z.array(
    z.object({
      identityId: z.string(),
      guestId: z.string().nullable(),
      ageGroup: z.enum(['ADULT', 'CHILD']),
      isPrimary: z.boolean(),
      fullName: z.string().nullable(),
      /** Deleted by retention or by the guest's own request: shown with the shared erased label, not as a hidden name. */
      erased: z.boolean(),
    }),
  ),
  price: z
    .object({
      baseAmount: amount,
      roomTotal: amount,
      nights: z.array(
        z.object({ date: z.iso.date(), amount, roomId: z.string().nullable(), roomTypeId: z.string().nullable() }),
      ),
    })
    .nullable(),
});
export const managedReservationsSchema = z.object({
  nativePms: z.boolean().optional(),
  timeZone: z.string().min(1).optional(),
  items: z.array(managedReservationSchema),
  offset: z.number().int().nonnegative(),
  limit: z.number().int().min(1).max(500),
  hasNext: z.boolean(),
});
/**
 * Mutation receipt only. The nullable credential can be absent when an idempotent replay refers to an ended stay; the
 * folio is null where an external PMS keeps the stay's money (T11).
 */
export const receivedReservationSchema = z.object({
  reservation: reservationSchema,
  folioId: z.string().min(1).nullable(),
  guestCredential: reservationQrSchema.nullable(),
  idempotent: z.boolean(),
});
export type ManagedReservation = z.infer<typeof managedReservationSchema>;
export type ManagedReservations = z.infer<typeof managedReservationsSchema>;
export type ReceivedReservation = z.infer<typeof receivedReservationSchema>;
