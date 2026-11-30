import { useQuery } from '@tanstack/react-query';
import { quoteQueryOptions } from '@repo/entities/pricing';
import type { HttpClient } from '@repo/shared/api';
import { bookingStayProblem } from '@repo/features/create-booking';
import type { BookingDraft } from './booking-draft';
import { draftStay } from './booking-draft';

/**
 * The price the booking form shows for its rooms, stay and applied voucher. A saved booking passes its id, so the
 * quote does not count that booking's own voucher use. Only the current room/date/code quote may be shown or
 * submitted: a quote still loading or failed is not `loaded`.
 */
export function useBookingQuote({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  draft,
  bookingId,
  active = true,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  draft: BookingDraft;
  bookingId?: string;
  /** Off while the form changes nothing the price depends on: nothing is quoted and nothing is shown. */
  active?: boolean;
}) {
  const { checkIn, checkOut, outOfOrder } = draftStay(draft, timeZone);
  const rooms = draft.rooms.map(({ roomTypeId, ratePlan }) => ({ roomTypeId, ratePlan }));
  const canQuote = active && !!checkIn && !!checkOut && !outOfOrder && rooms.every((room) => !!room.roomTypeId);
  const quote = useQuery({
    ...quoteQueryOptions(client, sessionScope, accommodationId, {
      checkIn,
      checkOut,
      rooms,
      ...(draft.appliedVoucher ? { voucherCode: draft.appliedVoucher } : {}),
      ...(bookingId ? { bookingId } : {}),
    }),
    enabled: canQuote,
  });
  const problem = canQuote ? bookingStayProblem(quote.error) : null;
  return { active, canQuote, quote, problem, loaded: canQuote && quote.isSuccess && !quote.isFetching };
}
export type BookingQuote = ReturnType<typeof useBookingQuote>;
