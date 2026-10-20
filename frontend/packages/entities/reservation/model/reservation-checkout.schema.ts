import { z } from 'zod';

// Source: ReservationCheckoutResponse.kt, CheckoutChatResponse.kt and GuestCheckoutResponse in BookingResponses.kt.
const instant = z.iso.datetime({ offset: true });
export const reservationCheckoutStateSchema = z.enum([
  'INSPECTION_PENDING',
  'REVIEW_REQUIRED',
  'PAYMENT_REQUIRED',
  'REFUND_REQUIRED',
  'KEY_RETURN_REQUIRED',
  'CHECKED_OUT',
]);
export const reservationCheckoutSchema = z.object({
  reservationId: z.string().min(1),
  state: reservationCheckoutStateSchema,
  // Null for a stay an external PMS keeps the money of (T11).
  folioId: z.string().min(1).nullable(),
  balance: z.number().int().safe().nullable(),
  inspectionTaskId: z.string().nullable(),
});
export const reservationCheckoutChatSchema = z.object({
  channelId: z.string().min(1),
  receptionist: z.object({ id: z.string(), name: z.string() }),
  readOnly: z.boolean(),
});
export const reservationCheckoutProgressSchema = z.object({
  initiatedAt: instant,
  triggerSource: z.enum(['GUEST', 'RECEPTION']),
  progress: z
    .object({
      scope: z.literal('ROOM'),
      inspectionRequired: z.boolean(),
      inspectionCompletedAt: instant.nullable(),
      chargesRecordedAt: instant.nullable(),
      invoicePrintedAt: instant.nullable(),
      keyReturnedAt: instant.nullable(),
      finalizedAt: instant.nullable(),
    })
    .nullable(),
  chat: reservationCheckoutChatSchema.nullable(),
});
export type ReservationCheckout = z.infer<typeof reservationCheckoutSchema>;
export type ReservationCheckoutState = z.infer<typeof reservationCheckoutStateSchema>;
export type ReservationCheckoutProgress = z.infer<typeof reservationCheckoutProgressSchema>;
export type ReservationCheckoutChat = z.infer<typeof reservationCheckoutChatSchema>;

/** `OverdueStayResponse` in BookingResponses.kt: the nights slept past the check-out, each at the price of its date, and what the tiers price after them. */
export const reservationOverdueStaySchema = z.object({
  scheduledCheckOut: instant,
  departureAt: instant,
  lateMinutes: z.number().int().nonnegative(),
  lateAmount: z.number().int().nullable(),
  nights: z.array(z.object({ date: z.string(), amount: z.number().int().nullable() })).min(1),
});
export const reservationCheckoutPreviewSchema = reservationCheckoutSchema.extend({
  state: z.enum(['NOT_STARTED', ...reservationCheckoutStateSchema.options]),
  inspectionRequired: z.boolean(),
  inspectionCompletedAt: instant.nullable(),
  reviewNote: z.string().nullable(),
  reviewedAt: instant.nullable(),
  reviewVersion: z.number().int().safe().nonnegative(),
  policyCode: z.string().nullable(),
  policyParams: z.record(z.string(), z.unknown()),
  triggerSource: z.enum(['GUEST', 'RECEPTION']).nullish(),
  /** Absent while the stay is on time or its checkout has not reached the fee step. */
  overdue: reservationOverdueStaySchema.nullish(),
  /** Whether this room's departure settles its account: the booking's last room, which the desk checks out as the booking. */
  mustSettle: z.boolean(),
});
export type ReservationCheckoutPreview = z.infer<typeof reservationCheckoutPreviewSchema>;
