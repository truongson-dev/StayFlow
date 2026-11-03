import { useQuery } from '@tanstack/react-query';
import { DonutChart } from '@di/ui';
import { ChartCard } from '@di/ui/desktop.web';
import { MetricChart } from '@di/ui/metric-chart.web';
import { guestAnalyticsQueryOptions, type AnalyticsRange, type ReportReadDependencies } from '@repo/entities/report';
import { useConsoleText } from '@/shared/i18n';
import { shareLabel, type AnalyticsFormat } from '../model/analytics-copy';
import { sharePoints } from '../model/analytics-view';
import { previousSpanText } from '../model/analytics-range-copy';
import { AnalyticsBoundary, NoticeRow } from './analytics-parts';
import styles from './hotel-analytics.module.css';

/** The first slice is the brand colour, the next ones keep the same order whatever the counts are. */
const genderColors = {
  male: '$primary',
  female: '$operationsTextMutedThemed',
  other: '$desktopTextMuted',
} as const;

/** Who stayed: where guests come from, how old they are, their gender and how they booked. */
export function GuestAnalyticsPanel({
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
  const query = useQuery(guestAnalyticsQueryOptions(deps, range, timeZone));
  const percent = (value: number) => `${value}%`;
  const empty = t('Chưa có dữ liệu');
  return (
    <AnalyticsBoundary
      query={query}
      caption={(data) => t('So với {0}', previousSpanText(data.period, timeZone, format.intl))}
      failed={t('Chưa tải được phân tích khách.')}
      notEnough={(data) =>
        t('Chưa đủ lượt khách đến trong khoảng này để nhận xét. Hiện mới có {0} lượt.', data.bookings)
      }
    >
      {(data) => {
        const genders = data.genders.map((share) => ({
          key: share.key,
          label: shareLabel('gender', share, format),
          value: share.count,
          color: genderColors[share.key as keyof typeof genderColors] ?? genderColors.other,
        }));
        return (
          <>
            <NoticeRow
              notices={data.notices}
              format={format}
              previous={previousSpanText(data.period, timeZone, format.intl)}
            />
            <div className={styles.grid}>
              <ChartCard title={t('Khách đến từ đâu')}>
                <MetricChart
                  label={t('Khách đến từ đâu')}
                  mode="bars"
                  scaleMax={100}
                  points={sharePoints('nationality', data.nationalities, format)}
                  formatValue={percent}
                  emptyMessage={empty}
                />
              </ChartCard>
              <ChartCard title={t('Độ tuổi')}>
                <MetricChart
                  label={t('Độ tuổi')}
                  mode="bars"
                  scaleMax={100}
                  points={sharePoints('age', data.ageBands, format)}
                  formatValue={percent}
                  emptyMessage={empty}
                />
              </ChartCard>
              <ChartCard title={t('Giới tính')}>
                <DonutChart
                  slices={genders}
                  total={genders.reduce((sum, slice) => sum + slice.value, 0)}
                  totalLabel={t('khách')}
                  emptyLabel={empty}
                />
              </ChartCard>
              <ChartCard title={t('Đặt qua đâu')}>
                <MetricChart
                  label={t('Đặt qua đâu')}
                  mode="bars"
                  scaleMax={100}
                  points={sharePoints('source', data.sources, format)}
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
