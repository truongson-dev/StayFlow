import { z } from 'zod';

// Source: guest/adapter/inbound/web/response/GuestResponses.kt and guest/domain/model (Guest.kt GuestSource,
// GuestIdentity, CheckinGroup): the guest directory and profile, and a pre-declared check-in group by code.
const instant = z.iso.datetime({ offset: true });

export const guestSourceSchema = z.enum([
  'DIRECT',
  'WALKIN',
  'ZALO',
  'FB',
  'AGODA',
  'BOOKING_COM',
  'WEBSITE',
  'OTA_OTHER',
]);

/** Row of the guest directory (`GuestListItemResponse`). */
export const guestListItemSchema = z.object({
  id: z.string(),
  code: z.string(),
  fullName: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  nationality: z.string().nullable(),
  source: guestSourceSchema,
  tags: z.array(z.string()),
  isActive: z.boolean(),
  /** The guest's personal data was deleted by retention (backend `Guest.erased`); screens show the shared erased label. */
  erased: z.boolean(),
  /** The guest asked for erasure while a booking was open: the data is overwritten, not deleted yet (`Guest.anonymised`). */
  anonymised: z.boolean(),
});
/** One guest profile (`GuestResponse`): the directory row plus the private note and timestamps. */
export const guestSchema = guestListItemSchema.extend({
  note: z.string().nullable(),
  createdAt: instant,
  updatedAt: instant,
});
export const guestPageSchema = z.object({
  items: z.array(guestListItemSchema),
  page: z.number().int().nonnegative(),
  size: z.number().int().positive(),
  hasNext: z.boolean(),
});

export const genderSchema = z.enum(['female', 'male', 'other']);
export const guestAgeGroupSchema = z.enum(['ADULT', 'CHILD']);
export const personSchema = z.object({
  fullName: z.string(),
  /** Null once the guest asked for erasure while a booking was open: the date is not replaced by a fake one. */
  dateOfBirth: z.iso.date().nullable(),
  documentType: z.string().nullable(),
  documentNumber: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  address: z.string(),
  relation: z.string().nullable(),
  stayPurpose: z.string().nullish(),
  stayPurposeDetail: z.string().nullish(),
});
/** A declared person; `person` is null once the identity is purged. */
export const identitySchema = z.object({
  id: z.string(),
  guestId: z.string().nullable(),
  checkinGroupId: z.string().nullable(),
  bookingId: z.string().nullable(),
  reservationId: z.string().nullable(),
  role: z.enum(['REPRESENTATIVE', 'MEMBER']),
  ageGroup: guestAgeGroupSchema,
  gender: genderSchema.nullable(),
  birthYear: z.number().int().nullable(),
  nationality: z.string().nullable(),
  purged: z.boolean(),
  /** The person asked for erasure while a booking was open: the stored data is overwritten with placeholders. */
  anonymised: z.boolean(),
  purgeAfter: instant.nullable(),
  person: personSchema.nullable(),
});
export const checkinGroupStatusSchema = z.enum(['SUBMITTED', 'USED', 'EXPIRED']);
export const checkinGroupSchema = z.object({
  id: z.string(),
  code: z.string(),
  checkInDate: z.iso.date(),
  checkOutDate: z.iso.date(),
  purpose: z.string(),
  roomPreference: z.string(),
  preferredRoomTypeId: z.string().nullable().optional(),
  preferredRoomTypeName: z.string().nullable().optional(),
  otaSource: z.string().nullable(),
  status: checkinGroupStatusSchema,
  expiresAt: instant,
  people: z.array(identitySchema),
  /** How the group said it pays, when two or more guests declared it (backend `GroupPaymentMode`). */
  paymentMode: z.enum(['SHARED_ALL', 'SEPARATE', 'SHARED_STAY']).nullish(),
});
/** `GET /checkin-groups/{code}`: one submitted declaration. */
export const receptionCheckinGroupSchema = z.object({
  group: checkinGroupSchema,
});

/** `GET /checkin-link`: the public pre-check-in page of the accommodation as URL data; it holds no secret. */
export const checkinLinkSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
});

export type GuestSource = z.infer<typeof guestSourceSchema>;
export type GuestListItem = z.infer<typeof guestListItemSchema>;
export type Guest = z.infer<typeof guestSchema>;
export type GuestPage = z.infer<typeof guestPageSchema>;
export type Gender = z.infer<typeof genderSchema>;
export type Identity = z.infer<typeof identitySchema>;
export type CheckinGroup = z.infer<typeof checkinGroupSchema>;
export type ReceptionCheckinGroup = z.infer<typeof receptionCheckinGroupSchema>;
export type CheckinLink = z.infer<typeof checkinLinkSchema>;

/** Submitted people still available for assignment to a stay. */
export const usableIdentities = (value: ReceptionCheckinGroup, now = Date.now()) =>
  value.group.status === 'SUBMITTED' && Date.parse(value.group.expiresAt) > now
    ? value.group.people.filter(
        (identity) => !identity.purged && identity.person && !identity.bookingId && !identity.reservationId,
      )
    : [];
