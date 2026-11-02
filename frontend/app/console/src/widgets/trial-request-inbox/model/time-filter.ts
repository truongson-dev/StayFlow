import { z } from 'zod';
import { addDays, zonedDayStart } from '@repo/shared/lib';
import type { TrialRequestStatus } from '@repo/entities/trial-request';
export const trialStatusOrder: TrialRequestStatus[] = ['OPEN', 'CLAIMED', 'COMPLETED', 'CANCELLED'];
export const timeFilterSchema = z
  .object({
    preset: z.enum(['INHERIT', 'ALL', 'TODAY', 'WEEK', 'MONTH', 'CUSTOM']),
    start: z.iso.date().optional(),
    end: z.iso.date().optional(),
  })
  .refine((v) => v.preset !== 'CUSTOM' || (!!v.start && !!v.end && v.start <= v.end));
export type TimeFilter = z.infer<typeof timeFilterSchema>;
export const trialPreferencesSchema = z.object({
  view: z.enum(['list', 'kanban']),
  common: timeFilterSchema.refine((v) => v.preset !== 'INHERIT'),
  columns: z.object({
    OPEN: timeFilterSchema,
    CLAIMED: timeFilterSchema,
    COMPLETED: timeFilterSchema,
    CANCELLED: timeFilterSchema,
  }),
});
export type TrialPreferences = z.infer<typeof trialPreferencesSchema>;
export const defaultTrialPreferences: TrialPreferences = {
  view: 'list',
  common: { preset: 'MONTH' },
  columns: {
    OPEN: { preset: 'ALL' },
    CLAIMED: { preset: 'ALL' },
    COMPLETED: { preset: 'INHERIT' },
    CANCELLED: { preset: 'INHERIT' },
  },
};
/** Seven calendar days including today; presets follow the reader's local midnight. */
export function trialTimeRange(
  filter: TimeFilter,
  common: TimeFilter,
  today: string,
  timeZone: string,
): { from?: string; to?: string } {
  const value = filter.preset === 'INHERIT' ? common : filter;
  if (value.preset === 'ALL') return {};
  const start =
    value.preset === 'CUSTOM'
      ? value.start!
      : value.preset === 'WEEK'
        ? addDays(today, -6)
        : value.preset === 'MONTH'
          ? today.slice(0, 7) + '-01'
          : today;
  const end =
    value.preset === 'CUSTOM'
      ? value.end!
      : value.preset === 'MONTH'
        ? addDays(addDays(today.slice(0, 7) + '-01', 32).slice(0, 7) + '-01', -1)
        : today;
  return { from: zonedDayStart(start, timeZone), to: zonedDayStart(addDays(end, 1), timeZone) };
}
