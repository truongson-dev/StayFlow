import { daysBetween, type FieldErrors } from '@repo/shared/lib';

/** The export's only refusable value: its business-day range. */
export const exportReportFieldOrder = ['range'] as const;
export type ExportReportField = (typeof exportReportFieldOrder)[number];

/** Problems of an export request; `rangeValid` is the report page's range rule (1–366 days, start not after end). */
export function exportReportFieldErrors(rangeValid: boolean): FieldErrors<ExportReportField> {
  return rangeValid
    ? {}
    : { range: { key: 'Khoảng ngày không hợp lệ: tối đa 366 ngày và ngày bắt đầu không sau ngày kết thúc.' } };
}

/**
 * Problems of a report period (Mobile dashboard): business days `start`–`end`, inclusive, ending no later than
 * `today` and spanning at most 366 days.
 */
export function reportPeriodFieldErrors(range: { start: string; end: string }, today: string): FieldErrors<'range'> {
  const { start, end } = range;
  return start <= end && end <= today && daysBetween(start, end) < 366
    ? {}
    : { range: { key: 'Chọn tối đa 366 ngày, không vượt quá hôm nay.' } };
}
