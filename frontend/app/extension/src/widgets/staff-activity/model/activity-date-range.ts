import { addDays, zonedDate, zonedDayStart } from '@repo/shared/lib';

export type ActivityDateRange = { from?: string; until?: string };
export const activityDatePresets = ['today', 'yesterday', 'week', 'all'] as const;
export type ActivityDatePreset = (typeof activityDatePresets)[number];

/** Hotel calendar days, like every time on the screen, so a desk in another zone still reads the hotel's day. */
export function activityPresetRange(preset: ActivityDatePreset, timeZone: string, now = new Date()): ActivityDateRange {
  if (preset === 'all') return {};
  const today = zonedDate(now, timeZone);
  const first = preset === 'yesterday' ? addDays(today, -1) : preset === 'week' ? addDays(today, -6) : today;
  const last = preset === 'yesterday' ? addDays(today, -1) : today;
  return { from: zonedDayStart(first, timeZone), until: zonedDayStart(addDays(last, 1), timeZone) };
}

export function activityCustomRange(from: string, until: string, timeZone: string): ActivityDateRange | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return;
  if (from > until) return;
  return { from: zonedDayStart(from, timeZone), until: zonedDayStart(addDays(until, 1), timeZone) };
}
