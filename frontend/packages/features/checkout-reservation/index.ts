import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { bookingKeys } from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import { propertyKeys } from '@repo/entities/property';
import { reservationKeys, reservationPath, reservationCheckoutSchema } from '@repo/entities/reservation';
import { taskKeys } from '@repo/entities/task';
import { staffKeys } from '@repo/entities/staff';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { checkoutChargeLinesSchema } from '@repo/entities/booking';
export const checkoutReservationInputSchema = z
  .object({
    reservationId: z.string().min(1),
    keyReturned: z.boolean().optional(),
    applyLateSurcharge: z.boolean().optional(),
    confirmEarlyDeparture: z.boolean().optional(),
    reviewNote: z.string().trim().min(1).max(500).optional(),
    expectedReviewVersion: z.number().int().safe().nonnegative().optional(),
    // Absent means preserve posted extras; [] explicitly clears them.
    extras: checkoutChargeLinesSchema.optional(),
  })
  .strict();
export type CheckoutReservationInput = z.infer<typeof checkoutReservationInputSchema>;
export const cancelReservationCheckoutInputSchema = z.object({ reservationId: z.string().min(1) }).strict();
export type CancelReservationCheckoutInput = z.infer<typeof cancelReservationCheckoutInputSchema>;
/**
 * The desk's choice on the stay's room inspection (never a policy): `requested` sends the room to housekeeping (the task
 * is created now), `skipped` goes on to the fees and withdraws a sent inspection still open. Both start the checkout when
 * it has not started and never repeat a first choice.
 */
export const reservationCheckoutInspectionInputSchema = z
  .object({ reservationId: z.string().min(1), choice: z.enum(['requested', 'skipped']) })
  .strict();
export type ReservationCheckoutInspectionInput = z.infer<typeof reservationCheckoutInspectionInputSchema>;
export interface CheckoutReservationDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** Everything a departure step may change on the desk: the stay and its folio, rooms, bookings, tasks and activity. */
async function refreshDeparture(d: CheckoutReservationDependencies) {
  await Promise.all([
    d.queryClient.invalidateQueries({ queryKey: reservationKeys.scope(d.sessionScope, d.accommodationId) }),
    d.queryClient.invalidateQueries({ queryKey: folioKeys.all(d.sessionScope, d.accommodationId) }),
    d.queryClient.invalidateQueries({ queryKey: propertyKeys.roomLists(d.sessionScope, d.accommodationId) }),
    d.queryClient.invalidateQueries({ queryKey: bookingKeys.all(d.sessionScope, d.accommodationId) }),
    d.queryClient.invalidateQueries({ queryKey: taskKeys.scope(d.sessionScope, d.accommodationId) }),
    d.queryClient.invalidateQueries({ queryKey: staffKeys.activities(d.sessionScope, d.accommodationId) }),
  ]);
}

/** Every response is the actual next server step. Permission-hidden balance remains null. */
export function checkoutReservationMutationOptions(d: CheckoutReservationDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: CheckoutReservationInput) => {
      const { reservationId, ...body } = checkoutReservationInputSchema.parse(input);
      return unwrapApiResult(
        await d.client.request(
          reservationPath(d.accommodationId, `/${encodeURIComponent(reservationId)}/checkout`),
          reservationCheckoutSchema,
          { method: 'POST', cache: 'no-store', json: body },
        ),
      );
    },
    onSettled: () => refreshDeparture(d),
  });
}

/** Bodyless (mobile POSTs carry none); the answer is the stay's checkout state, started by the first choice. */
export function reservationCheckoutInspectionMutationOptions(d: CheckoutReservationDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: ReservationCheckoutInspectionInput) => {
      const { reservationId, choice } = reservationCheckoutInspectionInputSchema.parse(input);
      return unwrapApiResult(
        await d.client.request(
          reservationPath(d.accommodationId, `/${encodeURIComponent(reservationId)}/checkout/inspection-${choice}`),
          reservationCheckoutSchema,
          { method: 'POST', cache: 'no-store' },
        ),
      );
    },
    onSettled: () => refreshDeparture(d),
  });
}
/**
 * Tells the server the desk printed this stay's checkout invoice (bodyless; mobile POSTs carry none). Nothing is stored
 * and the checkout does not wait for it: the process log observes the print.
 */
export function reservationCheckoutInvoicePrintedMutationOptions(d: CheckoutReservationDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: CancelReservationCheckoutInput) => {
      const { reservationId } = cancelReservationCheckoutInputSchema.parse(input);
      return unwrapApiResult(
        await d.client.requestVoid(
          reservationPath(d.accommodationId, `/${encodeURIComponent(reservationId)}/checkout/invoice-printed`),
          { method: 'POST', cache: 'no-store' },
        ),
      );
    },
  });
}
export function cancelReservationCheckoutMutationOptions(d: CheckoutReservationDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: CancelReservationCheckoutInput) => {
      const { reservationId } = cancelReservationCheckoutInputSchema.parse(input);
      return unwrapApiResult(
        await d.client.requestVoid(
          reservationPath(d.accommodationId, `/${encodeURIComponent(reservationId)}/checkout/cancel`),
          { method: 'POST', cache: 'no-store' },
        ),
      );
    },
    onSettled: () => refreshDeparture(d),
  });
}

export { reservationCheckoutExtrasDraft } from './model/checkout-extras';
export {
  checkoutReservationFieldErrors,
  checkoutReservationFieldOrder,
  type CheckoutReservationField,
} from './model/field-errors';
