import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  bookerInputSchema,
  bookingDetailSchema,
  bookingKeys,
  bookingPath,
  bookingSourceSchema,
  ratePlanSchema,
} from '@repo/entities/booking';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

// Source: booking/adapter/inbound/web/request/BookingRequestDeserializers.kt (CreateBookingRequest).
export const createBookingInputSchema = z
  .object({
    checkIn: z.iso.datetime({ offset: true }),
    checkOut: z.iso.datetime({ offset: true }),
    source: bookingSourceSchema.optional(),
    bookingForOther: z.boolean().optional(),
    stayingGuestId: z.string().trim().min(1).optional(),
    stayingGuest: z
      .object({
        fullName: z.string().trim().min(1).max(120),
        phone: z.string().trim().min(1).max(20).optional(),
        email: z.string().trim().min(1).max(254).optional(),
      })
      .optional(),
    rooms: z
      .array(
        z.object({
          roomTypeId: z.string().min(1),
          roomId: z.string().min(1).optional(),
          ratePlan: ratePlanSchema.optional(),
        }),
      )
      .min(1),
    voucherCode: z.string().trim().min(1).optional(),
    status: z.enum(['HOLD', 'CONFIRMED']).optional(),
    note: z.string().trim().min(1).max(500).optional(),
  })
  .and(bookerInputSchema)
  .refine(
    (value) =>
      value.bookingForOther
        ? !!value.stayingGuestId !== !!value.stayingGuest
        : !value.stayingGuestId && !value.stayingGuest,
    {
      message: 'Choose exactly one intended guest when booking for another person',
      path: ['stayingGuest'],
    },
  )
  .refine((value) => Date.parse(value.checkOut) > Date.parse(value.checkIn), {
    message: 'Check-out must be after check-in',
    path: ['checkOut'],
    params: { reason: 'CHECK_OUT_MUST_BE_AFTER_CHECK_IN' },
  });
export type CreateBookingInput = z.infer<typeof createBookingInputSchema>;

export interface CreateBookingDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

export function createBookingMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: CreateBookingDependencies) {
  return mutationOptions({
    retry: false,
    // [idempotencyKey] is required and made once per user intent, so a double submit replays one booking.
    mutationFn: async ({ idempotencyKey, ...input }: CreateBookingInput & { idempotencyKey: string }) =>
      unwrapApiResult(
        await client.request(bookingPath(accommodationId, '/bookings'), bookingDetailSchema, {
          method: 'POST',
          headers: { 'Idempotency-Key': z.string().min(1).max(200).parse(idempotencyKey) },
          json: createBookingInputSchema.parse(input),
        }),
      ),
    onSuccess: async (booking) => {
      queryClient.setQueryData(bookingKeys.detail(sessionScope, accommodationId, booking.id), booking);
      await queryClient.invalidateQueries({ queryKey: bookingKeys.all(sessionScope, accommodationId) });
    },
  });
}
export {
  applyVoucherFieldErrors,
  bookingStayProblem,
  createBookingFieldErrors,
  createBookingFieldOrder,
  type CreateBookingField,
} from './model/field-errors';
