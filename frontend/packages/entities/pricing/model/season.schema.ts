import { z } from 'zod';

// Source: backend/src/main/kotlin/com/diid/stayflow/pricing/adapter/inbound/web/response/PricingResponses.kt
// Bounds: pricing/domain/model/SeasonalPriceRule.kt
export const MIN_SEASON_DELTA_PCT = -90;
export const MAX_SEASON_DELTA_PCT = 500;

/** A date range that moves room prices by `deltaPct` percent; a null room type applies to every type. */
export const seasonSchema = z.object({
  id: z.string(),
  name: z.string(),
  roomTypeId: z.string().nullable(),
  fromDate: z.iso.date(),
  toDate: z.iso.date(),
  deltaPct: z.number().int(),
  isActive: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const seasonPageSchema = z.object({
  items: z.array(seasonSchema),
  page: z.number().int().min(0),
  size: z.number().int().min(1),
  hasNext: z.boolean(),
});

export type Season = z.infer<typeof seasonSchema>;

/**
 * Where a seasonal rule stands on the business date [today] (`YYYY-MM-DD`): switched off, not yet started, running
 * (both bounds inclusive, as `SeasonalPriceRule.appliesTo`) or over. A rule switched on but in the future is not
 * "Đang áp dụng" yet (R6 Low).
 */
export type SeasonState = 'PAUSED' | 'NOT_STARTED' | 'ACTIVE' | 'ENDED';
export function seasonState(season: Pick<Season, 'isActive' | 'fromDate' | 'toDate'>, today: string): SeasonState {
  if (!season.isActive) return 'PAUSED';
  if (today < season.fromDate) return 'NOT_STARTED';
  if (today > season.toDate) return 'ENDED';
  return 'ACTIVE';
}
