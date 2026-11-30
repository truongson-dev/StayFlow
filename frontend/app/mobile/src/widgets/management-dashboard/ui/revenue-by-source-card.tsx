import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Card,
  ChartColumn,
  EmptyState,
  LoadFailedState,
  LoadingSkeleton,
  Text,
  XStack,
} from '../../../shared/mobile-ui';
import { reportQueryOptions, type Dashboard, type Report, type ReportReadDependencies } from '@repo/entities/report';
import { developmentPreviewEnabled, useMobileText } from '../../../shared/lib';
import { ReportPeriodFilter, type ReportPeriodSelection } from './report-period-filter';
import { summarizeRevenueSources, type RevenueSourceInput } from './revenue-source';
import { developmentRevenueSources } from '../lib/dashboard-preview';
import { RevenueSourceBarChart } from './revenue-source-bar-chart';

type RevenueSource = Dashboard['sources'][number];

function sourcesFromReport(report: Report | undefined): RevenueSourceInput[] {
  return (report?.rows ?? []).flatMap((row) =>
    typeof row.source === 'string' && typeof row.revenue === 'number'
      ? [{ source: row.source, revenue: row.revenue, bookings: typeof row.bookings === 'number' ? row.bookings : 0 }]
      : [],
  );
}

export function RevenueBySourceCard({
  dependencies,
  today,
  foreground,
  canReadReports,
  fallbackSources,
}: {
  dependencies: ReportReadDependencies;
  today: string;
  foreground: boolean;
  canReadReports: boolean;
  fallbackSources: readonly RevenueSource[];
}) {
  const { t } = useMobileText();
  const [selection, setSelection] = useState<ReportPeriodSelection>({
    mode: 'range',
    range: { start: `${today.slice(0, 7)}-01`, end: today },
    preset: 'thisMonth',
  });
  const report = useQuery({
    ...reportQueryOptions(dependencies, 'by-source', {
      from: selection.range.start,
      to: selection.range.end,
    }),
    enabled: canReadReports && foreground,
  });

  const currentReport =
    report.data?.from === selection.range.start && report.data.to === selection.range.end ? report.data : undefined;

  const liveSourceData = canReadReports ? sourcesFromReport(currentReport) : [...fallbackSources];
  const usingPreview =
    developmentPreviewEnabled &&
    (!canReadReports || (!report.isPending && !report.isPlaceholderData)) &&
    liveSourceData.every((source) => source.revenue <= 0);
  const sourceData = usingPreview ? developmentRevenueSources() : liveSourceData;
  const summary = summarizeRevenueSources(sourceData);

  const walkinSource = summary.rows.find((r) => r.key === 'WALKIN');
  const directSource = summary.rows.find((r) => r.key === 'DIRECT');
  const walkinTotal = walkinSource?.revenue ?? 0;
  const directTotal = directSource?.revenue ?? 0;

  const waiting = canReadReports && (report.isPending || report.isPlaceholderData) && !currentReport && !usingPreview;

  return (
    <Card
      backgroundColor="$surfaceWhiteThemed"
      borderRadius={24}
      borderWidth={0}
      padding={20}
      gap={18}
      shadowColor="$shadowColor"
      shadowOpacity={0.7}
      shadowOffset={{ width: 0, height: 3 }}
      shadowRadius={8}
      elevation={3}
      overflow="visible"
    >
      <XStack alignItems="center" justifyContent="space-between" gap={10}>
        <Text
          flex={1}
          minWidth={0}
          numberOfLines={1}
          fontSize={15}
          lineHeight={20}
          fontWeight="bold"
          color="$mobileTextPrimary"
        >
          {t('Doanh thu theo nguồn')}
        </Text>
        {canReadReports ? (
          <ReportPeriodFilter compact today={today} value={selection} onChange={setSelection} />
        ) : (
          <XStack
            minHeight={32}
            paddingHorizontal={12}
            alignItems="center"
            borderRadius={16}
            backgroundColor="$operationsSurfacePaleThemed"
          >
            <Text fontSize={12} lineHeight={16} fontWeight="600" color="$mobileTextSecondary">
              {t('Tháng này')}
            </Text>
          </XStack>
        )}
      </XStack>

      {waiting && <LoadingSkeleton rows={4} />}
      {canReadReports && report.isError && !currentReport && !usingPreview && (
        <LoadFailedState
          message={t('Không thể tải dữ liệu. Vui lòng thử lại.')}
          onRetry={() => void report.refetch()}
        />
      )}
      {!waiting && (!canReadReports || currentReport || usingPreview) && summary.total <= 0 && (
        <EmptyState
          illustration={<ChartColumn size={30} color="$mobileActionLink" />}
          title={t('Chưa có dữ liệu doanh thu theo nguồn.')}
          message={t('Dữ liệu sẽ hiển thị khi phát sinh doanh thu.')}
        />
      )}
      {!waiting && summary.total > 0 && (
        <RevenueSourceBarChart rows={summary.rows} walkinTotal={walkinTotal} directTotal={directTotal} />
      )}
    </Card>
  );
}
