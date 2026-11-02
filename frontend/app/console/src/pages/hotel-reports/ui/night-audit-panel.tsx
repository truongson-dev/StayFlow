import { ConsoleDataTable as DataTable, consoleSummaryStyles as summary } from '@/shared/ui';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  DescriptionGrid,
  InfoBanner,
  LoadFailedState,
  ToastNotice,
  Bed,
  Brush,
  CalendarClock,
  ClipboardPen,
  DatePicker,
  DoorOpen,
  ListChecks,
  LockKeyhole,
  LogOut,
  StatusPill,
  Text,
} from '@di/ui';
import { StatCard, surfaceStyles as surface } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney } from '@repo/shared/lib';
import { nightAuditQueryOptions } from '@repo/entities/report';
import { useConsoleText } from '@/shared/i18n';
import {
  formatDateTime,
  nightAuditKindHelp,
  nightAuditKindLabel,
  numberHelp,
  requestError,
  useFollowingToday,
} from '@/shared/lib';
import {
  auditedChecks,
  followPreviousCalendarDate,
  previousCalendarDate,
  revenueOriginHint,
} from '../model/report-table';
import { auditCoverageState, auditItemKey, auditReference } from '../model/audit-reference';
import styles from './hotel-reports.module.css';

/** #7: each check kind has its own icon, so a warning is told apart at a glance. */
const checkIcons: Readonly<Record<string, typeof Bed>> = {
  OCCUPIED_NO_GUEST: Bed,
  AVAILABLE_WITH_GUEST: DoorOpen,
  HOUSEKEEPING_OVER_24H: Brush,
  OVERDUE_CHECKOUT: LogOut,
  CASH_SHIFT_NOT_CLOSED: LockKeyhole,
  EINVOICE_STUCK: ClipboardPen,
};

/** Read-only end-of-day check list: nothing is closed, posted or corrected from here. */
export function NightAuditPanel({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  today,
  canReadReservations = false,
  canReadBookings = false,
  onOpenReservation,
  onOpenBooking,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  today: string;
  canReadReservations?: boolean;
  canReadBookings?: boolean;
  onOpenReservation?: (id: string) => void;
  onOpenBooking?: (id: string) => void;
}) {
  const { t, message, intl } = useConsoleText();
  // Historical audit opens on yesterday's calendar window; it does not assert Finance accounting close.
  // Past-window facts are read at its calendar end; current-calendar facts are read live.
  const [date, setDate] = useFollowingToday(today, previousCalendarDate, followPreviousCalendarDate);
  const audit = useQuery(nightAuditQueryOptions({ client, sessionScope, accommodationId }, date));
  const since = (instant: string | null) => formatDateTime(instant, intl, timeZone);
  const data = audit.data;
  const money = (amount: number | null) => (amount === null ? '—' : formatMoney(amount, intl));
  const figures = data?.figures;
  const audited = data && auditedChecks(data);
  const coverage = auditCoverageState(data?.stayHistoryComplete);
  return (
    <section className={surface.list} aria-label={t('Kiểm toán đêm')}>
      <div data-console-toolbar="true" className={surface.toolbarRow}>
        <h2 className={surface.toolbarTitle}>{t('Kiểm toán đêm')}</h2>
        <div className={surface.filter}>
          <DatePicker label={t('Ngày kiểm tra')} value={date} max={today} onValueChange={setDate} />
        </div>
      </div>
      <Text muted fontSize={12}>
        {t('Kiểm tra chỉ đọc theo ngày lịch. Trạng thái chốt kế toán nằm ở Chốt ngày kinh doanh.')}
      </Text>
      {audit.isPending && <Text muted>{t('Đang kiểm tra…')}</Text>}
      {audit.isError && (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: () => void audit.refetch() }} eventKey={audit.error}>
            {message(requestError(audit.error))}
          </ToastNotice>
          {!data && (
            <LoadFailedState message={t('Chưa tải được kiểm toán đêm.')} onRetry={() => void audit.refetch()} />
          )}
        </>
      )}
      {data && (
        <>
          <Text muted fontSize={12}>
            {audited?.historical && data.asOf
              ? t(
                  'Tình trạng lúc hết ngày lịch ({0}); tình trạng phòng không lưu lịch sử nên chỉ kiểm tra cho hôm nay. Kiểm tra lúc {1}',
                  since(data.asOf),
                  since(data.generatedAt),
                )
              : t('Kiểm tra lúc {0}', since(data.generatedAt))}
          </Text>
          {coverage !== 'complete' && (
            <InfoBanner
              title={
                coverage === 'incomplete' ? t('Lịch sử lưu trú chưa đầy đủ') : t('Chưa xác định độ đầy đủ của lịch sử')
              }
              description={
                coverage === 'incomplete'
                  ? data.stayHistoryKnownFrom
                    ? t(
                        'Trước {0}, phòng và hạn trả có thể dựa trên dữ liệu tại thời điểm chuyển đổi. Kết quả không xác nhận đầy đủ tình trạng quá khứ.',
                        since(data.stayHistoryKnownFrom),
                      )
                    : t(
                        'Phòng và hạn trả trước thời điểm chuyển đổi có thể chưa đầy đủ. Kết quả không xác nhận đầy đủ tình trạng quá khứ.',
                      )
                  : t('Máy chủ chưa cung cấp độ đầy đủ của lịch sử. Không thể xác nhận toàn bộ tình trạng quá khứ.')
              }
            />
          )}
          <div className={surface.miniStats}>
            {audited?.checks.map(([kind, count], index) => {
              const Icon = checkIcons[kind] ?? ListChecks;
              return (
                <StatCard
                  key={kind}
                  compact
                  index={index}
                  tone={count > 0 ? 'warning' : 'neutral'}
                  icon={<Icon size={18} />}
                  label={nightAuditKindLabel(kind, t)}
                  help={nightAuditKindHelp(kind, t)}
                  value={count}
                  hint={
                    count > data.items.filter((item) => item.kind === kind).length
                      ? t('Hiển thị {0}/{1} mục cũ nhất', data.items.filter((item) => item.kind === kind).length, count)
                      : undefined
                  }
                />
              );
            })}
          </div>
          {data.truncated && (
            <Text muted fontSize={13}>
              {t(
                'Tổng số đã tính đầy đủ. Danh sách chỉ hiển thị tối đa 200 mục cũ nhất cho mỗi nhóm công việc và hóa đơn chờ.',
              )}
            </Text>
          )}
          {data.total === 0 ? (
            coverage === 'complete' ? (
              <StatusPill tone="success">{t('Không có vấn đề cần xử lý.')}</StatusPill>
            ) : (
              <Text muted>{t('Không ghi nhận vấn đề trong dữ liệu hiện có.')}</Text>
            )
          ) : (
            <div className={surface.tableFlat}>
              <DataTable
                fit
                appearance="flat"
                label={t('Vấn đề, Phòng, Hồ sơ liên quan, Từ lúc')}
                rows={data.items}
                rowKey={auditItemKey}
                columns={[
                  {
                    key: 'kind',
                    title: t('Vấn đề'),
                    width: 300,
                    render: (item) => <Text numberOfLines={2}>{nightAuditKindLabel(item.kind, t)}</Text>,
                  },
                  { key: 'room', title: t('Phòng'), width: 100, render: (item) => <Text>{item.roomCode ?? '—'}</Text> },
                  {
                    key: 'booking',
                    title: t('Hồ sơ liên quan'),
                    width: 180,
                    render: (item) => {
                      const reference = auditReference(item);
                      const bookingId = item.bookingId;
                      const open =
                        reference?.kind === 'reservation'
                          ? canReadReservations
                            ? onOpenReservation
                            : undefined
                          : canReadBookings
                            ? onOpenBooking
                            : undefined;
                      const fallbackBooking = !open && bookingId && canReadBookings ? onOpenBooking : undefined;
                      const label =
                        reference?.code ??
                        (open && reference?.kind === 'reservation' ? t('Xem lưu trú') : (item.bookingCode ?? '—'));
                      return (
                        <div className={styles.reference}>
                          {open && reference ? (
                            <Button
                              intent="link"
                              compactAction
                              justifyContent="flex-start"
                              onPress={() => open(reference.id)}
                            >
                              {label}
                            </Button>
                          ) : fallbackBooking && bookingId ? (
                            <Button
                              intent="link"
                              compactAction
                              justifyContent="flex-start"
                              onPress={() => fallbackBooking(bookingId)}
                            >
                              {item.bookingCode}
                            </Button>
                          ) : (
                            <Text>{label}</Text>
                          )}
                          {open && reference?.kind === 'reservation' && item.bookingCode && (
                            <Text muted fontSize={12}>
                              {t('Đặt phòng {0}', item.bookingCode)}
                            </Text>
                          )}
                        </div>
                      );
                    },
                  },
                  { key: 'since', title: t('Từ lúc'), width: 170, render: (item) => <Text>{since(item.since)}</Text> },
                ]}
              />
            </div>
          )}
          {figures && (
            <div className={styles.auditFigures}>
              <h3 className={surface.toolbarTitle}>{t('Số liệu ngày')}</h3>
              <div className={`${styles.keyFigures} ${summary.summaryCards}`}>
                <StatCard
                  compact
                  index={0}
                  tone="neutral"
                  icon={<Bed size={18} />}
                  label={t('Công suất phòng (OCC)')}
                  help={numberHelp('occupancy', t)}
                  value={
                    figures.occupancy === null
                      ? '—'
                      : `${new Intl.NumberFormat(intl, { maximumFractionDigits: 1 }).format(figures.occupancy)}%`
                  }
                  hint={t('{0}/{1} phòng-đêm đã bán', figures.sold, figures.available ?? '—')}
                />
                <StatCard
                  compact
                  index={1}
                  tone="neutral"
                  icon={<CalendarClock size={18} />}
                  label={t('Giá phòng bình quân (ADR)')}
                  help={numberHelp('adr', t)}
                  value={money(figures.adr)}
                />
                <StatCard
                  compact
                  index={2}
                  tone="neutral"
                  icon={<DoorOpen size={18} />}
                  label={t('Tiền phòng / phòng sẵn có (RevPAR)')}
                  help={numberHelp('revpar', t)}
                  value={money(figures.revpar)}
                />
                <StatCard
                  compact
                  index={3}
                  tone="info"
                  icon={<ListChecks size={18} />}
                  label={t('Doanh thu')}
                  help={numberHelp('revenue', t)}
                  value={money(figures.revenue)}
                />
              </div>
              <details className={styles.basis}>
                <summary>{t('Chi tiết và cách tính')}</summary>
                <DescriptionGrid
                  items={[
                    [t('Tiền phòng'), money(figures.room), numberHelp('roomMoney', t)],
                    [t('Dịch vụ'), money(figures.service), numberHelp('service', t)],
                    [t('Phụ thu'), money(figures.surcharge), numberHelp('surcharge', t)],
                    [t('Giảm giá'), money(figures.discount), numberHelp('discount', t)],
                    [t('Điều chỉnh'), money(figures.adjustment), numberHelp('adjustment', t)],
                    [t('Phí hủy/không đến (sau miễn)'), money(figures.fees), numberHelp('fees', t)],
                    [t('VAT trên doanh thu'), money(figures.vat), numberHelp('vat', t)],
                    [t('Số đặt phòng / lưu trú'), String(figures.bookings), numberHelp('bookings', t)],
                    [t('Lượt trong ngày'), String(figures.dayUse), numberHelp('dayUse', t)],
                    [t('Tiền phòng qua đêm'), money(figures.overnightRevenue), numberHelp('overnightRevenue', t)],
                    [t('Tiền phòng trong ngày'), money(figures.dayUseRevenue), numberHelp('dayUseRevenue', t)],
                  ]}
                />
                <Text muted fontSize={13}>
                  {t(revenueOriginHint)}
                </Text>
                <Text muted fontSize={13}>
                  {t(
                    'Tiền phòng ghi nhận theo đêm ở; phí hủy/không đến theo ngày ghi phí. Thuê trong ngày không tính vào OCC, ADR và RevPAR.',
                  )}
                </Text>
              </details>
            </div>
          )}
        </>
      )}
    </section>
  );
}
