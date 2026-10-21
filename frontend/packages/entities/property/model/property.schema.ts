import { z } from 'zod';
import { EXTERNAL_PMS_PROFILE_ID, NATIVE_PMS_PROFILE_ID } from '../lib/pms-mode';

// Source: property/adapter/inbound/web/response/*.kt. ISO Instants stay strings.
const instant = z.iso.datetime({ offset: true });
const timestamps = { createdAt: instant, updatedAt: instant };
const catalog = {
  id: z.string(),
  accommodationId: z.string(),
  code: z.string(),
  name: z.string(),
  isActive: z.boolean(),
  ...timestamps,
};
// The Owner's registered contact (AccommodationOwnerResponse): an Agency or Admin client list carries it, and
// `GET .../{id}/owner` gives it to whoever administers the hotel (its Owner, its manager) only.
export const accommodationOwnerSchema = z.object({
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  active: z.boolean(),
});
export type AccommodationOwner = z.infer<typeof accommodationOwnerSchema>;
export const accommodationSchema = z.object({
  id: z.string(),
  ownerId: z.string(),
  agencyId: z.string().nullable().optional(),
  name: z.string(),
  code: z.string(),
  type: z.string(),
  address: z.string().nullable(),
  hotline: z.string().nullable(),
  email: z.string().nullable(),
  status: z.enum(['active', 'suspended']),
  deletedAt: instant.nullable(),
  // IANA zone the business day and stay times are computed in (AccommodationResponse.timeZone).
  timeZone: z.string(),
  // The PMS the accommodation runs; NATIVE_PMS_PROFILE_ID (the default) means StayFlow itself (see lib/pms-mode.ts).
  pmsProfileId: z.enum([NATIVE_PMS_PROFILE_ID, EXTERNAL_PMS_PROFILE_ID]),
  owner: accommodationOwnerSchema.nullable().optional(),
  ...timestamps,
});
export const floorSchema = z.object({ ...catalog, sortOrder: z.number().int() });
export const roomTypeSchema = z.object({
  ...catalog,
  standardAdult: z.number().int(),
  standardChildren: z.number().int(),
  maxAdult: z.number().int(),
  maxChildren: z.number().int(),
});
export const roomStatusSchema = z.object({
  ...catalog,
  description: z.string().nullable(),
  sortOrder: z.number().int(),
});
export const roomSchema = z.object({
  ...catalog,
  name: z.string().nullable(),
  roomTypeId: z.string(),
  floorId: z.string(),
  roomStatusId: z.string(),
});
export function propertyPageSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    page: z.number().int().nonnegative(),
    size: z.number().int().positive(),
    hasNext: z.boolean(),
  });
}
/** What one PMS catalog import changed (`/pms-sync/hotel-info`, `/room-types`, `/rooms`). */
export const pmsSyncCountsSchema = z.object({
  created: z.number().int(),
  updated: z.number().int(),
  unchanged: z.number().int(),
});
export type PmsSyncCounts = z.infer<typeof pmsSyncCountsSchema>;
/** Hotel details read from a PMS; an absent field is not changed. */
export type PmsHotelInput = { address?: string };
/** A PMS room type, matched to the catalog by code, else name. */
export type PmsRoomTypeInput = {
  code?: string;
  name: string;
  standardAdult: number;
  standardChildren: number;
  maxAdult: number;
  maxChildren: number;
};
/** A PMS room; `type` is a room type's code or name, `floor` a floor label (the first floor when absent). */
export type PmsRoomInput = { code?: string; name: string; type: string; floor?: string };
/** The currency a PMS showed its prices in at a catalog import; StayFlow keeps prices in VND only. */
export const pmsCatalogCurrencySchema = z.enum(['VND', 'OTHER', 'UNKNOWN']);
export type PmsCatalogCurrency = z.infer<typeof pmsCatalogCurrencySchema>;
/**
 * The hotel's last whole catalog import from its PMS (`/pms-sync/status`), by whichever device made it, and the currency
 * the PMS showed then; both null before the first.
 */
export const pmsSyncStatusSchema = z.object({
  syncedAt: instant.nullable(),
  currency: pmsCatalogCurrencySchema.nullable(),
});
export type PmsSyncStatus = z.infer<typeof pmsSyncStatusSchema>;
export type Accommodation = z.infer<typeof accommodationSchema>;
export type Floor = z.infer<typeof floorSchema>;
export type RoomType = z.infer<typeof roomTypeSchema>;
export type RoomStatus = z.infer<typeof roomStatusSchema>;
export type Room = z.infer<typeof roomSchema>;
export interface PropertyPageInput {
  page?: number;
  size?: number;
}
export interface PropertyCatalogInput extends PropertyPageInput {
  active?: boolean;
  includeInactive?: boolean;
}
