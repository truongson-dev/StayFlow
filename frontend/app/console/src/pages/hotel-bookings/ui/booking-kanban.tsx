import { ConsoleDataView as DataView } from '@/shared/ui';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Calendar,
  DateRangePicker,
  LoadFailedState,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Text,
  ToastNotice,
} from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { SelectField } from '@di/ui/desktop.web';
import type { KanbanColumn } from '@di/ui/kanban-board.web';

import type { HttpClient } from '@repo/shared/api';
import { addDays, erasedPersonLabel, formatZonedDate } from '@repo/shared/lib';
import {
  bookingCollectionQueryOptions,
  bookingSourceLabels,
  bookingSources,
  bookingStatusLabels,
  bookingStatuses,
  bookingSummaryGuest,
  bookingTransitionAction,
  sortBookingsByCheckIn,
  type BookingSource,
  type BookingStatus,
  type BookingSummary,
  type BookingTransitionAction,
} from '@repo/entities/booking';
import { useConsoleText } from '@/shared/i18n';
import { followDay, formatDate, requestError, useFollowingToday } from '@/shared/lib';
import styles from './booking-kanban.module.css';

const tone: Record<BookingStatus, KanbanColumn['tone']> = {
  HOLD: 'warning',
  CONFIRMED: 'primary',
  CHECKED_IN: 'success',
  CHECKED_OUT: 'neutral',
  CANCELLED: 'danger',
  NO_SHOW: 'muted',
};
const permissions: Record<BookingTransitionAction, string> = {
  confirm: 'booking.booking.update',
  cancel: 'booking.booking.cancel',
  checkIn: 'booking.stay.check_in',
  checkOut: 'booking.stay.check_out',
};
const actionCopy = {
  confirm: 'Xác nhận đặt phòng',
  cancel: 'Hủy đặt phòng',
  checkIn: 'Nhận phòng thủ công',
  checkOut: 'Trả phòng',
} as const;
const dropCopy = {
  confirm: 'Thả để xác nhận đặt phòng',
  cancel: 'Thả để mở xác nhận hủy',
  checkIn: 'Thả để làm thủ tục nhận phòng',
  checkOut: 'Thả để làm thủ tục trả phòng',
} as const;
const searchable = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();

/** View composition only: collection and allowed transitions come from Booking, writes from existing workflows. */
export function BookingKanban({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  today,
  can,
  query,
  onResetSearch,
  active,
  narrow,
  busy,
  fullscreen,
  onFullscreen,
  onOpen,
  onTransition,
  searchField,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  today: string;
  can: (permission: string) => boolean;
  query: string;
  onResetSearch: () => void;
  active: boolean;
  narrow: boolean;
  busy: boolean;
  fullscreen: boolean;
  onFullscreen: () => void;
  onOpen: (id: string) => void;
  onTransition: (booking: BookingSummary, target: BookingStatus) => void;
  searchField: React.ReactNode;
}) {
  const { t, message, intl } = useConsoleText();
  const [from, setFrom] = useFollowingToday(today, (day) => day, followDay);
  const [until, setUntil] = useState<string | null>(null);
  const [source, setSource] = useState<BookingSource | ''>('');
  const [group, setGroup] = useState('status');
  const [filters, setFilters] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set(['CANCELLED', 'NO_SHOW']));
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [active]);
  const bookings = useQuery({
    ...bookingCollectionQueryOptions(client, sessionScope, accommodationId, {
      from,
      to: until ?? addDays(from, 6),
      source: source || undefined,
      includeOverdue: true,
    }),
    enabled: active,
  });
  const needle = searchable(query.trim());
  const items = (bookings.data ?? []).filter(
    (booking) =>
      !needle ||
      searchable(
        [booking.code, booking.bookerName, booking.stayingGuestName, ...(booking.roomCodes ?? [])].join(' '),
      ).includes(needle),
  );
  const byId = new Map(items.map((booking) => [booking.id, booking]));
  const transition = (booking: BookingSummary, destination: string) => {
    if (busy || bookings.isError || !active || !bookingStatuses.includes(destination as BookingStatus)) return null;
    const action = bookingTransitionAction(booking, destination as BookingStatus);
    return action && can(permissions[action]) ? action : null;
  };
  const grouping = (
    <div className={styles.group}>
      <SelectField
        appearance="popover"
        accessibilityLabel={t('Nhóm đặt phòng')}
        value={group}
        onValueChange={(value) => {
          setGroup(value);
          setCollapsed(new Set(value === 'status' ? ['CANCELLED', 'NO_SHOW'] : []));
        }}
        options={[
          { value: 'status', label: t('Nhóm: Trạng thái') },
          { value: 'source', label: t('Nhóm: Nguồn đặt') },
        ]}
      />
    </div>
  );
  const sourceFilter = (
    <div className={styles.source}>
      <SelectField
        appearance="popover"
        accessibilityLabel={t('Lọc theo nguồn')}
        value={source}
        onValueChange={(value) => setSource(value as BookingSource | '')}
        options={[
          { value: '', label: t('Tất cả nguồn') },
          ...bookingSources.map((value) => ({ value, label: message(bookingSourceLabels[value]) })),
        ]}
      />
    </div>
  );
  const columns: KanbanColumn[] = (group === 'status' ? bookingStatuses : bookingSources).map((id) => {
    const label =
      group === 'status'
        ? message(bookingStatusLabels[id as BookingStatus])
        : message(bookingSourceLabels[id as BookingSource]);
    const matching = items.filter((booking) => (group === 'status' ? booking.status : booking.source) === id);
    const ordered = group === 'status' && id === 'CONFIRMED' ? sortBookingsByCheckIn(matching) : matching;
    return {
      id,
      label,
      tone: group === 'status' ? tone[id as BookingStatus] : 'primary',
      navigateLabel: t('Xem cột {0}', label),
      collapsed: collapsed.has(id),
      toggleLabel: t(collapsed.has(id) ? 'Mở {0}' : 'Thu gọn {0}', label),
      items: ordered.map((booking) => {
        const codes = booking.roomCodes ?? [];
        const minutes = booking.holdExpiresAt
          ? Math.max(0, Math.ceil((Date.parse(booking.holdExpiresAt) - now) / 60000))
          : null;
        const guest = bookingSummaryGuest(booking);
        return {
          id: booking.id,
          title: guest.name ?? (guest.erased ? message(erasedPersonLabel) : t('Chưa có tên khách')),
          subtitle: booking.code,
          onOpen: () => onOpen(booking.id),
          actionLabel: t('Thao tác {0}', booking.code),
          dragLabel: t('Kéo {0}', booking.code),
          actions: [
            { label: t('Xem chi tiết'), onSelect: () => onOpen(booking.id) },
            ...bookingStatuses.flatMap((destination) => {
              const action = transition(booking, destination);
              return action
                ? [
                    {
                      label: t(actionCopy[action]),
                      destructive: action === 'cancel',
                      onSelect: () => onTransition(booking, destination),
                    },
                  ]
                : [];
            }),
          ],
          body: (
            <div className={styles.tags}>
              {codes.slice(0, 3).map((code) => (
                <span className={styles.room} key={code}>
                  {code}
                </span>
              ))}
              {codes.length > 3 && (
                <span className={styles.room} title={codes.slice(3).join(', ')}>
                  +{codes.length - 3}
                </span>
              )}
              {!codes.length && <span className={styles.unassigned}>{t('Chưa xếp phòng')}</span>}
              {booking.roomCount > codes.length && (
                <span className={styles.unassigned}>{t('{0} phòng', booking.roomCount)}</span>
              )}
              {group !== 'status' && (
                <span className={styles.status} data-tone={tone[booking.status]}>
                  {message(bookingStatusLabels[booking.status])}
                </span>
              )}
              {booking.status === 'HOLD' && minutes !== null && (
                <span className={styles.warning}>
                  {minutes > 0 ? t('Giữ chỗ còn {0} phút', minutes) : t('Đã hết hạn giữ chỗ')}
                </span>
              )}
              {booking.overdue && <span className={styles.warning}>{t('Quá giờ trả phòng')}</span>}
              {!!booking.pendingRoomCount && booking.status === 'CHECKED_IN' && (
                <span className={styles.warning}>{t('{0} phòng chờ nhận', booking.pendingRoomCount)}</span>
              )}
            </div>
          ),
          footer: (
            <div className={styles.cardFooter}>
              <span
                className={styles.dates}
                title={`${formatDate(booking.checkIn, intl, timeZone)} → ${formatDate(booking.checkOut, intl, timeZone)}`}
              >
                <Calendar size={14} color="$muted" />
                {formatZonedDate(booking.checkIn, intl, timeZone, false)} →{' '}
                {formatZonedDate(booking.checkOut, intl, timeZone, false)}
              </span>
              <span className={styles.sourcePill}>{message(bookingSourceLabels[booking.source])}</span>
            </div>
          ),
        };
      }),
    };
  });
  return (
    <section hidden={!active} className={styles.panel} aria-label={t('Kanban đặt phòng')}>
      <div className={styles.toolbar}>
        <div className={styles.range}>
          <DateRangePicker
            label={t('Ngày lưu trú')}
            value={{ start: from, end: until ?? addDays(from, 6) }}
            onValueChange={(range) => {
              setFrom(range?.start ?? today);
              setUntil(range?.end ?? null);
            }}
          />
        </div>
        {!narrow && sourceFilter}
        <div className={styles.right}>
          {!narrow && grouping}
          <Button intent="ghost" iconOnly compactIcon aria-label={t('Bộ lọc Kanban')} onPress={() => setFilters(true)}>
            <SlidersHorizontal size={18} />
          </Button>
          {!narrow && (
            <Button
              intent="ghost"
              iconOnly
              compactIcon
              aria-label={t(fullscreen ? 'Thoát chế độ tập trung' : 'Chế độ tập trung')}
              onPress={onFullscreen}
            >
              {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </Button>
          )}
        </div>
      </div>
      {active && filters && (
        <ContentDialog title={t('Bộ lọc Kanban')} closeLabel={t('Đóng')} onClose={() => setFilters(false)}>
          {searchField}
          {sourceFilter}
          {grouping}
          <Button
            intent="outline"
            onPress={() => {
              setFrom(today);
              setUntil(null);
              setSource('');
              onResetSearch();
            }}
          >
            {t('Đặt lại bộ lọc')}
          </Button>
        </ContentDialog>
      )}
      {bookings.isError && <ToastNotice eventKey={bookings.error}>{message(requestError(bookings.error))}</ToastNotice>}
      {bookings.isError && !bookings.data ? (
        <>
          <LoadFailedState message={t('Chưa tải được danh sách đặt phòng.')} onRetry={() => void bookings.refetch()} />
        </>
      ) : bookings.isPending ? (
        <Text muted>{t('Đang tải đặt phòng…')}</Text>
      ) : (
        <>
          {bookings.isError && (
            <LoadFailedState
              message={t('Chưa cập nhật được đặt phòng. Đang hiển thị dữ liệu đã tải trước đó.')}
              onRetry={() => void bookings.refetch()}
            />
          )}
          <DataView
            kind="kanban"
            board={{
              active: active,
              columns: columns,
              label: t('Kanban đặt phòng'),
              emptyLabel: query || source ? t('Không có đặt phòng phù hợp.') : t('Chưa có đặt phòng.'),
              onToggle: (id) =>
                setCollapsed((current) => {
                  const next = new Set(current);
                  if (!next.delete(id)) next.add(id);
                  return next;
                }),
              dropLabel: (id, destination) => {
                const booking = byId.get(id);
                const action = group === 'status' && booking && transition(booking, destination);
                return action ? t(dropCopy[action]) : null;
              },
              onDrop: (id, destination) => {
                const booking = byId.get(id);
                if (booking && transition(booking, destination)) onTransition(booking, destination as BookingStatus);
              },
            }}
          />
          <div className={styles.footer}>
            <span>
              {t(
                group === 'status'
                  ? 'Kéo thẻ để mở thao tác · Trạng thái cập nhật sau khi hoàn tất'
                  : 'Nhóm theo nguồn đặt · Dùng menu trên thẻ để thao tác',
              )}
            </span>
            <span>{bookings.isFetching ? t('Đang cập nhật…') : t('{0} đặt phòng', items.length)}</span>
          </div>
        </>
      )}
    </section>
  );
}
