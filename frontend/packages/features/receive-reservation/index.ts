import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { bookingKeys } from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import { propertyKeys } from '@repo/entities/property';
import { reservationKeys, reservationPath, receivedReservationSchema } from '@repo/entities/reservation';
import { taskKeys } from '@repo/entities/task';
import { staffKeys } from '@repo/entities/staff';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { ageGroupSchema, ratePlanSchema } from '@repo/entities/booking';
import { genderSchema, vietnamDocumentTypes, stayPurposeSchema } from '@repo/entities/checkin-group';
import { guestKeys } from '@repo/entities/guest';
const optionalText = (max: number) => z.string().trim().min(1).max(max).optional();
export const receiveReservationPersonSchema = z.union([
  z.object({ identityId: z.string().trim().min(1) }).strict(),
  z
    .object({
      fullName: z.string().trim().min(1).max(120),
      dateOfBirth: z.iso.date(),
      gender: genderSchema.optional(),
      nationality: optionalText(2),
      documentType: z.enum(vietnamDocumentTypes).optional(),
      documentNumber: optionalText(32),
      phone: optionalText(20),
      email: optionalText(254),
      address: z.string().trim().min(5).max(300),
      ageGroup: ageGroupSchema,
      stayPurpose: stayPurposeSchema.optional(),
      stayPurposeDetail: optionalText(500),
    })
    .strict(),
]);
export const receiveReservationInputSchema = z
  .object({
    idempotencyKey: z.string().trim().min(1).max(200),
    roomId: z.string().trim().min(1),
    checkOut: z.iso.datetime({ offset: true }),
    ratePlan: ratePlanSchema.optional(),
    people: z.array(receiveReservationPersonSchema).min(1).max(20),
    checkinGroupCode: z.string().trim().min(1).optional(),
    sharedFolioId: z.string().min(1).optional(),
    applyEarlySurcharge: z.boolean().optional(),
  })
  .strict()
  .refine((input) => !input.people.some((person) => 'identityId' in person) || input.checkinGroupCode !== undefined, {
    path: ['checkinGroupCode'],
    message: 'Declared identities require their group code',
  });
export type ReceiveReservationInput = z.infer<typeof receiveReservationInputSchema>;
export type ReceiveReservationPerson = z.infer<typeof receiveReservationPersonSchema>;
export interface ReceiveReservationDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** Keep the returned QR only in the active receipt screen. A retry reuses the same user intent key. */
export function receiveReservationMutationOptions(d: ReceiveReservationDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: ReceiveReservationInput) => {
      const { idempotencyKey, ...body } = receiveReservationInputSchema.parse(input);
      return unwrapApiResult(
        await d.client.request(reservationPath(d.accommodationId, '/walk-in'), receivedReservationSchema, {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Idempotency-Key': idempotencyKey },
          json: body,
        }),
      );
    },
    onSettled: async () => {
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: reservationKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: folioKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: propertyKeys.roomLists(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: bookingKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: guestKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: taskKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: staffKeys.activities(d.sessionScope, d.accommodationId) }),
      ]);
    },
  });
}

/**
 * Reception offers server-available rooms in the hotel's arrival statuses: READY, plus OCCUPIED where an external PMS
 * already checked the guest in (T11). The backend rechecks the complete interval atomically.
 */
export function receiveReservationTargets<T extends { available: boolean; statusCode: string }>(
  availability: readonly T[],
  arrivalStatuses: readonly string[] = ['READY'],
): T[] {
  return availability.filter((room) => room.available && arrivalStatuses.includes(room.statusCode));
}

export {
  receiveReservationFieldErrors,
  receiveReservationFieldOrder,
  type ReceiveReservationField,
} from './model/field-errors';
export { arrivalTerms, arrivalRatePlan, type ArrivalTerms } from './model/arrival-terms';
export { walkInDefaultDeparture, walkInDeparture, type DepartureProblem } from './model/departure';
export { uncertainAdmission } from './model/admission';
