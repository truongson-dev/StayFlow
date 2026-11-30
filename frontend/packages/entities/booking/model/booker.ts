import { z } from 'zod';
import { ApiRequestError, apiErrorCode } from '@repo/shared/api';
import type { BookingDetail } from './booking.schema';

/**
 * The booker of a new booking: an existing guest by id, or a person typed at the desk that booking turns into a guest.
 * Source: booking/adapter/inbound/web/request/BookingRequestDeserializers.kt (`bookerGuestId` | `booker`).
 */
export const bookerInputSchema = z.union([
  z.object({ bookerGuestId: z.string().trim().min(1) }),
  z.object({
    booker: z.object({
      fullName: z.string().trim().min(1).max(120),
      phone: z.string().trim().min(1).max(20).optional(),
      email: z.string().trim().min(1).max(254).optional(),
    }),
  }),
]);
export type BookerInput = z.infer<typeof bookerInputSchema>;

/** The guest whose profile already holds a typed booker's phone under another name. */
export interface TakenBookerPhone {
  guestId: string;
  guestName: string;
}

/**
 * The existing profile a typed booker collided with: 409 `GUEST_PROFILE_PHONE_TAKEN` carries only its id and name
 * (backend/README.md "Guest retention" and error table). Any other error is null.
 */
export function takenBookerPhone(error: unknown): TakenBookerPhone | null {
  if (apiErrorCode(error) !== 'GUEST_PROFILE_PHONE_TAKEN') return null;
  if (!(error instanceof ApiRequestError) || error.error.kind !== 'http') return null;
  const { guestId, guestName, field } = error.error.params ?? {};
  if (field === 'stayingGuest.phone') return null;
  return typeof guestId === 'string' && guestId && typeof guestName === 'string' ? { guestId, guestName } : null;
}

/** The booking's Người lưu trú: the guest named by "Đặt hộ người khác", otherwise the booker. */
export const bookingStayGuest = (booking: Pick<BookingDetail, 'booker' | 'stayingGuest'>) =>
  booking.stayingGuest ?? booking.booker;

type WithoutBooker<T> = Omit<T, 'booker' | 'bookerGuestId'>;

/**
 * The same request with the existing guest as its booker ("Dùng khách này"); the typed person is dropped. It takes a
 * new booking and an edit of a booking alike: both name the booker as `bookerGuestId` or `booker`.
 */
export function withExistingBooker<T extends object>(
  input: T,
  guestId: string,
): WithoutBooker<T> & { bookerGuestId: string } {
  const rest = Object.fromEntries(
    Object.entries(input).filter(([field]) => field !== 'booker' && field !== 'bookerGuestId'),
  );
  return { ...(rest as WithoutBooker<T>), bookerGuestId: guestId };
}

/** The same request with the typed booker kept but without the phone another guest holds. */
export function withoutBookerPhone<T extends BookerInput>(input: T): T {
  if (!('booker' in input)) return input;
  const booker: Record<string, unknown> = { ...input.booker };
  delete booker.phone;
  return { ...input, booker };
}
