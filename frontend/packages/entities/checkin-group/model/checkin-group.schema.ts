import { z } from 'zod';

/**
 * Guest self-declared check-in group, public PWA side.
 * Source: backend `guest/adapter/inbound/web/response/GuestResponses.kt` and `guest/domain/model/CheckinGroup.kt`.
 */
export const checkinGroupStatusSchema = z.enum(['SUBMITTED', 'USED', 'EXPIRED']);
/** Stable StayFlow codes, not government form identifiers. Legacy purposes remain readable. */
export const currentStayPurposes = [
  'leisure',
  'business',
  'study',
  'visiting',
  'conference',
  'visiting_relatives',
  'charity',
  'international_organization',
  'marriage',
  'consulate',
  'aid',
  'embassy',
  'settlement',
  'marketing',
  'journalism',
  'commerce',
  'visa_extension',
  'other',
  'medical_treatment',
  'employment',
] as const;
export const stayPurposeSchema = z.enum([...currentStayPurposes, 'tour_group', 'family_event']);
export const roomPreferenceSchema = z.enum(['standard', 'superior', 'deluxe', 'family', 'suite']);
export const otaSourceSchema = z.enum([
  'booking_com',
  'agoda',
  'traveloka',
  'ivivu',
  'vntrip',
  'expedia',
  'airbnb',
  'trip_com',
  'mytour',
  'klook',
  'gotadi',
  'other',
  'not_online',
]);
export const genderSchema = z.enum(['female', 'male', 'other']);
export const identityRoleSchema = z.enum(['REPRESENTATIVE', 'MEMBER']);
export const ageGroupSchema = z.enum(['ADULT', 'CHILD']);
/** Six-character group code, also the only personal-data-free content of the group QR. */
export const checkinGroupCodeSchema = z.string().regex(/^[A-Z0-9]{6}$/);

const isoDate = z.iso.date();
const instant = z.iso.datetime({ offset: true });

/** Decrypted personal data; null once purged. Kept in memory only, never in browser storage. */
export const declaredPersonSchema = z.object({
  fullName: z.string(),
  dateOfBirth: isoDate,
  documentType: z.string().nullable(),
  documentNumber: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  address: z.string(),
  relation: z.string().nullable(),
  stayPurpose: stayPurposeSchema.nullish(),
  stayPurposeDetail: z.string().nullish(),
});

/** The guest's own view carries no internal booking or guest ids (decision G5). */
export const declaredIdentitySchema = z.object({
  id: z.string(),
  checkinGroupId: z.string().nullable(),
  role: identityRoleSchema,
  ageGroup: ageGroupSchema,
  gender: genderSchema.nullable(),
  birthYear: z.number().int().nullable(),
  nationality: z.string().nullable(),
  purged: z.boolean(),
  purgeAfter: instant.nullable(),
  person: declaredPersonSchema.nullable(),
});

export const checkinGroupSchema = z.object({
  id: z.string(),
  code: checkinGroupCodeSchema,
  checkInDate: isoDate,
  checkOutDate: isoDate,
  purpose: stayPurposeSchema,
  roomPreference: roomPreferenceSchema.nullable(),
  preferredRoomTypeId: z.string().nullable().optional(),
  preferredRoomTypeName: z.string().nullable().optional(),
  otaSource: otaSourceSchema.nullable(),
  status: checkinGroupStatusSchema,
  expiresAt: instant,
  /** Representative first, then members in declaration order. */
  people: z.array(declaredIdentitySchema),
});

/** `groupToken` is returned once; the caller hands it to its runtime and never caches it as query data. */
export const createdCheckinGroupSchema = z.object({
  groupId: z.string(),
  code: checkinGroupCodeSchema,
  groupToken: z.string().min(1).max(128),
});

export type CheckinGroupStatus = z.infer<typeof checkinGroupStatusSchema>;
export type StayPurpose = z.infer<typeof stayPurposeSchema>;
export type RoomPreference = z.infer<typeof roomPreferenceSchema>;
export type OtaSource = z.infer<typeof otaSourceSchema>;
export type Gender = z.infer<typeof genderSchema>;
export type DeclaredPerson = z.infer<typeof declaredPersonSchema>;
export type DeclaredIdentity = z.infer<typeof declaredIdentitySchema>;
export type CheckinGroup = z.infer<typeof checkinGroupSchema>;
export type CreatedCheckinGroup = z.infer<typeof createdCheckinGroupSchema>;

/** QR content for reception: `{accommodationId, code}` only, never personal data (contract 01 §6). */
export function checkinGroupQrPayload(accommodationId: string, code: string) {
  return JSON.stringify({ accommodationId, code: checkinGroupCodeSchema.parse(code) });
}
