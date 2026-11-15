import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Card,
  LogIn,
  LogOut,
  Clock,
  StaffRoleAvatar,
  Disclosure,
  DonutChart,
  LoadFailedState,
  LoadingSkeleton,
  MobileBarChart,
  RefreshCw,
  Spinner,
  Stack,
  Text,
  ToastNotice,
  XStack,
  useApplicationColor,
  type DonutSlice,
} from '../../../shared/mobile-ui';
import {
  dashboardQueryOptions,
  reportQueryOptions,
  reportKeys,
  type Dashboard,
  type ReportReadDependencies,
} from '@repo/entities/report';
import { addDays, formatBusinessDate } from '@repo/shared/lib';
import { developmentPreviewEnabled, markText, useMobileText } from '../../../shared/lib';

import { formatRoomRevenue } from './format-room-revenue';
import { ReportPeriodFilter, type ReportPeriodSelection } from './report-period-filter';
import { RevenueBySourceCard } from './revenue-by-source-card';
import { dashboardHasContent, developmentDashboard, developmentOccupancyReport } from '../lib/dashboard-preview';

const roomPresentation: Record<string, { label: string; color: DonutSlice['color'] }> = {
  READY: { label: markText('Sẵn sàng'), color: '$desktopSuccessText' },
  OCCUPIED: { label: markText('Đang có khách'), color: '$primary' },
  DIRTY: { label: markText('Cần dọn dẹp'), color: '$desktopWarningText' },
  MAINTENANCE: { label: markText('Bảo trì'), color: '$desktopTextMuted' },
};
function RoomStatus({ data }: { data: Dashboard }) {
  const { t } = useMobileText();
  const slices = Object.entries(data.rooms.byStatus).map(([key, value]) => ({
    key,
    value,
    label: roomPresentation[key] ? t(roomPresentation[key].label) : key,
    color: roomPresentation[key]?.color ?? '$desktopTextMuted',
  }));
  return (
    <Card
      backgroundColor="$surfaceWhiteThemed"
      borderRadius={24}
      borderWidth={0}
      padding={18}
      gap={14}
      shadowColor="$shadowColor"
      shadowOpacity={0.7}
      shadowOffset={{ width: 0, height: 3 }}
      shadowRadius={8}
      elevation={3}
      overflow="visible"
    >
      <XStack alignItems="baseline" justifyContent="space-between" gap={8}>
        <Text fontSize={15} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
          {t('Tình trạng phòng')}
        </Text>
        <Text fontSize={12} lineHeight={17} color="$mobileTextSecondary">
          {t('Hiện tại')}
        </Text>
      </XStack>
      <DonutChart
        slices={slices}
        total={data.rooms.total}
        totalLabel={t('Tổng phòng')}
        emptyLabel={t('Chưa có phòng để thống kê.')}
        size={136}
      />
    </Card>
  );
}

/** The selected report period never replaces the current room snapshot or Finance accounting date. */
function Performance({
  dependencies,
  today,
  foreground,
  afterChart,
  canReadReports,
  refreshing = false,
  onRefresh,
}: {
  dependencies: ReportReadDependencies;
  today: string;
  foreground: boolean;
  afterChart?: ReactNode;
  canReadReports: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const { t, dateLocale } = useMobileText();
  const [selectedPeriod, setSelectedPeriod] = useState<ReportPeriodSelection | null>(null);
  const selection: ReportPeriodSelection = (canReadReports ? selectedPeriod : null) ?? {
    mode: 'range',
    range: canReadReports
      ? { start: `${today.slice(0, 7)}-01`, end: today }
      : { start: addDays(today, -6), end: today },
    preset: canReadReports ? 'thisMonth' : 'last7',
  };
  const period = selection.range;
  const report = useQuery({
    ...dashboardQueryOptions(dependencies, period.end === today ? null : period.end),
    enabled: foreground,
  });
  const ranged = useQuery({
    ...reportQueryOptions(dependencies, 'occupancy', { from: period.start, to: period.end }),
    enabled: canReadReports && foreground,
    refetchInterval: foreground && period.end === today ? 60_000 : false,
  });
  const liveData = report.isPlaceholderData ? undefined : report.data;
  const liveRangeData = ranged.data?.from === period.start && ranged.data.to === period.end ? ranged.data : undefined;
  const activeQuery = canReadReports ? ranged : report;
  const previewReady = developmentPreviewEnabled && !activeQuery.isPending && !activeQuery.isPlaceholderData;
  const data = previewReady && !dashboardHasContent(liveData) ? developmentDashboard(today) : liveData;
  const liveRangeRevenue = typeof liveRangeData?.totals.roomRevenue === 'number' ? liveRangeData.totals.roomRevenue : 0;
  const usingRangePreview =
    canReadReports && previewReady && (!liveRangeData || liveRangeData.rows.length === 0 || liveRangeRevenue === 0);
  const rangeData = usingRangePreview ? developmentOccupancyReport(period.start, period.end) : liveRangeData;
  const number = (value: unknown): number | null => (typeof value === 'number' ? value : null);
  const total = canReadReports
    ? number(rangeData?.totals.roomRevenue)
    : data
      ? data.kpi.revenue + data.kpi.dayUseRevenue
      : null;
  const points = canReadReports
    ? (rangeData?.rows ?? []).flatMap((row) =>
        typeof row.date === 'string' && typeof row.roomRevenue === 'number'
          ? [
              {
                key: row.date,
                label: formatBusinessDate(row.date, dateLocale, false),
                description: formatBusinessDate(row.date, dateLocale),
                value: row.roomRevenue,
              },
            ]
          : [],
      )
    : (data?.kpi.days ?? []).map((day) => ({
        key: day.date,
        label: formatBusinessDate(day.date, dateLocale, false),
        description: formatBusinessDate(day.date, dateLocale),
        value: day.revenue + day.dayUseRevenue,
      }));
  const hasData = canReadReports ? Boolean(rangeData) : Boolean(data);
  const waiting = (activeQuery.isPending || activeQuery.isPlaceholderData) && !hasData;
  return (
    <Stack gap={18}>
      <Card
        backgroundColor="$surfaceWhiteThemed"
        borderRadius={26}
        borderWidth={0}
        padding={18}
        gap={16}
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
            {t('Doanh thu phòng')}
          </Text>
          <XStack alignItems="center" gap={8} flexShrink={1}>
            {canReadReports && (
              <ReportPeriodFilter compact today={today} value={selection} onChange={setSelectedPeriod} />
            )}
            {onRefresh && (
              <Button
                intent="outline"
                compactIcon
                width={44}
                height={44}
                minWidth={44}
                minHeight={44}
                borderRadius={22}
                backgroundColor="$surfaceWhiteThemed"
                borderColor="$mobileBorderMuted"
                aria-label={t('Làm mới tổng quan')}
                disabled={refreshing}
                onPress={onRefresh}
              >
                {refreshing ? (
                  <Spinner size="small" color="$mobileActionLink" />
                ) : (
                  <RefreshCw size={20} color="$mobileActionLink" />
                )}
              </Button>
            )}
          </XStack>
        </XStack>
        {waiting && <LoadingSkeleton rows={3} />}
        {activeQuery.isError && !hasData && (
          <ToastNotice eventKey={activeQuery.error}>{t('Không thể tải dữ liệu. Vui lòng thử lại.')}</ToastNotice>
        )}
        {activeQuery.isError && !hasData && (
          <LoadFailedState
            message={t('Không thể tải dữ liệu. Vui lòng thử lại.')}
            onRetry={() => void activeQuery.refetch()}
          />
        )}
        {!waiting && hasData && (
          <>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
              fontSize={32}
              lineHeight={40}
              fontWeight="700"
              color="$mobileActionLink"
              $theme-dark={{ color: '$surfaceWhite' }}
            >
              {formatRoomRevenue(total)}
            </Text>
            <MobileBarChart
              key={`${period.start}:${period.end}`}
              detailPlacement="above"
              detailAppearance="tooltip"
              initialSelection="none"
              points={points}
              formatValue={formatRoomRevenue}
              emptyMessage={t('Chưa có doanh thu trong khoảng ngày này.')}
            />
          </>
        )}
      </Card>
      {afterChart}
      <RevenueBySourceCard
        dependencies={dependencies}
        today={today}
        foreground={foreground}
        canReadReports={canReadReports}
        fallbackSources={data?.sources ?? []}
      />
    </Stack>
  );
}

function Operations({ data, owner }: { data: Dashboard; owner: boolean }) {
  const { t } = useMobileText();
  const attention = new Map(data.attention.items.map((item) => [item.key, item.count]));
  const counterDefinitions = [
    { key: 'ARRIVING', label: t('Sắp đến'), Icon: LogIn, color: '$mobileActionLink' },
    { key: 'DEPARTING', label: t('Sắp trả'), Icon: LogOut, color: '$mobileActionLink' },
    { key: 'OVERDUE', label: t('Quá giờ trả'), Icon: Clock, color: '$feedCount' },
  ] as const;
  const counters: Array<{
    label: string;
    value: number;
    Icon: typeof LogIn;
    color: NonNullable<ComponentProps<typeof LogIn>['color']>;
    valueColor?: ComponentProps<typeof LogIn>['color'];
  }> = counterDefinitions.flatMap(({ key, ...counter }) => {
    const value = attention.get(key);
    if (value === undefined) return [];
    return [{ ...counter, value, valueColor: key === 'OVERDUE' && value > 0 ? '$feedCount' : undefined }];
  });
  const badgeHeight = 30;
  const scoopRadius = 16;
  return (
    <Stack gap={12}>
      {!owner && counters.length > 0 && (
        <XStack gap={8}>
          {counters.map(({ label, value, Icon, color, valueColor }) => (
            <Stack
              key={label}
              flex={1}
              minWidth={0}
              minHeight={108}
              position="relative"
              borderRadius={18}
              overflow="hidden"
              backgroundColor="$surfaceWhiteThemed"
              borderWidth={0.5}
              borderColor="$mobileBorderMuted"
            >
              {/* Corner badge */}
              <Stack
                position="absolute"
                top={0}
                right={0}
                width="84%"
                height={badgeHeight}
                zIndex={2}
                paddingHorizontal={6}
                alignItems="center"
                justifyContent="center"
                backgroundColor={color}
                borderBottomLeftRadius={20}
              >
                <Text
                  maxWidth="100%"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                  fontSize={11}
                  lineHeight={15}
                  fontWeight="700"
                  fontStyle="italic"
                  color="$surfaceWhite"
                  textAlign="center"
                >
                  {label}
                </Text>
              </Stack>
              {/* Soft scoop transition on right border */}
              <Stack
                position="absolute"
                top={badgeHeight}
                right={0}
                width={scoopRadius}
                height={scoopRadius}
                zIndex={1}
                backgroundColor={color}
                overflow="hidden"
              >
                <Stack
                  width={scoopRadius}
                  height={scoopRadius}
                  backgroundColor="$surfaceWhiteThemed"
                  borderTopRightRadius={scoopRadius}
                />
              </Stack>
              {/* White area content: icon and number */}
              <XStack
                flex={1}
                minHeight={108}
                paddingTop={badgeHeight}
                paddingHorizontal={8}
                alignItems="center"
                justifyContent="center"
              >
                <Stack flex={1} alignItems="center" justifyContent="center">
                  <Icon size={16} strokeWidth={2.2} color={color} />
                </Stack>
                <Text
                  fontSize={26}
                  lineHeight={32}
                  fontWeight="700"
                  color={valueColor ?? '$mobileTextPrimary'}
                  textAlign="center"
                >
                  {value}
                </Text>
                <Stack flex={1} />
              </XStack>
            </Stack>
          ))}
        </XStack>
      )}
      <RoomStatus data={data} />
    </Stack>
  );
}

export function ManagementDashboard({
  dependencies,
  owner,
  ownerHeader,
  canReadDashboard,
  canReadReports,
  canReadRevenue,
  today,
  foreground,
  shiftControl,
  updateBanner,
  tasks,
  finance,
}: {
  dependencies: ReportReadDependencies;
  owner: boolean;
  ownerHeader?: ReactNode;
  canReadDashboard: boolean;
  canReadReports: boolean;
  /** The revenue cards ("Hiệu quả kinh doanh"): every figure in them is money, so the whole section follows it. */
  canReadRevenue: boolean;
  today: string;
  foreground: boolean;
  shiftControl?: ReactNode;
  /** The slim "Có bản mới" bar, under the heading. */
  updateBanner?: ReactNode;
  tasks?: ReactNode;
  finance?: ReactNode;
}) {
  const { t } = useMobileText();
  void markText('Ca làm');
  const headerStart = useApplicationColor('operationsActionPressed');
  const headerAccent = useApplicationColor('mobileActionLink');
  const pageBackground = useApplicationColor('operationsSurfaceSubtleThemed');
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const dashboard = useQuery({
    ...dashboardQueryOptions(dependencies, null),
    enabled: canReadDashboard && foreground,
    refetchInterval: foreground ? 60_000 : false,
  });
  const dashboardData =
    developmentPreviewEnabled && !dashboard.isPending && !dashboardHasContent(dashboard.data)
      ? developmentDashboard(today)
      : dashboard.data;
  const { refetch } = dashboard;
  const seenToday = useRef(today);
  useEffect(() => {
    if (seenToday.current === today || !foreground || !canReadDashboard) return;
    seenToday.current = today;
    void refetch();
  }, [today, foreground, canReadDashboard, refetch]);
  const refreshOverview = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries({
        queryKey: reportKeys.all(dependencies.sessionScope, dependencies.accommodationId),
      });
    } finally {
      setRefreshing(false);
    }
  };
  const operations = (
    <Stack gap={14}>
      {canReadDashboard && dashboard.isPending && <LoadingSkeleton rows={3} />}
      {canReadDashboard && dashboard.isError && !dashboardData && (
        <ToastNotice eventKey={dashboard.error}>{t('Chưa tải được tổng quan.')}</ToastNotice>
      )}
      {canReadDashboard && dashboard.isError && !dashboardData && (
        <LoadFailedState message={t('Chưa tải được tổng quan.')} onRetry={() => void dashboard.refetch()} />
      )}
      {canReadDashboard && dashboardData && <Operations data={dashboardData} owner={owner} />}
      {!owner && tasks}
      {finance}
    </Stack>
  );
  return (
    <Stack
      paddingHorizontal="$lg"
      paddingTop={14}
      paddingBottom={22}
      gap={18}
      backgroundColor="$operationsSurfaceSubtleThemed"
      style={{
        experimental_backgroundImage: `linear-gradient(180deg, ${headerStart} 0px, ${headerAccent} 120px, ${pageBackground} 340px)`,
      }}
    >
      {owner ? (
        ownerHeader
      ) : (
        <XStack minHeight={48} alignItems="center" gap={10}>
          <StaffRoleAvatar role="manager" size={36} />
          <Stack flex={1} minWidth={0} gap={2}>
            <Text fontSize={18} lineHeight={23} fontWeight="700" color="$surfaceWhite">
              {t('Điều hành')}
            </Text>
            <Text fontSize={12} lineHeight={17} color="$surfaceWhite" opacity={0.85}>
              {t('Quản lý')}
            </Text>
          </Stack>
          {canReadDashboard && (
            <Button
              intent="ghost"
              compactIcon
              width={44}
              height={44}
              minWidth={44}
              minHeight={44}
              borderRadius={22}
              borderWidth={0}
              backgroundColor="transparent"
              hoverStyle={{ backgroundColor: 'transparent', opacity: 0.82 }}
              pressStyle={{ backgroundColor: 'transparent', opacity: 0.68 }}
              aria-label={t('Làm mới tổng quan')}
              disabled={refreshing}
              onPress={() => void refreshOverview()}
            >
              {refreshing ? (
                <Spinner size="small" color="$surfaceWhite" />
              ) : (
                <RefreshCw size={21} color="$surfaceWhite" />
              )}
            </Button>
          )}
        </XStack>
      )}
      {!owner && updateBanner}
      {owner && !canReadRevenue && updateBanner}
      {!owner && shiftControl}
      {owner && canReadRevenue ? (
        <Performance
          canReadReports={canReadReports}
          dependencies={dependencies}
          today={today}
          foreground={foreground}
          refreshing={refreshing}
          onRefresh={canReadDashboard ? () => void refreshOverview() : undefined}
          afterChart={
            <Stack gap={14}>
              {updateBanner}
              {operations}
            </Stack>
          }
        />
      ) : (
        operations
      )}
      {!owner && canReadRevenue && (
        <Disclosure appearance="unboxed" title={t('Hiệu quả kinh doanh')} titleFontWeight="bold" titleFontSize={15}>
          <Performance
            canReadReports={canReadReports}
            dependencies={dependencies}
            today={today}
            foreground={foreground}
          />
        </Disclosure>
      )}
    </Stack>
  );
}
