import type { Report } from '@repo/entities/report';
import { addDays, daysBetween, formatBusinessDate } from '@repo/shared/lib';
import { isReportRangeValid, type BusinessRange } from './report-table';

type Column = Report['columns'][number];
export interface OverviewMetric {
  column: Column;
  value: number | null;
}
const definitions: Readonly<
  Record<string, { metrics: readonly string[]; chart: string; label: string; temporal?: boolean }>
> = {
  'revenue-daily': { metrics: ['revenue', 'room', 'service'], chart: 'revenue', label: 'period', temporal: true },
  'revenue-monthly': { metrics: ['revenue', 'room', 'service'], chart: 'revenue', label: 'period', temporal: true },
  occupancy: { metrics: ['occupancy', 'adr', 'revpar'], chart: 'occupancy', label: 'date', temporal: true },
  'by-room-type': { metrics: ['revenue', 'nights'], chart: 'revenue', label: 'roomType' },
  'by-source': { metrics: ['revenue', 'bookings', 'vat'], chart: 'revenue', label: 'source' },
  services: { metrics: ['revenue', 'qty'], chart: 'revenue', label: 'item' },
  inventory: { metrics: ['value'], chart: 'value', label: 'item' },
  guests: { metrics: ['revenue', 'stays', 'nights'], chart: 'revenue', label: 'guest' },
  debts: { metrics: [], chart: 'remaining', label: 'party' },
  'cash-shifts': { metrics: ['variance'], chart: 'variance', label: 'date' },
  vouchers: { metrics: ['uses', 'discount'], chart: 'discount', label: 'code' },
  tax: { metrics: ['baseAmount', 'vatAmount', 'total'], chart: 'total', label: 'invoiceNo' },
};
const numeric = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** Read server aggregates verbatim, especially ratios and deduplicated origins. Never add tax rates or average daily ratios. */
export function reportOverview(report: Report) {
  const definition = definitions[report.key];
  if (!definition || !report.rows.length) return null;
  const column = report.columns.find((item) => item.key === definition.chart);
  const labelColumn = report.columns.find((item) => item.key === definition.label);
  if (!column || !labelColumn) return null;
  const metrics = definition.metrics.flatMap((key): OverviewMetric[] => {
    const metric = report.columns.find((item) => item.key === key);
    return metric ? [{ column: metric, value: numeric(report.totals[key]) }] : [];
  });
  const points = report.rows.map((row, index) => ({ key: String(index), row, value: numeric(row[column.key]) }));
  // Category ranking is a preview, not an aggregation; all rows remain in the details table.
  const ranked = [...points].sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
  const largest = ranked[0];
  const peak = largest?.value !== null && largest?.value !== undefined && largest.value > 0 ? largest : null;
  const peakTies = peak ? points.filter((item) => item.value === peak.value).length : 0;
  const breakdown = ['revenue-daily', 'revenue-monthly'].includes(report.key)
    ? ['room', 'service', 'surcharge', 'discount', 'adjustment', 'fees'].flatMap((key): OverviewMetric[] => {
        const item = report.columns.find((candidate) => candidate.key === key);
        const value = numeric(report.totals[key]);
        // Discount is a deduction in the authoritative revenue formula, not a positive contribution.
        return item && value !== null
          ? [{ column: item, value: key === 'discount' && value !== 0 ? -value : value }]
          : [];
      })
    : [];
  return {
    metrics,
    column,
    labelColumn,
    temporal: !!definition.temporal,
    points: definition.temporal ? points : ranked.slice(0, 8),
    peak,
    peakTies,
    breakdown,
    truncated: !definition.temporal && points.length > 8,
    hasValues: points.some((point) => point.value !== null),
    allZero: points.every((point) => point.value === 0),
  };
}

/**
 * A label read inside a sentence ("So sánh theo tiền phòng"): its first letter in lower case, unless the label opens
 * with an abbreviation ("VAT trên doanh thu"), which stays as written.
 */
export function lowerLead(text: string, locale: string): string {
  return /^[\p{Lu}]{2,}/u.test(text) ? text : text.charAt(0).toLocaleLowerCase(locale) + text.slice(1);
}

/** A same-length adjacent window, including leap days; it is not a calendar-month or year comparison. */
export function previousReportRange(key: string | undefined, range: BusinessRange): BusinessRange | null {
  if (!key || !['revenue-daily', 'revenue-monthly', 'occupancy'].includes(key) || !isReportRangeValid(range))
    return null;
  const length = daysBetween(range.start, range.end) + 1;
  return { start: addDays(range.start, -length), end: addDays(range.start, -1) };
}

/** Compare authoritative aggregates only. Unknown totals, stale windows and empty reports never become zeros. */
export function reportComparison(current: Report, previous: Report | undefined) {
  const expected = previousReportRange(current.key, { start: current.from, end: current.to });
  if (
    !expected ||
    !previous ||
    previous.key !== current.key ||
    previous.from !== expected.start ||
    previous.to !== expected.end ||
    !current.rows.length ||
    !previous.rows.length
  )
    return null;
  const deltas = new Map<string, number>();
  for (const metric of reportOverview(current)?.metrics ?? []) {
    const before = numeric(previous.totals[metric.column.key]);
    if (metric.value !== null && before !== null) deltas.set(metric.column.key, metric.value - before);
  }
  return deltas.size ? { range: expected, deltas } : null;
}

/** Short calendar ticks avoid colliding at the final point; full dates remain in chart titles/details. */
export function reportAxisLabel(value: unknown, locale: string): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatBusinessDate(value, locale, false);
  if (/^\d{4}-\d{2}$/.test(value)) return `${value.slice(5)}/${value.slice(0, 4)}`;
  return undefined;
}
