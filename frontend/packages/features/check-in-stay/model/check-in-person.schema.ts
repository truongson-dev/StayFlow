import { z } from 'zod';
import { ageGroupSchema } from '@repo/entities/booking';
import { genderSchema, vietnamDocumentTypes, stayPurposeSchema } from '@repo/entities/checkin-group';

const optionalText = (max: number) => z.string().trim().min(1).max(max).optional();
/**
 * One person of the room: a declared identity of the check-in group, or data typed at the desk. Guest validates the
 * personal fields (GUEST_INVALID_INPUT names `people[i].<field>`); the first person is the primary occupant. A typed
 * person always has a birth date and an address of 5 to 300 characters, as the backend requires (PersonRules).
 * [guestId] is the guest profile of the booking the person is the same as: the typed person it was filled from, or a
 * declared identity the desk confirmed is the booking's guest (`sameGuestQuestion`). Only a check-in of a booking room
 * carries it and the backend refuses a profile that is not one of that booking's.
 */
export const checkInPersonSchema = z.union([
  z.object({ identityId: z.string().min(1), guestId: z.string().min(1).optional() }).strict(),
  z.object({
    fullName: z.string().trim().min(1).max(120),
    dateOfBirth: z.iso.date(),
    gender: genderSchema.optional(),
    nationality: optionalText(2),
    documentType: z.enum(vietnamDocumentTypes).optional(),
    stayPurpose: stayPurposeSchema.optional(),
    stayPurposeDetail: optionalText(500),
    documentNumber: optionalText(32),
    phone: optionalText(20),
    email: optionalText(254),
    guestId: z.string().min(1).optional(),
    address: z.string().trim().min(5).max(300),
    ageGroup: ageGroupSchema,
  }),
]);
