import type { CashBucket, CashUnit, HeatmapMonth } from '@repo/entities/report';
import type { MetricPoint } from '@di/ui/metric-chart.web';
import type { GroupedBarGroup } from '@di/ui/grouped-bar-chart.web';
import type { HeatmapRow } from '@di/ui/heatmap.web';
import { formatBusinessMonth, formatZonedDate, zonedTime } from '@repo/shared/lib';
import type { AnalyticsShare } from '@repo/entities/report';
import { shareLabel, type AnalyticsFormat, type ShareKind } from './analytics-copy';

/** Monday first, as the backend's weekday cells are. */
export const weekdayHeads = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

/** A set of shares as bars on a 0 to 100 scale; the value is the whole-number percent the backend computed. */
export function sharePoints(
  kind: ShareKind,
  shares: readonly AnalyticsShare[],
  format: AnalyticsFormat,
): MetricPoint[] {
  return shares.map((share) => ({ key: share.key, label: shareLabel(kind, share, format), value: share.percent }));
}

const minuteMs = 60_000;

/**
 * One group per bar of the cash chart, in the hotel's time zone. The label under a bar is its hour (`18:00`), its day
 * (`05/10`) or the number of its week; the hover text names what the bar covers and its amounts. A week's last day is
 * the minute before its end, so a week cut at the range's end names the last day inside it.
 */
export function bucketGroups(
  unit: CashUnit,
  buckets: readonly CashBucket[],
  { t, intl, money }: AnalyticsFormat,
  names: { income: string; expense: string },
  timeZone: string,
): GroupedBarGroup[] {
  const date = (instant: string | number) => formatZonedDate(instant, intl, timeZone, false);
  const span = (bucket: CashBucket) => {
    switch (unit) {
      case 'HOUR':
        return `${date(bucket.from)} ${zonedTime(bucket.from, timeZone)} – ${zonedTime(bucket.until, timeZone)}`;
      case 'DAY':
        return date(bucket.from);
      case 'WEEK':
        return `${date(bucket.from)} – ${date(Date.parse(bucket.until) - minuteMs)}`;
    }
  };
  const label = (bucket: CashBucket, index: number) => {
    switch (unit) {
      case 'HOUR':
        return zonedTime(bucket.from, timeZone);
      case 'DAY':
        return date(bucket.from);
      case 'WEEK':
        return String(index + 1);
    }
  };
  return buckets.map((bucket, index) => ({
    key: bucket.from,
    label: label(bucket, index),
    detail: t(
      '{0}: {1} {2}, {3} {4}',
      span(bucket),
      names.income.toLocaleLowerCase(intl),
      money(bucket.income),
      names.expense.toLocaleLowerCase(intl),
      money(bucket.expense),
    ),
    values: { income: bucket.income, expense: bucket.expense },
  }));
}

/** What the cash chart is called and what one bar stands for, by the unit the backend chose for the range. */
export function cashChartCopy(unit: CashUnit, t: AnalyticsFormat['t']) {
  switch (unit) {
    case 'HOUR':
      return { title: t('Tiền vào và tiền ra theo giờ'), meta: t('Mỗi cột là một giờ') };
    case 'DAY':
      return { title: t('Tiền vào và tiền ra theo ngày'), meta: t('Mỗi cột là một ngày') };
    case 'WEEK':
      return { title: t('Tiền vào và tiền ra theo tuần'), meta: t('Mỗi cột là một tuần') };
  }
}

/** Months as rows, Monday to Sunday as columns; the year is in the row label so a period across new year stays clear. */
export function heatmapRows(months: readonly HeatmapMonth[], { intl }: AnalyticsFormat): HeatmapRow[] {
  return months.map((month) => ({
    key: month.month,
    label: formatBusinessMonth(`${month.month}-01`, intl),
    cells: month.cells,
  }));
}
