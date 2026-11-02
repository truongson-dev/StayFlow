import type { DateTimeRange, DateTimeRangePreset } from '@di/ui';
import { presetRange, type AnalyticsPreset, type AnalyticsRange } from '@repo/entities/report';

/** The range the picker edits is the same four values under the picker's own names. */
export const toPickerRange = (range: AnalyticsRange): DateTimeRange => ({
  start: range.startDate,
  startTime: range.startTime,
  end: range.endDate,
  endTime: range.endTime,
});

export const fromPickerRange = (range: DateTimeRange): AnalyticsRange => ({
  startDate: range.start,
  startTime: range.startTime,
  endDate: range.end,
  endTime: range.endTime,
});

/** The quick choices in the order the page offers them, each as the range it stands for today. */
export const rangePresets = (today: string, t: (key: string) => string): DateTimeRangePreset[] => {
  const labels: ReadonlyArray<readonly [AnalyticsPreset, string]> = [
    ['TODAY', t('Hôm nay')],
    ['LAST_7', t('7 ngày')],
    ['LAST_30', t('30 ngày')],
    ['THIS_MONTH', t('Tháng này')],
    ['LAST_MONTH', t('Tháng trước')],
  ];
  return labels.map(([preset, label]) => ({ key: preset, label, value: toPickerRange(presetRange(preset, today)) }));
};
