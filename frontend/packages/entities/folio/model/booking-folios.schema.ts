import { z } from 'zod';
import { folioSchema } from './folio.schema';

// Source: billing/adapter/inbound/web/response/ReservationFolioResponses.kt.
/** How a booking of several rooms pays: one account, one per room, or the stays together and each room its services. */
export const folioPaymentModeSchema = z.enum(['SHARED_ALL', 'SEPARATE', 'SHARED_STAY']);
export const folioMoneyKindSchema = z.enum(['STAY', 'SERVICE']);
export const folioRoomSchema = z.object({
  reservationId: z.string(),
  kinds: z.array(folioMoneyKindSchema),
});
/** One folio with the rooms it covers and which of each room's money it carries. */
export const folioAccountSchema = z.object({
  folio: folioSchema,
  rooms: z.array(folioRoomSchema),
});
/** Every live folio of a booking, or only those covering one stay; `mode` ignores rooms that were given up. */
export const bookingFoliosSchema = z.object({
  mode: folioPaymentModeSchema,
  folios: z.array(folioAccountSchema),
});

export type FolioPaymentMode = z.infer<typeof folioPaymentModeSchema>;
export type FolioMoneyKind = z.infer<typeof folioMoneyKindSchema>;
export type FolioAccount = z.infer<typeof folioAccountSchema>;
export type BookingFolios = z.infer<typeof bookingFoliosSchema>;
