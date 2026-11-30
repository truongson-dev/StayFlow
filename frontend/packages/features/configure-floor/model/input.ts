import { z } from 'zod';

// Source: property/adapter/inbound/web/request/FloorRequest.kt and domain/model/Floor.kt.
const nonblank = z.string().refine((value) => value.trim().length > 0, 'Must not be blank');
const integer = z.number().int().min(-2147483648).max(2147483647);
export const floorInputSchema = z.object({ code: nonblank, name: nonblank, sortOrder: integer.default(0) });
export type FloorInput = z.input<typeof floorInputSchema>;
