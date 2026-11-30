import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  bookerInputSchema,
  bookingDetailSchema,
  bookingKeys,
  bookingPath,
  ratePlanSchema,
} from '@repo/entities/booking';
import { guestKeys } from '@repo/entities/guest';
import { propertyKeys } from '@repo/entities/property';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

// Source: booking/adapter/inbound/web/request/BookingRequestDeserializers.kt (WalkInRequest). The stay starts now;
// rooms must be READY; the backend makes it CONFIRMED, source WALKIN. `ratePlan` prices every room (DAY when absent).
export const createWalkInInputSchema = z
  .object({
    checkOut: z.iso.datetime({ offset: true }),
    rooms: z.array(z.object({ roomId: z.string().min(1) })).min(1),
    note: z.string().trim().min(1).max(500).optional(),
    ratePlan: ratePlanSchema.optional(),
  })
  .and(bookerInputSchema);
export type CreateWalkInInput = z.infer<typeof createWalkInInputSchema>;

export interface CreateWalkInDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

export function createWalkInMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: CreateWalkInDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: CreateWalkInInput) =>
      unwrapApiResult(
        await client.request(bookingPath(accommodationId, '/bookings/walk-in'), bookingDetailSchema, {
          method: 'POST',
          json: createWalkInInputSchema.parse(input),
        }),
      ),
    onSuccess: async (booking) => {
      queryClient.setQueryData(bookingKeys.detail(sessionScope, accommodationId, booking.id), booking);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: bookingKeys.all(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: propertyKeys.roomLists(sessionScope, accommodationId) }),
      ]);
    },
  });
}

/** Submitted rooms always contain guests; draft room picks never call the server. */
export const receiveWalkInInputSchema = z
  .object({
    checkOut: z.iso.datetime({ offset: true }),
    checkinGroupCode: z.string().min(1),
    rooms: z
      .array(
        z.object({ roomId: z.string().min(1), people: z.array(z.object({ identityId: z.string().min(1) })).min(1) }),
      )
      .min(1),
    note: z.string().trim().max(500).optional(),
    /** CI-06: how every room of the walk-in is priced, DAY when absent. */
    ratePlan: ratePlanSchema.optional(),
    /** Answers 409 `BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED` (B34) as on a booking's check-in. */
    applyEarlySurcharge: z.boolean().optional(),
    /** The declared person the booker is (one of `rooms[].people`): their stay uses the booker's guest profile. */
    bookerIdentityId: z.string().min(1).optional(),
  })
  .and(bookerInputSchema)
  .refine((value) => {
    const people = value.rooms.flatMap((room) => room.people.map((person) => person.identityId));
    return (
      new Set(people).size === people.length &&
      new Set(value.rooms.map((room) => room.roomId)).size === value.rooms.length
    );
  }, 'A room or guest cannot be assigned twice');
export type ReceiveWalkInInput = z.infer<typeof receiveWalkInInputSchema>;
export function receiveWalkInMutationOptions(d: CreateWalkInDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: ReceiveWalkInInput) =>
      unwrapApiResult(
        await d.client.request(bookingPath(d.accommodationId, '/bookings/walk-in/check-in'), bookingDetailSchema, {
          method: 'POST',
          json: receiveWalkInInputSchema.parse(input),
          cache: 'no-store',
        }),
      ),
    onSettled: async () => {
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: bookingKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: propertyKeys.roomLists(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: guestKeys.all(d.sessionScope, d.accommodationId) }),
      ]);
    },
  });
}
