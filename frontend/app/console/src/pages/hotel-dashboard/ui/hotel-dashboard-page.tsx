import { ConsoleDataTable as DataTable, consoleSummaryStyles as summary } from '@/shared/ui';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Bed,
  Brush,
  Calendar,
  CalendarClock,
  Clipboard,
  Clock,
  DatePicker,
  DonutChart,
  DoorOpen,
  Package,
  Text,
  TrendChart,
  UserRound,
  House,
  LogIn,
  LogOut,
  YStack,
} from '@di/ui';
import { ChartCard, StatCard, surfaceStyles as surface } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatBusinessDate, formatCompactMoney, formatMoney } from '@repo/shared/lib';
import { dashboardQueryOptions, revenueOriginCountHint, revenueOriginCountLabel } from '@repo/entities/report';
import { bookingCodeLabel, bookingSourceLabels } from '@repo/entities/booking';
import { useConsoleText } from '@/shared/i18n';
import {
  businessStateHelp,
  businessStateLabel,
  dashboardExceptionHelp,
  dashboardExceptionLabel,
  numberHelp,
  requestError,
  roomStatusColor,
  roomStatusLabel,
  useHotelToday,
} from '@/shared/lib';
import styles from './hotel-dashboard.module.css';
import { attentionDestination } from '../lib/attention-destination';

/** One glyph per attention tile, none shared with the KPI cards above (R5 #7). */
const businessStateIcons: Record<string, typeof Brush> = {
  RESERVED: Calendar,
  ARRIVING: LogIn,
  DEPARTING: LogOut,
  OVERDUE: Clock,
};
const exceptionIcons: Record<string, typeof Brush> = {
  HOUSEKEEPING_OPEN: Brush,
  MAINTENANCE_OPEN: Clipboard,
  DEBTS_UNSETTLED: UserRound,
  STOCK_LOW: Package,
};

/**
 * Hotel overview for one business date. Every figure (OCC, ADR, RevPAR, revenue, counts) is the backend's own
 * result; the page only formats it. `nativePms` is the one switch for what an external-PMS hotel does not keep in
 * StayFlow: it hides every revenue figure and chart (ADR, RevPAR, revenue, revenue by source) and the open-debts tile,
 * and stops tiles from leading into the native-only tabs. It is false until the hotel's PMS mode is known, so an
 * external hotel never flashes the money first.
 */
export function HotelDashboardPage({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  can,
  nativePms,
  taskConsole,
  onNavigate,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  can: (permission: string) => boolean;
  nativePms: boolean;
  /** Whether the task tiles may lead into the Console task workspace for this person. */
  taskConsole: boolean;
  onNavigate: (path: string) => void;
}) {
  const { t, message, intl } = useConsoleText();
  const today = useHotelToday(timeZone);
  // Null asks the backend for today in the hotel time zone.
  const [date, setDate] = useState<string | null>(null);
  const dashboard = useQuery(dashboardQueryOptions({ client, sessionScope, accommodationId }, date));
  // When the hotel day turns over on an open page, "today" is asked again so the figures are the new day's.
  const { refetch } = dashboard;
  const seenToday = useRef(today);
  useEffect(() => {
    if (seenToday.current === today) return;
    seenToday.current = today;
    if (date === null) void refetch();
  }, [today, date, refetch]);
  const money = (amount: number | null) => (amount === null ? '—' : formatMoney(amount, intl));
  // R5-10: chart ticks read `dd/MM`, period captions the full `dd/MM/yyyy`.
  const tick = (value: string) => formatBusinessDate(value, intl, false);
  const fullDate = (value: string) => formatBusinessDate(value, intl);
  const data = dashboard.data;
  const attentionContext = { accommodationId, date: data?.date ?? today, today, taskConsole };
  return (
    <YStack gap={16} minWidth={0}>
      <div data-console-toolbar="true" className={surface.toolbarRow}>
        <div className={surface.filter}>
          <DatePicker
            label={t('Ngày kinh doanh')}
            value={date ?? today}
            max={today}
            onValueChange={(value) => setDate(value === today ? null : value)}
          />
        </div>
        {/* #3: the four KPIs share one period, stated once; each card's hint says how its figure is made. */}
        {data && (
          <Text muted fontSize={13}>
            {t('Chỉ số 7 ngày đến {0}', fullDate(data.date))}
          </Text>
        )}
      </div>
      {dashboard.isPending && (
        <div className={surface.state}>
          <Text muted>{t('Đang tải tổng quan…')}</Text>
        </div>
      )}
      {dashboard.isError && (
        <>
          <ToastNotice
            action={{ label: t('Thử lại'), onPress: () => void dashboard.refetch() }}
            eventKey={dashboard.error}
          >
            {message(requestError(dashboard.error))}
          </ToastNotice>
          {!data && (
            <LoadFailedState message={t('Chưa tải được tổng quan.')} onRetry={() => void dashboard.refetch()} />
          )}
        </>
      )}
      {data && (
        <>
          <div className={`${styles.kpis} ${summary.summaryCards}`}>
            <StatCard
              compact
              index={0}
              labelLines={2}
              icon={<Bed size={18} />}
              label={t('Công suất phòng (OCC)')}
              help={numberHelp('occupancy', t)}
              value={
                data.kpi.occupancy === null
                  ? '—'
                  : `${new Intl.NumberFormat(intl, { maximumFractionDigits: 1 }).format(data.kpi.occupancy)}%`
              }
              hint={
                data.kpi.available === null
                  ? t('Chưa đủ dữ liệu phòng trong 7 ngày để tính OCC.')
                  : t('{0}/{1} phòng-đêm đã bán', data.kpi.sold, data.kpi.available)
              }
            />
            {nativePms && (
              <>
                <StatCard
                  compact
                  index={1}
                  labelLines={2}
                  tone="neutral"
                  icon={<CalendarClock size={18} />}
                  label={t('Giá phòng bình quân (ADR)')}
                  help={numberHelp('adr', t)}
                  value={money(data.kpi.adr)}
                  hint={t('Tiền phòng qua đêm / phòng-đêm đã bán')}
                />
                <StatCard
                  compact
                  index={2}
                  labelLines={2}
                  tone="neutral"
                  icon={<DoorOpen size={18} />}
                  label={t('Tiền phòng / phòng sẵn có (RevPAR)')}
                  help={numberHelp('revpar', t)}
                  value={money(data.kpi.revpar)}
                  hint={
                    data.kpi.available === null
                      ? t('Chưa đủ dữ liệu phòng trong 7 ngày để tính RevPAR.')
                      : t('Tiền phòng qua đêm / phòng-đêm sẵn có')
                  }
                />
                <StatCard
                  compact
                  index={3}
                  labelLines={2}
                  tone="neutral"
                  icon={<House size={18} />}
                  label={t('Tiền phòng')}
                  help={numberHelp('roomMoney', t)}
                  // B75: the total room revenue; ADR and RevPAR use the overnight part only.
                  value={money(data.kpi.revenue + data.kpi.dayUseRevenue)}
                  hint={t(
                    'Qua đêm {0} · Trong ngày {1} ({2} lượt)',
                    money(data.kpi.revenue),
                    money(data.kpi.dayUseRevenue),
                    data.kpi.dayUse,
                  )}
                />
              </>
            )}
          </div>
          <div className={styles.charts}>
            {nativePms && (
              <>
                {/* B38/B72: the daily revenue report's revenue column: room revenue per night stayed, fees by posting date. */}
                <ChartCard title={t('Doanh thu theo ngày')} meta={t('7 ngày')} help={numberHelp('revenue', t)}>
                  <TrendChart
                    label={t('Doanh thu theo ngày')}
                    series={[{ key: 'revenue', label: t('Doanh thu'), color: '$primary' }]}
                    formatValue={(amount) => formatCompactMoney(amount, intl)}
                    points={data.revenue.map((day) => ({
                      key: day.date,
                      label: tick(day.date),
                      values: { revenue: day.revenue },
                    }))}
                    emptyMessage={t('Chưa có doanh thu trong 7 ngày này.')}
                  />
                </ChartCard>
              </>
            )}
            <ChartCard
              title={t('Tình trạng phòng')}
              meta={t('{0} phòng', data.rooms.total)}
              help={numberHelp('roomStatus', t)}
            >
              <DonutChart
                slices={Object.entries(data.rooms.byStatus).map(([code, value]) => ({
                  key: code,
                  label: roomStatusLabel(code, code, t),
                  value,
                  color: roomStatusColor(code),
                }))}
                total={data.rooms.total}
                totalLabel={t('phòng')}
                emptyLabel={t('Chưa có phòng để thống kê')}
              />
            </ChartCard>
          </div>
          {data.attention.items.length > 0 && (
            <section className={surface.card} aria-label={t('Cần chú ý')}>
              <h2 className={surface.toolbarTitle}>{t('Cần chú ý')}</h2>
              <div className={`${summary.summaryCards} ${styles.attentionCards}`}>
                {data.attention.items.map(({ key, count }, index) => {
                  const businessState = key in businessStateIcons;
                  const Icon = businessState
                    ? (businessStateIcons[key] ?? Calendar)
                    : (exceptionIcons[key] ?? Clipboard);
                  const destination =
                    count > 0 ? attentionDestination(key, can, nativePms, attentionContext) : undefined;
                  return (
                    <StatCard
                      key={key}
                      compact
                      index={index}
                      tone={businessState ? 'info' : count > 0 ? 'warning' : 'neutral'}
                      icon={<Icon size={18} />}
                      label={businessState ? businessStateLabel(key, t) : dashboardExceptionLabel(key, t)}
                      help={businessState ? businessStateHelp(key, t) : dashboardExceptionHelp(key, t)}
                      value={count}
                      onPress={destination ? () => onNavigate(destination) : undefined}
                    />
                  );
                })}
              </div>
              {nativePms && data.date < today && !can('reporting.report.read') && (
                <Text muted fontSize={13} role="status">
                  {t('Bạn cần quyền xem báo cáo để mở hàng sắp hết của ngày đã chọn.')}
                </Text>
              )}
            </section>
          )}
          {nativePms && (
            <section className={surface.card} aria-label={t('Doanh thu theo nguồn')}>
              <div data-console-toolbar="true" className={surface.toolbarRow}>
                <h2 className={surface.toolbarTitle}>{t('Doanh thu theo nguồn')}</h2>
                <Text muted fontSize={13}>
                  {t('30 ngày đến {0}', fullDate(data.date))}
                </Text>
              </div>
              <Text muted fontSize={12}>
                {t(revenueOriginCountHint.key)}
              </Text>
              {data.sources.length === 0 ? (
                <Text muted>{t('Chưa có doanh thu hoặc phí trong 30 ngày này.')}</Text>
              ) : (
                <div className={`${surface.tableEmbedded} ${styles.sourceTable}`}>
                  <DataTable
                    fit
                    dense
                    appearance="flat"
                    label={t('Nguồn, Số đặt phòng / lưu trú, Doanh thu')}
                    rows={data.sources}
                    rowKey={(row) => row.source}
                    columns={[
                      {
                        key: 'source',
                        title: t('Nguồn'),
                        width: 200,
                        render: (row) => {
                          const label = bookingCodeLabel(bookingSourceLabels, row.source);
                          return <Text>{label ? message(label) : row.source}</Text>;
                        },
                      },
                      {
                        key: 'bookings',
                        title: t(revenueOriginCountLabel.key),
                        help: numberHelp('bookings', t),
                        width: 140,
                        align: 'right',
                        render: (row) => <Text>{row.bookings}</Text>,
                      },
                      {
                        key: 'revenue',
                        title: t('Doanh thu'),
                        help: numberHelp('revenue', t),
                        width: 180,
                        align: 'right',
                        render: (row) => <Text>{money(row.revenue)}</Text>,
                      },
                    ]}
                  />
                </div>
              )}
            </section>
          )}
        </>
      )}
    </YStack>
  );
}
