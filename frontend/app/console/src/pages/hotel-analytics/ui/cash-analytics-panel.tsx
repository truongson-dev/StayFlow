import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Wallet } from '@di/ui';
import { ChartCard, StatCard } from '@di/ui/desktop.web';
import { GroupedBarChart } from '@di/ui/grouped-bar-chart.web';
import { MetricChart } from '@di/ui/metric-chart.web';
import { cashAnalyticsQueryOptions, type AnalyticsRange, type ReportReadDependencies } from '@repo/entities/report';
import { formatCompactMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import type { AnalyticsFormat } from '../model/analytics-copy';
import { bucketGroups, cashChartCopy, sharePoints } from '../model/analytics-view';
import { previousSpanText } from '../model/analytics-range-copy';
import { AnalyticsBoundary, NoticeRow } from './analytics-parts';
import styles from './hotel-analytics.module.css';

/** Money in and out of the cash book: totals, hour, day or week by week, what money went out for and how guests paid. */
export function CashAnalyticsPanel({
  deps,
  range,
  timeZone,
  format,
}: {
  deps: ReportReadDependencies;
  range: AnalyticsRange;
  timeZone: string;
  format: AnalyticsFormat;
}) {
  const { t } = useConsoleText();
  const query = useQuery(cashAnalyticsQueryOptions(deps, range, timeZone));
  const percent = (value: number) => `${value}%`;
  const empty = t('Chưa có dữ liệu');
  return (
    <AnalyticsBoundary
      query={query}
      caption={(data) => t('So với {0}', previousSpanText(data.period, timeZone, format.intl))}
      failed={t('Chưa tải được phân tích dòng tiền.')}
      notEnough={() => t('Khoảng thời gian ngắn, chưa đủ dữ liệu để nhận xét tăng giảm.')}
    >
      {(data) => {
        const chart = cashChartCopy(data.unit, t);
        return (
          <>
            <NoticeRow
              notices={data.notices}
              format={format}
              previous={previousSpanText(data.period, timeZone, format.intl)}
            />
            <div className={styles.stats}>
              <StatCard
                index={0}
                tone="success"
                icon={<ArrowDown size={22} />}
                label={t('Tiền vào')}
                value={format.money(data.income)}
              />
              <StatCard
                index={1}
                tone="danger"
                icon={<ArrowUp size={22} />}
                label={t('Tiền ra')}
                value={format.money(data.expense)}
              />
              <StatCard
                index={2}
                icon={<Wallet size={22} />}
                label={t('Còn lại')}
                value={format.money(data.income - data.expense)}
                hint={t('Tiền vào trừ tiền ra')}
              />
            </div>
            <ChartCard title={chart.title} meta={chart.meta}>
              <GroupedBarChart
                label={chart.title}
                series={[
                  { key: 'income', label: t('Tiền vào') },
                  { key: 'expense', label: t('Tiền ra') },
                ]}
                groups={bucketGroups(
                  data.unit,
                  data.buckets,
                  format,
                  { income: t('Tiền vào'), expense: t('Tiền ra') },
                  timeZone,
                )}
                formatValue={format.money}
                formatAxis={(value) => formatCompactMoney(value, format.intl)}
                emptyMessage={empty}
              />
            </ChartCard>
            <div className={styles.grid}>
              <ChartCard title={t('Tiền ra cho việc gì')}>
                <MetricChart
                  label={t('Tiền ra cho việc gì')}
                  mode="bars"
                  scaleMax={100}
                  points={sharePoints('expense', data.expenses, format)}
                  formatValue={percent}
                  emptyMessage={empty}
                />
              </ChartCard>
              <ChartCard title={t('Khách trả bằng gì')}>
                <MetricChart
                  label={t('Khách trả bằng gì')}
                  mode="bars"
                  scaleMax={100}
                  points={sharePoints('method', data.methods, format)}
                  formatValue={percent}
                  emptyMessage={empty}
                />
              </ChartCard>
            </div>
          </>
        );
      }}
    </AnalyticsBoundary>
  );
}
