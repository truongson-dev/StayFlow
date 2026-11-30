import { z } from 'zod';

// Source: property/adapter/inbound/web/request/RoomRequest.kt and domain/model/Room.kt.
const nonblank = z.string().refine((value) => value.trim().length > 0, 'Must not be blank');
export const roomInputSchema = z.object({
  code: nonblank,
  name: nonblank.nullable().default(null),
  roomTypeId: nonblank,
  floorId: nonblank,
  roomStatusId: nonblank,
});
export type RoomInput = z.input<typeof roomInputSchema>;
