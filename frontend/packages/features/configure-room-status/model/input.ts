import { z } from 'zod';

// Source: property/adapter/inbound/web/request/RoomStatusRequest.kt and domain/model/RoomStatus.kt.
const nonblank = z.string().refine((value) => value.trim().length > 0, 'Must not be blank');
const integer = z.number().int().min(-2147483648).max(2147483647);
export const roomStatusInputSchema = z.object({
  code: nonblank,
  name: nonblank,
  description: z.string().nullable().default(null),
  sortOrder: integer.default(0),
});
export type RoomStatusInput = z.input<typeof roomStatusInputSchema>;
