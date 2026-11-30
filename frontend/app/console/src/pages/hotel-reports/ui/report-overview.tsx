import { Bed, Info, ListChecks, Wallet } from '@di/ui';
import { ChartCard, StatCard } from '@di/ui/desktop.web';
import { MetricChart } from '@di/ui/metric-chart.web';
import type { Report } from '@repo/entities/report';
import { formatBusinessDate, formatBusinessMonth } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { numberHelp } from '@/shared/lib';
import { lowerLead, reportAxisLabel, reportComparison, reportOverview } from '../model/report-overview';
import { reportColumnHelp } from '../model/report-help';
import { formatReportCell, reportColumnLabel } from '../model/report-table';
import styles from './hotel-reports.module.css';

/** How each ratio is made, worded as on Tổng quan. */
const metricHints: Readonly<Record<string, string>> = {
  occupancy: 'Phòng-đêm đã bán / phòng-đêm sẵn có',
  adr: 'Tiền phòng qua đêm / phòng-đêm đã bán',
  revpar: 'Tiền phòng qua đêm / phòng-đêm sẵn có',
};

/** Presentation adapter: only real report rows and server totals feed the shared charts. */
export function ReportOverview({ report, previousReport }: { report: Report; previousReport?: Report }) {
  const { t, intl } = useConsoleText();
  const overview = reportOverview(report);
  if (!overview) return null;
  const comparison = reportComparison(report, previousReport);
  const dates = {
    day: (value: string) => formatBusinessDate(value, intl),
    month: (value: string) => formatBusinessMonth(value, intl),
  };
  const format = (column: Report['columns'][number], value: number | string | null | undefined) =>
    formatReportCell(column.key, column.kind, value, intl, t, dates);
  const metricLabel = (column: Report['columns'][number]) => t(reportColumnLabel(report.key, column));
  const label = (row: Report['rows'][number]) => {
    const name = format(overview.labelColumn, row[overview.labelColumn.key]);
    return report.key === 'debts' ? `${row.kind === 'AR' ? t('Phải thu') : t('Phải trả')} · ${name}` : name;
  };
  const compact = (column: Report['columns'][number], value: number) =>
    column.kind === 'money'
      ? new Intl.NumberFormat(intl, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
      : format(column, value);
  const unit =
    overview.column.kind === 'money'
      ? t('Đơn vị: đồng')
      : overview.column.kind === 'percent'
        ? t('Đơn vị: %')
        : undefined;
  const title = overview.temporal
    ? report.key === 'occupancy'
      ? t('Xu hướng công suất phòng')
      : t('Xu hướng doanh thu')
    : t('So sánh theo {0}', lowerLead(metricLabel(overview.column), intl));
  const titleHelp = numberHelp(
    overview.temporal ? (report.key === 'occupancy' ? 'trendOccupancy' : 'trendRevenue') : 'ranking',
    t,
  );
  const metricHint = (column: Report['columns'][number]) => {
    const hint = metricHints[column.key];
    const delta = comparison?.deltas.get(column.key);
    if (!hint && delta === undefined) return undefined;
    const signed =
      delta === undefined
        ? undefined
        : (delta > 0 ? '+' : '') +
          (column.kind === 'percent'
            ? new Intl.NumberFormat(intl, { maximumFractionDigits: 1 }).format(delta)
            : format(column, delta));
    return (
      <span className={styles.metricHints}>
        {hint && <span>{t(hint)}</span>}
        {signed !== undefined && (
          <span className={styles.metricDelta}>
            {t('Chênh lệch: {0}', column.kind === 'percent' ? t('{0} điểm phần trăm', signed) : signed)}
          </span>
        )}
      </span>
    );
  };
  return (
    <div className={styles.overview}>
      {comparison && (
        <p className={styles.comparisonPeriod}>
          {t('So với {0} – {1} · cùng số ngày', dates.day(comparison.range.start), dates.day(comparison.range.end))}
        </p>
      )}
      {overview.metrics.length > 0 && (
        <div className={styles.reportMetrics}>
          {overview.metrics.map(({ column, value }, index) => (
            <StatCard
              key={column.key}
              index={index}
              compact
              tone="info"
              icon={
                column.key === 'room' || column.key === 'occupancy' ? (
                  <Bed size={22} color="$primary" />
                ) : column.kind === 'money' ? (
                  <Wallet size={22} color="$primary" />
                ) : (
                  <ListChecks size={22} color="$primary" />
                )
              }
              label={metricLabel(column)}
              value={format(column, value)}
              hint={metricHint(column)}
              help={reportColumnHelp(report.key, column.key, t)}
            />
          ))}
        </div>
      )}
      <div className={overview.breakdown.length ? styles.chartPair : styles.chartSingle}>
        <ChartCard title={title} meta={unit} help={titleHelp}>
          <MetricChart
            label={title}
            mode={overview.temporal ? 'line' : 'bars'}
            points={overview.points.map((point) => ({
              key: point.key,
              label: label(point.row),
              axisLabel: overview.temporal ? reportAxisLabel(point.row[overview.labelColumn.key], intl) : undefined,
              value: point.value,
            }))}
            formatValue={(value) => format(overview.column, value)}
            formatAxis={(value) => compact(overview.column, value)}
            emptyMessage={t('Chưa có số liệu để vẽ biểu đồ.')}
          />
          {overview.truncated && (
            <p className={styles.chartHint}>
              {t('Hiển thị 8 mục có giá trị lớn nhất. Xem đầy đủ trong bảng chi tiết.')}
            </p>
          )}
        </ChartCard>
        {overview.breakdown.length > 0 && (
          <ChartCard title={t('Cơ cấu doanh thu')} meta={t('Đơn vị: đồng')} help={numberHelp('revenueBreakdown', t)}>
            <MetricChart
              label={t('Cơ cấu doanh thu')}
              mode="bars"
              points={overview.breakdown.map(({ column, value }) => ({
                key: column.key,
                label: metricLabel(column),
                value,
              }))}
              formatValue={(value) => format(overview.column, value)}
              formatAxis={(value) => compact(overview.column, value)}
              emptyMessage={t('Chưa có số liệu để vẽ biểu đồ.')}
            />
          </ChartCard>
        )}
      </div>
      <div className={styles.insight}>
        <Info size={17} color="$actionTextThemed" />
        <span>
          {overview.allZero
            ? t('Các mục trong kỳ đều có giá trị bằng 0. Chưa có biến động để so sánh.')
            : !overview.hasValues
              ? t('Số liệu chưa xác định; dấu gạch không có nghĩa là bằng 0.')
              : overview.peak
                ? t(
                    '{0} có {1} cao nhất trong dữ liệu đang xem: {2}.{3}',
                    label(overview.peak.row),
                    lowerLead(metricLabel(overview.column), intl),
                    format(overview.column, overview.peak.value),
                    overview.peakTies > 1 ? ` ${t('Có {0} mục cùng mức này.', overview.peakTies)}` : '',
                  )
                : t('Có giá trị âm hoặc chưa xác định. Xem bảng chi tiết để đối chiếu các khoản điều chỉnh.')}
        </span>
      </div>
    </div>
  );
}
