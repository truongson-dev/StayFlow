import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  bookingKeys,
  bookingPath,
  checkoutChargeLinesSchema,
  checkoutChatKeys,
  checkoutStateSchema,
} from '@repo/entities/booking';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { folioKeys } from '@repo/entities/folio';
import { propertyKeys } from '@repo/entities/property';
import { reservationKeys } from '@repo/entities/reservation';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

/**
 * Contract 03 §5 checkout workflow (`booking.stay.check_out`):
 *
 * ```text
 * initiate ─► [inspection: sent and done, or skipped] ─► charges ─► invoice-printed ─► (pay until balance ≤ 0)
 *                                                       ─► key-returned ─► finalize
 * ```
 *
 * Whether the rooms are inspected is the desk's choice, never a policy: `inspection-requested` sends every room still
 * not inspected to housekeeping (one task per room), `inspection-skipped` goes on to the fees without (it also withdraws
 * a sent inspection still open). Both start the workflow when it has not started, carry no body and never repeat a first
 * choice. `charges` without a choice counts as skipping.
 *
 * Every step answers the checkout state. `applyLateSurcharge` confirms the quoted late surcharge after
 * BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED (`params.amount`, absent without `billing.folio.read`, which waiving takes;
 * backend decision I9). `confirmEarlyDeparture` accepts the re-pricing of a departure before the booked check-out after
 * BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED (B30: the unused nights leave the room charge; `params.roomTotal` and
 * `adjustedRoomTotal` absent without `billing.folio.read`). `key-returned` settles the departure again (a night slept
 * after the charges, negative `nights`) and takes the same confirmation; a balance it leaves due keeps the key waiting.
 *
 * `cancel` (B73) undoes a checkout before key return, and the guests' own-room requests: the booking stays in house as
 * booked, open inspections are withdrawn, the late surcharges and the early-departure re-pricing go, recorded extras
 * stay on the folio. A returned key answers `409 BOOKING_INVALID_STATE` with `params.reason = KEY_RETURNED`.
 * Refunds remain available before finalization. A finalized checkout answers `409 BOOKING_INVALID_STATE` with `params.reason`
 * `CHECKOUT_FINALIZED`; a repeat changes nothing. With `bookingRoomId` (sent as a query parameter) only that room's
 * request and its open inspection go; once the booking checkout started it answers `params.reason`
 * `CHECKOUT_STARTED`, since that checkout covers every room.
 */
export const checkOutStayInputSchema = z.discriminatedUnion('step', [
  z.object({
    bookingId: z.string().min(1),
    step: z.literal('inspection-accepted'),
    note: z.string().trim().min(1).max(500).optional(),
  }),
  z.object({ bookingId: z.string().min(1), step: z.literal('initiate') }),
  z.object({ bookingId: z.string().min(1), step: z.literal('inspection-requested') }),
  z.object({ bookingId: z.string().min(1), step: z.literal('inspection-skipped') }),
  z.object({
    bookingId: z.string().min(1),
    step: z.literal('charges'),
    lines: checkoutChargeLinesSchema,
    applyLateSurcharge: z.boolean().optional(),
    confirmEarlyDeparture: z.boolean().optional(),
  }),
  z.object({ bookingId: z.string().min(1), step: z.literal('invoice-printed') }),
  /**
   * B30, CO-08: the key settles the departure again; `confirmEarlyDeparture` accepts a night slept after the charges,
   * `applyLateSurcharge` answers a late surcharge quoted otherwise than at the charges.
   */
  z.object({
    bookingId: z.string().min(1),
    step: z.literal('key-returned'),
    confirmEarlyDeparture: z.boolean().optional(),
    applyLateSurcharge: z.boolean().optional(),
  }),
  z.object({ bookingId: z.string().min(1), step: z.literal('finalize') }),
  /** `bookingRoomId` cancels only that room's guest checkout request; without it the booking's checkout. */
  z.object({ bookingId: z.string().min(1), step: z.literal('cancel'), bookingRoomId: z.string().min(1).optional() }),
]);
export type CheckOutStayInput = z.infer<typeof checkOutStayInputSchema>;
export type CheckoutStep = CheckOutStayInput['step'];

export interface CheckOutStayDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

export function checkOutStayMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: CheckOutStayDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: CheckOutStayInput) => {
      const parsed = checkOutStayInputSchema.parse(input);
      const body =
        parsed.step === 'charges'
          ? {
              lines: parsed.lines,
              ...(parsed.applyLateSurcharge === undefined ? {} : { applyLateSurcharge: parsed.applyLateSurcharge }),
              ...(parsed.confirmEarlyDeparture === undefined
                ? {}
                : { confirmEarlyDeparture: parsed.confirmEarlyDeparture }),
            }
          : parsed.step === 'key-returned' &&
              (parsed.confirmEarlyDeparture !== undefined || parsed.applyLateSurcharge !== undefined)
            ? {
                ...(parsed.confirmEarlyDeparture === undefined
                  ? {}
                  : { confirmEarlyDeparture: parsed.confirmEarlyDeparture }),
                ...(parsed.applyLateSurcharge === undefined ? {} : { applyLateSurcharge: parsed.applyLateSurcharge }),
              }
            : undefined;
      return unwrapApiResult(
        await client.request(
          bookingPath(accommodationId, `/bookings/${encodeURIComponent(parsed.bookingId)}/checkout/${parsed.step}`),
          checkoutStateSchema,
          {
            method: 'POST',
            cache: 'no-store',
            ...(body ? { json: body } : {}),
            ...(parsed.step === 'inspection-accepted' && parsed.note ? { query: { note: parsed.note } } : {}),
            ...(parsed.step === 'cancel' && parsed.bookingRoomId
              ? { query: { bookingRoomId: parsed.bookingRoomId } }
              : {}),
          },
        ),
      );
    },
    onError: async (_error, input) => {
      if (input.step === 'inspection-accepted')
        await queryClient.invalidateQueries({
          queryKey: checkoutChatKeys.booking(sessionScope, accommodationId, input.bookingId),
        });
    },
    onSuccess: async (state, input) => {
      queryClient.setQueryData(bookingKeys.checkout(sessionScope, accommodationId, input.bookingId), state);
      const finalized = input.step === 'finalize';
      // The desk lists and the tape chart show who is leaving; starting or cancelling a checkout changes that.
      const listed =
        finalized ||
        input.step === 'initiate' ||
        input.step === 'inspection-requested' ||
        input.step === 'inspection-skipped' ||
        input.step === 'cancel';
      await Promise.all([
        ...(input.step === 'inspection-accepted'
          ? [
              queryClient.invalidateQueries({
                queryKey: checkoutChatKeys.booking(sessionScope, accommodationId, input.bookingId),
              }),
            ]
          : []),
        queryClient.invalidateQueries({ queryKey: bookingKeys.detail(sessionScope, accommodationId, input.bookingId) }),
        queryClient.invalidateQueries({ queryKey: folioKeys.all(sessionScope, accommodationId) }),
        ...(listed
          ? [
              queryClient.invalidateQueries({ queryKey: bookingKeys.lists(sessionScope, accommodationId) }),
              queryClient.invalidateQueries({ queryKey: bookingKeys.tapeCharts(sessionScope, accommodationId) }),
              queryClient.invalidateQueries({ queryKey: bookingKeys.unassignedRooms(sessionScope, accommodationId) }),
            ]
          : []),
        ...(finalized
          ? [
              queryClient.invalidateQueries({ queryKey: propertyKeys.roomLists(sessionScope, accommodationId) }),
              queryClient.invalidateQueries({ queryKey: reservationKeys.roomStays(sessionScope, accommodationId) }),
              queryClient.invalidateQueries({ queryKey: cashShiftKeys.current(sessionScope, accommodationId) }),
            ]
          : []),
      ]);
    },
  });
}

export {
  awaitsManagerRefund,
  checkoutStage,
  guestRequestedCheckout,
  recordedChargeDecision,
  recordedChargeLines,
  type CheckoutStage,
} from './model/checkout-stage';
export {
  bookingCheckoutChargesFieldErrors,
  bookingCheckoutFieldOrder,
  bookingCheckoutKeyFieldErrors,
  type BookingCheckoutField,
} from './model/field-errors';
