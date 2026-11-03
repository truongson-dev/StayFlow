import { useQuery } from '@tanstack/react-query';
import { ChartCard } from '@di/ui/desktop.web';
import { Heatmap } from '@di/ui/heatmap.web';
import { MetricChart } from '@di/ui/metric-chart.web';
import { demandAnalyticsQueryOptions, type AnalyticsRange, type ReportReadDependencies } from '@repo/entities/report';
import { useConsoleText } from '@/shared/i18n';
import type { AnalyticsFormat } from '../model/analytics-copy';
import { heatmapRows, sharePoints, weekdayHeads } from '../model/analytics-view';
import { previousSpanText } from '../model/analytics-range-copy';
import { AnalyticsBoundary, NoticeRow } from './analytics-parts';
import styles from './hotel-analytics.module.css';

/** How full the rooms are by weekday and month, how far ahead guests book and which room types sell. */
export function DemandAnalyticsPanel({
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
  const query = useQuery(demandAnalyticsQueryOptions(deps, range, timeZone));
  const percent = (value: number) => `${value}%`;
  const empty = t('Chưa có dữ liệu');
  return (
    <AnalyticsBoundary
      query={query}
      failed={t('Chưa tải được phân tích nhu cầu.')}
      notEnough={(data) =>
        t('Chưa đủ lượt khách đến trong khoảng này để nhận xét. Hiện mới có {0} lượt.', data.bookings)
      }
    >
      {(data) => (
        <>
          <NoticeRow
            notices={data.notices}
            format={format}
            previous={previousSpanText(data.period, timeZone, format.intl)}
          />
          <ChartCard title={t('Phòng kín theo thứ trong tuần')}>
            <Heatmap
              label={t('Phòng kín theo thứ trong tuần')}
              columns={weekdayHeads.map((head) => t(head))}
              rows={heatmapRows(data.heatmap, format)}
              formatValue={percent}
              unknownLabel={empty}
              lowLabel={t('Vắng')}
              highLabel={t('Kín')}
              emptyMessage={empty}
            />
          </ChartCard>
          <div className={styles.grid}>
            <ChartCard title={t('Khách đặt trước bao lâu')}>
              <MetricChart
                label={t('Khách đặt trước bao lâu')}
                mode="bars"
                scaleMax={100}
                points={sharePoints('leadTime', data.leadTimes, format)}
                formatValue={percent}
                emptyMessage={empty}
              />
            </ChartCard>
            <ChartCard title={t('Hạng phòng bán chạy')}>
              <MetricChart
                label={t('Hạng phòng bán chạy')}
                mode="bars"
                scaleMax={100}
                points={sharePoints('roomType', data.roomTypes, format)}
                formatValue={percent}
                emptyMessage={empty}
              />
            </ChartCard>
          </div>
        </>
      )}
    </AnalyticsBoundary>
  );
}
