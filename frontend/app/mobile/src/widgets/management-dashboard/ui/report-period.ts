import { addDays } from '@repo/shared/lib';

export type ReportPeriodPreset = 'today' | 'yesterday' | 'last7' | 'last30' | 'thisMonth' | 'lastMonth' | 'custom';

export interface ReportPeriodSelection {
  mode: 'day' | 'range';
  range: { start: string; end: string };
  preset?: ReportPeriodPreset;
}

export function presetRange(today: string, preset: Exclude<ReportPeriodPreset, 'custom'>) {
  const thisMonthStart = `${today.slice(0, 7)}-01`;
  const previousMonthEnd = addDays(thisMonthStart, -1);
  switch (preset) {
    case 'today':
      return { start: today, end: today };
    case 'yesterday': {
      const day = addDays(today, -1);
      return { start: day, end: day };
    }
    case 'last7':
      return { start: addDays(today, -6), end: today };
    case 'last30':
      return { start: addDays(today, -29), end: today };
    case 'thisMonth':
      return { start: thisMonthStart, end: today };
    case 'lastMonth':
      return { start: `${previousMonthEnd.slice(0, 7)}-01`, end: previousMonthEnd };
  }
}

export function inferredPreset(today: string, selection: ReportPeriodSelection): ReportPeriodPreset {
  if (selection.preset) return selection.preset;
  const matching = (['today', 'yesterday', 'last7', 'last30', 'thisMonth', 'lastMonth'] as const).find((preset) => {
    const range = presetRange(today, preset);
    return range.start === selection.range.start && range.end === selection.range.end;
  });
  return matching ?? 'custom';
}
