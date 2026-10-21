import { z } from 'zod';
import { MAX_SEASON_DELTA_PCT, MIN_SEASON_DELTA_PCT } from '@repo/entities/pricing';

// Source: pricing/adapter/inbound/web/request/PricingRequests.kt (Create/UpdateSeasonRequest) and
// pricing/domain/model/SeasonalPriceRule.kt (name 2–120, toDate ≥ fromDate, deltaPct −90..500).
export const seasonInputSchema = z
  .object({
    name: z
      .string()
      .transform((value) => value.trim())
      .pipe(z.string().min(2).max(120)),
    /** Null applies the season to every room type. */
    roomTypeId: z.string().min(1).nullable(),
    fromDate: z.iso.date(),
    toDate: z.iso.date(),
    deltaPct: z.number().int().min(MIN_SEASON_DELTA_PCT).max(MAX_SEASON_DELTA_PCT),
    isActive: z.boolean(),
  })
  .refine((season) => season.toDate >= season.fromDate, { path: ['toDate'], message: 'toDate before fromDate' });
export type SeasonInput = z.input<typeof seasonInputSchema>;
