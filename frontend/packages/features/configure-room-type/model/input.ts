import { z } from 'zod';

// Source: property/adapter/inbound/web/request/RoomTypeRequest.kt and domain/model/RoomType.kt.
const nonblank = z.string().refine((value) => value.trim().length > 0, 'Must not be blank');
const integer = z.number().int().min(-2147483648).max(2147483647);
export const roomTypeInputSchema = z
  .object({
    code: nonblank,
    name: nonblank,
    standardAdult: integer.nonnegative(),
    standardChildren: integer.nonnegative(),
    maxAdult: integer.nonnegative(),
    maxChildren: integer.nonnegative(),
  })
  .refine((value) => value.maxAdult >= value.standardAdult, {
    path: ['maxAdult'],
    message: 'Maximum adults must cover standard adults',
  })
  .refine((value) => value.maxChildren >= value.standardChildren, {
    path: ['maxChildren'],
    message: 'Maximum children must cover standard children',
  });
export type RoomTypeInput = z.input<typeof roomTypeInputSchema>;
