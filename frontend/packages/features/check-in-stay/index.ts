import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { bookingKeys, bookingPath, checkInResultSchema } from '@repo/entities/booking';
import { groupPaymentModeSchema } from '@repo/entities/checkin-group';
import { folioKeys } from '@repo/entities/folio';
import { guestKeys } from '@repo/entities/guest';
import { propertyKeys } from '@repo/entities/property';
import { reservationKeys } from '@repo/entities/reservation';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

import { checkInPersonSchema } from './model/check-in-person.schema';
export { checkInPersonSchema } from './model/check-in-person.schema';
/**
 * Contract 03 §5 `POST /bookings/{id}/rooms/{bookingRoomId}/check-in` (`booking.stay.check_in`).
 * [roomId] may move the stay to another room of the same type; omitted, the assigned room is kept.
 * [applyEarlySurcharge] answers 409 `BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED` (B34): true posts the early check-in
 * surcharge, false waives it and needs `billing.folio.read`.
 * [paymentMode] is the desk's choice for the group; it beats the declaration, and only the booking's first room
 * check-in uses it.
 * [processCaseId] is the arrival's Process_CheckIn case; the server records the commit's moments on it.
 */
export const checkInStayInputSchema = z.object({
  bookingId: z.string().min(1),
  bookingRoomId: z.string().min(1),
  roomId: z.string().min(1).optional(),
  people: z.array(checkInPersonSchema).min(1),
  checkinGroupCode: z.string().trim().min(1).optional(),
  applyEarlySurcharge: z.boolean().optional(),
  paymentMode: groupPaymentModeSchema.optional(),
  processCaseId: z.string().min(1).optional(),
});
export type CheckInPerson = z.infer<typeof checkInPersonSchema>;
export type CheckInStayInput = z.infer<typeof checkInStayInputSchema>;

export interface CheckInStayDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

export function checkInStayMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: CheckInStayDependencies) {
  return mutationOptions({
    retry: false,
    // The guest credential belongs to the screen that prints it, never to the cache.
    gcTime: 0,
    mutationFn: async (input: CheckInStayInput) => {
      const { bookingId, bookingRoomId, ...body } = checkInStayInputSchema.parse(input);
      return unwrapApiResult(
        await client.request(
          bookingPath(
            accommodationId,
            `/bookings/${encodeURIComponent(bookingId)}/rooms/${encodeURIComponent(bookingRoomId)}/check-in`,
          ),
          checkInResultSchema,
          { method: 'POST', cache: 'no-store', json: body },
        ),
      );
    },
    onSuccess: async ({ booking }) => {
      queryClient.setQueryData(bookingKeys.detail(sessionScope, accommodationId, booking.id), booking);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: guestKeys.all(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: bookingKeys.all(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: folioKeys.detail(sessionScope, accommodationId, booking.id) }),
        queryClient.invalidateQueries({ queryKey: folioKeys.booking(sessionScope, accommodationId, booking.id) }),
        queryClient.invalidateQueries({ queryKey: propertyKeys.roomLists(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: reservationKeys.roomStays(sessionScope, accommodationId) }),
      ]);
    },
  });
}

export {
  groupPaymentFieldOrder,
  useGroupPaymentMode,
  type GroupPaymentFormField,
  type GroupPaymentState,
} from './model/group-payment';
export {
  arrivalRooms,
  declaredBooker,
  arrivalFolders,
  arrivalProgress,
  assignedStays,
  declaredSelection,
  heldRoomReady,
  readyRooms,
} from './group-arrival';
export {
  CHILD_AGE,
  birthDateBounds,
  emptyPerson,
  ageOn,
  DOCUMENT_AGE,
  ageGroupFor,
  documentRequiredAt,
  MAX_OCCUPANTS,
  manualOccupant,
  withNationality,
  personProblems,
  personStarted,
  toCheckInPerson,
  capacityProblem,
  checkInSelection,
  type ManualPerson,
  type Occupant,
  type PersonProblem,
} from './manual-person';

export { walkInDraft } from './group-arrival';
export {
  checkinHandoffFieldErrors,
  checkinHandoffFieldOrder,
  type CheckinHandoffField,
  declaredSelectionGuests,
  declaredStayFieldErrors,
  declaredStayFieldOrder,
  groupCodeFieldErrors,
  groupCodeFieldOrder,
  type DeclaredStayField,
  type GroupCodeField,
} from './model/field-errors';
export { personFieldErrors, personFieldOrder, type PersonField } from './model/person-field-errors';
export {
  addManualEntry,
  changeManualEntry,
  initialManualEntries,
  manualEntriesOccupants,
  manualEntriesStarted,
  promoteManualEntry,
  removeManualEntry,
} from './model/manual-entries';
export { useManualEntries } from './model/use-manual-entries';
export {
  manualCheckInField,
  manualEntryField,
  manualPeopleFieldErrors,
  manualPeopleFieldOrder,
  manualPeopleFieldValues,
  type ManualCheckInField,
  type ManualEntry,
  type ManualEntryField,
} from './model/manual-people-errors';

export { bookedGuestPerson } from './model/booked-guest';
export {
  declaredCheckInPeople,
  sameGuestAnswer,
  sameGuestQuestion,
  type SameGuestAnswer,
  type SameGuestQuestion,
} from './model/same-guest';
export {
  BOOKED_ARRIVAL_MIN_SEARCH,
  BOOKED_ARRIVAL_STATUSES,
  bookedArrivalRooms,
  bookedArrivalSearch,
  bookedArrivals,
} from './model/booked-arrival';
export { manualPersonFields } from './model/manual-person-fields';
