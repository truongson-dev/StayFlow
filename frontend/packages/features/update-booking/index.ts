import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  bookingDetailSchema,
  bookingKeys,
  bookingPath,
  bookingSourceSchema,
  ratePlanSchema,
  type BookingDetail,
} from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

// Source: booking/adapter/inbound/web/request/BookingRequestDeserializers.kt (UpdateBookingRequest).
// Omitted fields keep their value; `note: null` clears the note and `voucherCode: null` removes the voucher. When
// `rooms` is sent it is the full list: rows left out are cancelled.
const contactSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(1).max(20).optional(),
  email: z.string().trim().min(1).max(254).optional(),
});

export const updateBookingInputSchema = z
  .object({
    bookingId: z.string().min(1),
    version: z.number().int().nonnegative(),
    confirmationToken: z.string().min(1).optional(),
    bookerGuestId: z.string().trim().min(1).optional(),
    booker: contactSchema.optional(),
    bookingForOther: z.boolean().optional(),
    stayingGuestId: z.string().trim().min(1).optional(),
    stayingGuest: contactSchema.optional(),
    checkIn: z.iso.datetime({ offset: true }).optional(),
    checkOut: z.iso.datetime({ offset: true }).optional(),
    source: bookingSourceSchema.optional(),
    note: z.string().trim().min(1).max(500).nullable().optional(),
    voucherCode: z.string().trim().min(1).nullable().optional(),
    rooms: z
      .array(
        z.object({
          bookingRoomId: z.string().min(1).optional(),
          roomTypeId: z.string().min(1),
          roomId: z.string().min(1).optional(),
          ratePlan: ratePlanSchema.optional(),
        }),
      )
      .min(1)
      .optional(),
  })
  .superRefine((value, context) => {
    if (value.bookerGuestId && value.booker)
      context.addIssue({ code: 'custom', path: ['booker'], message: 'Choose an existing or a new booker, not both' });
    if (value.stayingGuestId && value.stayingGuest)
      context.addIssue({
        code: 'custom',
        path: ['stayingGuest'],
        message: 'Choose an existing or a new staying guest, not both',
      });
    if (value.bookingForOther === false && (value.stayingGuestId || value.stayingGuest))
      context.addIssue({
        code: 'custom',
        path: ['stayingGuest'],
        message: 'A self booking uses the booker as its staying guest',
      });
    if (value.checkIn && value.checkOut && Date.parse(value.checkOut) <= Date.parse(value.checkIn))
      context.addIssue({
        code: 'custom',
        path: ['checkOut'],
        message: 'Check-out must be after check-in',
        params: { reason: 'CHECK_OUT_MUST_BE_AFTER_CHECK_IN' },
      });
  });
export type UpdateBookingInput = z.infer<typeof updateBookingInputSchema>;

/**
 * The edit that removes one PENDING room: `rooms` is the full list, so every other live row is sent unchanged (rows in
 * house or checked out must be, contract 03 §3) and the row left out is cancelled with the policy fee the backend posts.
 * Cancelled and no-show rows are no longer part of the booking's rooms and are not sent.
 */
export function removeBookingRoomInput(booking: BookingDetail, bookingRoomId: string): UpdateBookingInput {
  return {
    bookingId: booking.id,
    version: booking.version,
    rooms: booking.rooms
      .filter((room) => room.id !== bookingRoomId && room.status !== 'CANCELLED' && room.status !== 'NO_SHOW')
      .map((room) => ({
        bookingRoomId: room.id,
        roomTypeId: room.roomTypeId,
        ...(room.roomId ? { roomId: room.roomId } : {}),
        ratePlan: room.ratePlan,
      })),
  };
}

export interface UpdateBookingDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

export function updateBookingMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: UpdateBookingDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: UpdateBookingInput) => {
      const { bookingId, ...body } = updateBookingInputSchema.parse(input);
      return unwrapApiResult(
        await client.request(
          bookingPath(accommodationId, `/bookings/${encodeURIComponent(bookingId)}`),
          bookingDetailSchema,
          {
            method: 'PATCH',
            json: body,
          },
        ),
      );
    },
    onSuccess: async (booking) => {
      queryClient.setQueryData(bookingKeys.detail(sessionScope, accommodationId, booking.id), booking);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: bookingKeys.all(sessionScope, accommodationId) }),
        // Repricing replaces the folio's room lines.
        queryClient.invalidateQueries({ queryKey: folioKeys.all(sessionScope, accommodationId) }),
      ]);
    },
  });
}

/** Server-calculated quote for the complete folio, including existing non-room charges and net paid money. */
export const bookingEditPreviewSchema = z.object({
  version: z.number().int().nonnegative(),
  currentTotal: z.number().int(),
  proposedTotal: z.number().int(),
  paid: z.number().int(),
  balance: z.number().int(),
  vat: z.number().int(),
  confirmationToken: z.string().min(1),
});
export type BookingEditPreview = z.infer<typeof bookingEditPreviewSchema>;

/** Preview is side-effect free: it neither updates cache nor creates Guest profiles or payment records. */
export function previewBookingUpdateMutationOptions({ client, accommodationId }: UpdateBookingDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: UpdateBookingInput) => {
      const parsed = updateBookingInputSchema.parse(input);
      const body = { ...parsed };
      delete body.confirmationToken;
      // Identifiers live in the path, never in the backend request body.
      const { bookingId, ...draft } = body;
      return unwrapApiResult(
        await client.request(
          bookingPath(accommodationId, `/bookings/${encodeURIComponent(bookingId)}/preview-update`),
          bookingEditPreviewSchema,
          { method: 'POST', json: draft },
        ),
      );
    },
  });
}
