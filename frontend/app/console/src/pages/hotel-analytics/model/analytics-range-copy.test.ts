import { describe, expect, it } from 'vitest';
import type { AnalyticsPeriod, AnalyticsRange } from '@repo/entities/report';
import { previousSpanText, rangeTriggerText, spanText } from './analytics-range-copy';

const range = (startDate: string, startTime: string, endDate: string, endTime: string): AnalyticsRange => ({
  startDate,
  startTime,
  endDate,
  endTime,
});
const days = range('2026-11-01', '00:00', '2026-11-10', '23:59');
const zone = 'Asia/Ho_Chi_Minh';
const period = (previousFrom: string, previousTo: string, to: string): AnalyticsPeriod => ({
  from: '2026-10-31T17:00:00Z',
  to,
  previousFrom,
  previousTo,
});

describe('analytics range copy', () => {
  it('shows both ends in full on the trigger, with times only where they count', () => {
    expect(rangeTriggerText(days, 'vi', true)).toBe('01/11/2026 00:00 → 10/11/2026 23:59');
    expect(rangeTriggerText(days, 'vi', false)).toBe('01/11/2026 → 10/11/2026');
  });

  it('words a span of whole days as dates alone, and as one date for a single day', () => {
    expect(spanText(range('2026-10-22', '00:00', '2026-10-31', '23:59'), days.endDate, 'vi')).toBe('22/10 – 31/10');
    expect(spanText(range('2026-10-31', '00:00', '2026-10-31', '23:59'), '2026-11-01', 'vi')).toBe('31/10');
  });

  it('adds the times when the span was not cut at midnight and the day end', () => {
    expect(spanText(range('2026-11-01', '05:59', '2026-11-01', '17:59'), '2026-11-02', 'vi')).toBe(
      '01/11 05:59 – 01/11 17:59',
    );
  });

  it('adds the year when the span starts in an earlier year than the range ends', () => {
    expect(spanText(range('2025-12-20', '00:00', '2025-12-31', '23:59'), '2026-01-12', 'vi')).toBe(
      '20/12/2025 – 31/12/2025',
    );
  });

  it('reads the comparison span from the response instants in the hotel zone', () => {
    // Ten whole days before 01/11 as the backend answers them, 17:00Z being midnight in the hotel.
    expect(
      previousSpanText(period('2026-10-21T17:00:00Z', '2026-10-31T16:59:00Z', '2026-11-10T16:59:00Z'), zone, 'vi'),
    ).toBe('22/10 – 31/10');
    // A range picked by the hour: the twelve hours and a minute before 18:00 end at 17:59.
    expect(
      previousSpanText(period('2026-11-01T05:59:00Z', '2026-11-01T17:59:00Z', '2026-11-02T06:00:00Z'), 'UTC', 'vi'),
    ).toBe('01/11 05:59 – 01/11 17:59');
  });
});
