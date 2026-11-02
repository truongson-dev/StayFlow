import type { TrendPoint } from '@di/ui';
import type { KpiDay } from '@repo/entities/report';
import { formatBusinessDate } from '@repo/shared/lib';

/**
 * One bar per business day: `occupied` is the rooms sold overnight (the OCC numerator, day use apart) and `vacant`
 * the rest of the rooms available that day. Unknown historical capacity omits that sample; it is not zero vacancy. Labels are dd/MM of the business date itself, never shifted by a zone.
 */
export function occupancyTrend(days: readonly KpiDay[], locale: string): TrendPoint[] {
  return days.flatMap((day) =>
    day.available === null
      ? []
      : [
          {
            key: day.date,
            label: formatBusinessDate(day.date, locale, false),
            values: { occupied: day.sold, vacant: Math.max(0, day.available - day.sold) },
          },
        ],
  );
}
