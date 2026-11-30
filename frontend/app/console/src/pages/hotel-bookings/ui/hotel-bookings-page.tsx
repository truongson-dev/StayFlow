import { ConsoleDataWorkspace as DataWorkspace, ConsoleDataView as DataView } from '@/shared/ui';
import { ConsoleFilterFields } from '@/shared/ui';
import { useEffect, useRef, useState } from 'react';
import { useMediaQuery } from '@/shared/platform';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  DateRangePicker,
  DatePicker,
  SlidersHorizontal,
  StatusPill,
  Text,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  Maximize2,
  Minimize2,
  Plus,
  Info,
  type DateRange,
} from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { Pagination, SelectField, surfaceStyles as surface } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { addDays, erasedPersonLabel, formatBusinessDate, formatMoney } from '@repo/shared/lib';
import { roomTypeCollectionQueryOptions } from '@repo/entities/property';
import {
  bookingListQueryOptions,
  filterBookingAttention,
  bookingTransitionAction,
  bookingSourceLabels,
  bookingSources,
  bookingStatusLabels,
  bookingStatuses,
  tapeChartQueryOptions,
  unassignedRoomsQueryOptions,
  type BookingSource,
  type BookingStatus,
  type BookingSummary,
  type BookingAttention,
} from '@repo/entities/booking';
import { ManualBookingDialog, EditBookingDialog, BookingTransitionDialog } from '@/widgets/manual-booking';
import type { CheckOutProcessPort } from '@repo/features/check-out-process';
import { BookingCheckoutDialog } from '@/widgets/reservation-actions';
import { CheckoutSettlement } from '@/widgets/reservation-folio';
import { BookingDetailDrawer } from '@/widgets/booking-detail';
import { useConsoleText } from '@/shared/i18n';
import { bookingStatusTone, followDay, formatDate, requestError, useFollowingToday, useHotelToday } from '@/shared/lib';
import { tapeBoard } from '../model/tape';
import { calendarGroups, filterCalendar } from '../model/calendar-view';
import styles from './hotel-bookings.module.css';
import { BookingKanban } from './booking-kanban';
import { UnassignedRoomsIndicator } from './unassigned-rooms-indicator';
import { UnassignedRoomsDialog } from './unassigned-rooms-dialog';
import { DataWorkspaceSearch, type WorkspaceSearch, type WorkspaceView } from '@di/ui/data-workspace.web';

const PAGE_SIZE = 20;
const narrowQuery = '(max-width: 640px)';

/**
 * Booking board and reception actions, gated by the hotel's booking permissions.
 */
export function HotelBookingsPage({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  can,
  checkoutStaffId,
  processSteps,
  initialBookingId,
  onCloseBooking,
  managedStays,
  onOpenReservation,
  attention,
  onAttentionChange,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  /** IANA zone of the hotel; business dates and stay times are shown in it. */
  timeZone: string;
  can: (permission: string) => boolean;
  checkoutStaffId?: string;
  /** Where the checkout dialog reports the moments it shows to the BPMN process log. */
  processSteps: CheckOutProcessPort;
  initialBookingId?: string;
  onCloseBooking?: () => void;
  managedStays: boolean;
  onOpenReservation?: (reservationId: string, tab?: 'services') => void;
  attention?: BookingAttention;
  onAttentionChange?: (attention?: BookingAttention) => void;
}) {
  const { t, message, intl } = useConsoleText();
  const deps = { client, sessionScope, accommodationId };
  const queryClient = useQueryClient();
  // The hotel's day, turning over at its midnight; a tape still opened on the old day moves on with it.
  const today = useHotelToday(timeZone);
  const [from, setFrom] = useFollowingToday(today, (day) => day, followDay);
  const [view, setView] = useState<'calendar' | 'list' | 'kanban'>('calendar');
  const [kanbanQuery, setKanbanQuery] = useState('');
  const [transition, setTransition] = useState<{ bookingId: string; target: BookingStatus } | null>(null);
  const [days, setDays] = useState(7);
  const narrow = useMediaQuery(narrowQuery);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [calendarQuery, setCalendarQuery] = useState('');
  const [roomType, setRoomType] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [unassignedOpen, setUnassignedOpen] = useState(false);
  const workspace = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const changed = () => setFullscreen(document.fullscreenElement === workspace.current);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);
  const to = addDays(from, days - 1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [source, setSource] = useState<BookingSource | ''>('');
  const [range, setRange] = useState<DateRange | null>(null);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | undefined>(initialBookingId);
  useEffect(() => setOpen(initialBookingId), [initialBookingId]);
  const [editing, setEditing] = useState(false);
  const [manual, setManual] = useState<{ bookingId?: string } | null>(null);
  // The previous window and page stay on screen while the next one loads.
  const tape = useQuery({
    ...tapeChartQueryOptions(
      client,
      sessionScope,
      accommodationId,
      attention ? undefined : from,
      attention ? undefined : to,
    ),
    enabled: view === 'calendar',
    placeholderData: keepPreviousData,
  });
  const list = useQuery({
    ...bookingListQueryOptions(client, sessionScope, accommodationId, {
      q,
      status: status || undefined,
      source: source || undefined,
      from: range?.start,
      to: range?.end,
      page,
      size: PAGE_SIZE,
    }),
    enabled: view === 'list',
    placeholderData: keepPreviousData,
  });
  // Every room stay still without a number, whatever the week or filters; external PMS hotels have no native stays.
  const unassigned = useQuery({
    ...unassignedRoomsQueryOptions(client, sessionScope, accommodationId),
    enabled: managedStays,
  });
  const types = useQuery({
    ...roomTypeCollectionQueryOptions(deps, { includeInactive: true }),
    enabled: can('property.room_type.read'),
  });
  const typeName = (id: string) => types.data?.find((type) => type.id === id)?.name;
  // Room prices are folio money: the backend sends them only with billing.folio.read (decision I9).
  const priced = can('billing.folio.read');
  const calendarFrom = attention && tape.data ? tape.data.from : from;
  const calendarToday = attention && tape.data ? tape.data.from : today;
  const calendarDays = attention ? 1 : days;
  const leaveAttention = () => onAttentionChange?.(undefined);
  // Overdue stays are measured against the time the board was read, so they stay put between refreshes.
  const board = tape.data
    ? tapeBoard(
        filterBookingAttention(tape.data, attention),
        timeZone,
        { message, roomType: typeName },
        { today: calendarToday, now: new Date(tape.dataUpdatedAt || Date.now()) },
      )
    : null;
  const calendar = board ? filterCalendar(board, calendarQuery, roomType) : null;
  const sections = calendarGroups(calendar?.rooms ?? []);
  const allCollapsed = sections.length > 0 && sections.every((section) => collapsed.has(section.id));
  const toggleSection = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const date = (instant: string) => formatDate(instant, intl, timeZone);
  const filtering = !!(q.trim() || status || source || range);
  const refine = (apply: () => void) => {
    apply();
    setPage(0);
  };
  const search: WorkspaceSearch =
    view === 'list'
      ? {
          label: t('Tìm mã đặt phòng hoặc tên khách'),
          placeholder: t('Tìm mã đặt phòng hoặc tên khách…'),
          value: q,
          onChange: (value) => refine(() => setQ(value)),
          maxLength: 100,
        }
      : {
          label: t('Tìm phòng, khách, mã đặt phòng'),
          placeholder: t('Tìm phòng, khách, mã đặt phòng…'),
          value: view === 'kanban' ? kanbanQuery : calendarQuery,
          onChange: (value) => {
            if (view === 'kanban') setKanbanQuery(value);
            else {
              setCalendarQuery(value);
              setCollapsed(new Set());
            }
          },
          maxLength: 100,
          hideOnMobile: true,
        };
  const searchField = <DataWorkspaceSearch {...search} />;
  const calendarTypeFilter = (
    <div className={styles.filter}>
      <SelectField
        appearance="popover"
        accessibilityLabel={t('Lọc theo hạng phòng')}
        value={roomType}
        onValueChange={setRoomType}
        options={[
          { value: '', label: t('Tất cả hạng phòng') },
          ...(types.data ?? []).map((type) => ({ value: type.id, label: type.name })),
        ]}
      />
    </div>
  );
  const calendarFilters = (
    <>
      <div className={styles.filter}>
        <SelectField
          appearance="popover"
          accessibilityLabel={t('Lọc theo trạng thái nghiệp vụ')}
          value={attention ?? ''}
          onValueChange={(value) =>
            onAttentionChange?.(value === 'RESERVED' || value === 'ARRIVING' ? value : undefined)
          }
          options={[
            { value: '', label: t('Tất cả trạng thái nghiệp vụ') },
            { value: 'RESERVED', label: t('Chờ nhận phòng') },
            { value: 'ARRIVING', label: t('Sắp đến hôm nay') },
          ]}
        />
      </div>
      {types.data?.length ? calendarTypeFilter : null}
    </>
  );
  const calendarOptions = (
    <>
      <span title={allCollapsed ? t('Mở rộng tất cả') : t('Thu gọn tất cả')}>
        <Button
          intent="ghost"
          iconOnly={!narrow}
          compactIcon={!narrow}
          aria-label={allCollapsed ? t('Mở rộng tất cả') : t('Thu gọn tất cả')}
          disabled={!sections.length}
          onPress={() => setCollapsed(allCollapsed ? new Set() : new Set(sections.map((section) => section.id)))}
        >
          {narrow ? (
            allCollapsed ? (
              t('Mở rộng tất cả')
            ) : (
              t('Thu gọn tất cả')
            )
          ) : allCollapsed ? (
            <ChevronRight size={16} strokeWidth={1.5} />
          ) : (
            <ChevronDown size={16} strokeWidth={1.5} />
          )}
        </Button>
      </span>
      <div className={styles.scaleSelect}>
        <SelectField
          appearance="popover"
          accessibilityLabel={t('Số ngày hiển thị')}
          value={String(calendarDays)}
          onValueChange={(value) => {
            setDays(Number(value));
            if (attention) leaveAttention();
          }}
          options={(attention ? [1, 7, 14, 30] : [7, 14, 30]).map((value) => ({
            value: String(value),
            label: t('{0} ngày', value),
          }))}
        />
      </div>
    </>
  );
  const calendarContent = (
    <>
      <div className={styles.calendarToolbar} data-console-toolbar="true">
        <div className={styles.navigation}>
          <div className={styles.stepper} role="group" aria-label={t('Điều hướng lịch phòng')}>
            <Button
              intent="ghost"
              iconOnly
              compactIcon
              aria-label={t('Khoảng trước')}
              onPress={() => {
                setFrom(addDays(calendarFrom, -calendarDays));
                if (attention) leaveAttention();
              }}
            >
              <ChevronLeft size={18} strokeWidth={1.5} />
            </Button>
            <Button
              intent="ghost"
              compactAction
              disabled={calendarFrom === today}
              onPress={() => {
                setFrom(today);
                if (attention) leaveAttention();
              }}
            >
              {t('Hôm nay')}
            </Button>
            <Button
              intent="ghost"
              iconOnly
              compactIcon
              aria-label={t('Khoảng sau')}
              onPress={() => {
                setFrom(addDays(calendarFrom, calendarDays));
                if (attention) leaveAttention();
              }}
            >
              <ChevronRight size={18} strokeWidth={1.5} />
            </Button>
          </div>
          <div className={styles.date}>
            <DatePicker
              appearance="toolbar"
              label={t('Khoảng ngày trên lịch')}
              value={calendarFrom}
              onValueChange={(value) => {
                setFrom(value);
                if (attention) leaveAttention();
              }}
              formatDate={(value) =>
                narrow
                  ? formatBusinessDate(value, intl, false)
                  : `${formatBusinessDate(value, intl)} – ${formatBusinessDate(addDays(value, calendarDays - 1), intl)}`
              }
            />
          </div>
          {narrow && (
            <Button
              intent={calendarQuery || roomType || attention ? 'secondary' : 'ghost'}
              iconOnly
              aria-label={t('Bộ lọc')}
              aria-haspopup="dialog"
              onPress={() => setFiltersOpen(true)}
            >
              <SlidersHorizontal size={18} />
            </Button>
          )}
          <div className={styles.scale}>
            {!narrow && calendarOptions}
            <Button
              intent="ghost"
              iconOnly
              compactIcon
              aria-label={fullscreen ? t('Thu nhỏ lịch') : t('Mở rộng lịch')}
              onPress={() => {
                void (fullscreen ? document.exitFullscreen() : workspace.current?.requestFullscreen())?.catch(
                  () => undefined,
                );
              }}
            >
              {fullscreen ? <Minimize2 size={18} strokeWidth={1.5} /> : <Maximize2 size={18} strokeWidth={1.5} />}
            </Button>
          </div>
        </div>
      </div>
      {tape.isPending && <Text muted>{t('Đang tải lịch phòng…')}</Text>}
      {tape.isError && (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: () => void tape.refetch() }} eventKey={tape.error}>
            {message(requestError(tape.error))}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được lịch phòng.')} onRetry={() => void tape.refetch()} />
        </>
      )}
      {board && calendar && (
        <DataView
          kind="gantt"
          timeline={{
            label: t('Lịch phòng từ {0}', calendarFrom),
            from: calendarFrom,
            days: calendarDays,
            rooms: calendar.rooms.map((room) => ({
              ...room,
              segments: room.segments.map((segment) => ({
                ...segment,
                readOnly:
                  segment.readOnly || (board.targetOf.get(segment.id)?.kind === 'reservation' && !onOpenReservation),
              })),
            })),
            unassigned: calendar.unassigned.map((segment) => ({
              ...segment,
              ...(segment.roomTypeIds.length > 1 ? { badge: t('{0} phòng', segment.roomTypeIds.length) } : {}),
            })),
            viewportHeight: 'remaining',
            compact: true,
            dayWidth: 112,
            roomColumnWidth: narrow ? 72 : 152,
            groups: sections.map((section) => ({
              ...section,
              label: `${section.name ?? t('Chưa rõ hạng phòng')} · ${t('{0} phòng', section.roomIds.length)}`,
              collapsed: collapsed.has(section.id),
            })),
            footer: (
              <div className={styles.summary}>
                <span>{t('{0} / {1} phòng', calendar?.rooms.length ?? 0, board?.rooms.length ?? 0)}</span>
                {tape.data && !tape.data.reservationHistory.complete && (
                  <span className={styles.history}>
                    <Info size={14} color="$actionMutedThemed" />
                    {tape.data.reservationHistory.knownFrom
                      ? t('Lịch sử lưu trú chưa đầy đủ trước {0}.', date(tape.data.reservationHistory.knownFrom))
                      : t('Lịch sử lưu trú chưa đầy đủ.')}
                  </span>
                )}
                {(calendarQuery || roomType) && (
                  <Button
                    intent="link"
                    onPress={() => {
                      setCalendarQuery('');
                      setRoomType('');
                    }}
                  >
                    {t('Xóa bộ lọc')}
                  </Button>
                )}
                {calendar?.rooms.length === 0 && <span>{t('Không có phòng phù hợp.')}</span>}
              </div>
            ),
            onGroupToggle: toggleSection,
            unassignedLabel: t('Chưa xếp phòng'),
            roomColumnLabel: t('Phòng'),
            toneLabels: {
              tentative: message(bookingStatusLabels.HOLD),
              upcoming: message(bookingStatusLabels.CONFIRMED),
              active: message(bookingStatusLabels.CHECKED_IN),
              finished: message(bookingStatusLabels.CHECKED_OUT),
              blocked: t('Bảo trì'),
            },
            today: calendarToday,
            locale: intl,
            onSegmentPress: (segment) => {
              const target = board.targetOf.get(segment.id);
              if (target?.kind === 'booking') setOpen(target.bookingId);
              else if (target?.kind === 'reservation') onOpenReservation?.(target.reservationId);
            },
          }}
        />
      )}
    </>
  );
  const listFilters = (
    <>
      <div className={surface.filter}>
        <SelectField
          appearance="popover"
          accessibilityLabel={t('Lọc theo trạng thái')}
          value={status}
          onValueChange={(value) => refine(() => setStatus(value as BookingStatus | ''))}
          options={[
            { value: '', label: t('Tất cả trạng thái') },
            ...bookingStatuses.map((code) => ({ value: code, label: message(bookingStatusLabels[code]) })),
          ]}
        />
      </div>
      <div className={surface.filter}>
        <SelectField
          appearance="popover"
          accessibilityLabel={t('Lọc theo nguồn')}
          value={source}
          onValueChange={(value) => refine(() => setSource(value as BookingSource | ''))}
          options={[
            { value: '', label: t('Tất cả nguồn') },
            ...bookingSources.map((code) => ({ value: code, label: message(bookingSourceLabels[code]) })),
          ]}
        />
      </div>
      <div className={surface.filterRange}>
        <DateRangePicker
          label={t('Ngày lưu trú')}
          value={range}
          onValueChange={(value) => refine(() => setRange(value))}
        />
      </div>
    </>
  );
  const listContent = (
    <>
      {list.isError ? (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: () => void list.refetch() }} eventKey={list.error}>
            {message(requestError(list.error))}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được danh sách đặt phòng.')} onRetry={() => void list.refetch()} />
        </>
      ) : list.isPending ? (
        <Text muted>{t('Đang tải đặt phòng…')}</Text>
      ) : (
        <DataView
          kind="list"
          table={{
            filtered: filtering,
            emptyMessage: t('Chưa có đặt phòng.'),
            fit: true,
            label: priced
              ? t('Mã, Khách đặt, Nhận phòng, Trả phòng, Số phòng, Tiền phòng, Nguồn, Trạng thái')
              : t('Mã, Khách đặt, Nhận phòng, Trả phòng, Số phòng, Nguồn, Trạng thái'),
            rows: list.data.items,
            rowKey: (booking) => booking.id,
            columns: [
              {
                key: 'code',
                title: t('Mã'),
                width: 130,
                render: (booking) => (
                  <Button intent="link" justifyContent="flex-start" onPress={() => setOpen(booking.id)}>
                    {booking.code}
                  </Button>
                ),
              },
              {
                key: 'booker',
                title: t('Khách đặt'),
                width: 190,
                render: (booking) => (
                  <Text numberOfLines={1}>
                    {booking.bookerErased ? message(erasedPersonLabel) : (booking.bookerName ?? '—')}
                  </Text>
                ),
              },
              {
                key: 'checkIn',
                title: t('Nhận phòng'),
                width: 130,
                render: (booking) => <Text>{date(booking.checkIn)}</Text>,
              },
              {
                key: 'checkOut',
                title: t('Trả phòng'),
                width: 130,
                render: (booking) => <Text>{date(booking.checkOut)}</Text>,
              },
              {
                key: 'rooms',
                title: t('Số phòng'),
                width: 90,
                align: 'right',
                render: (booking) => <Text>{booking.roomCount}</Text>,
              },
              ...(priced
                ? [
                    {
                      key: 'total',
                      title: t('Tiền phòng'),
                      width: 140,
                      align: 'right' as const,
                      render: (booking: BookingSummary) => (
                        <Text>{booking.roomsTotal === null ? '—' : formatMoney(booking.roomsTotal, intl)}</Text>
                      ),
                    },
                  ]
                : []),
              {
                key: 'source',
                title: t('Nguồn'),
                width: 140,
                render: (booking) => <Text numberOfLines={1}>{message(bookingSourceLabels[booking.source])}</Text>,
              },
              {
                key: 'status',
                title: t('Trạng thái'),
                width: 150,
                render: (booking) => (
                  <StatusPill compact tone={bookingStatusTone(booking.status)}>
                    {message(bookingStatusLabels[booking.status])}
                  </StatusPill>
                ),
              },
            ],
          }}
        />
      )}
      <div data-console-toolbar="true" className={surface.footer}>
        <span>{filtering && list.data?.items.length === 0 ? t('Không có đặt phòng phù hợp.') : null}</span>
        {filtering && (
          <Button
            intent="link"
            onPress={() =>
              refine(() => {
                setQ('');
                setStatus('');
                setSource('');
                setRange(null);
              })
            }
          >
            {t('Xóa bộ lọc')}
          </Button>
        )}
        <Pagination
          page={page}
          size={PAGE_SIZE}
          hasNext={!!list.data?.hasNext}
          disabled={list.isFetching}
          onPage={(next) => setPage(Math.max(0, next))}
        />
      </div>
    </>
  );
  return (
    <DataWorkspace
      ref={workspace}
      label={t('Chế độ xem đặt phòng')}
      value={view}
      onValueChange={(next) => {
        setView(next);
        if (attention && next !== 'calendar') leaveAttention();
      }}
      search={search}
      filters={
        view === 'list' || view === 'calendar' ? (
          <ConsoleFilterFields>{view === 'list' ? listFilters : calendarFilters}</ConsoleFilterFields>
        ) : undefined
      }
      actions={
        <>
          {managedStays && (
            <UnassignedRoomsIndicator count={unassigned.data?.total} onPress={() => setUnassignedOpen(true)} />
          )}
          {managedStays && can('booking.booking.create') && (
            <Button
              compactAction
              iconOnly={narrow && view !== 'kanban'}
              aria-label={t('Tạo đặt phòng')}
              onPress={() => setManual({})}
            >
              <Plus size={18} strokeWidth={1.5} color="$primaryForeground" />
              {(!narrow || view === 'kanban') && t('Tạo đặt phòng')}
            </Button>
          )}
        </>
      }
      views={
        [
          {
            value: 'calendar',
            kind: 'gantt',
            label: t('Lịch phòng'),
            keepMounted: true,
            render: () => calendarContent,
          },
          { value: 'list', kind: 'list', label: t('Danh sách'), keepMounted: true, render: () => listContent },
          {
            value: 'kanban',
            kind: 'kanban',
            label: t('Kanban'),
            keepMounted: true,
            render: (active) => (
              <BookingKanban
                {...deps}
                timeZone={timeZone}
                today={today}
                can={can}
                query={kanbanQuery}
                onResetSearch={() => setKanbanQuery('')}
                active={active}
                narrow={narrow}
                busy={!!transition || !!manual || !!open}
                fullscreen={fullscreen}
                onFullscreen={() => {
                  void (fullscreen ? document.exitFullscreen() : workspace.current?.requestFullscreen())?.catch(
                    () => undefined,
                  );
                }}
                onOpen={setOpen}
                searchField={searchField}
                onTransition={(booking, target) => {
                  const action = bookingTransitionAction(booking, target);
                  if (action === 'checkIn') setManual({ bookingId: booking.id });
                  else if (action) setTransition({ bookingId: booking.id, target });
                }}
              />
            ),
          },
        ] satisfies WorkspaceView<unknown, 'calendar' | 'list' | 'kanban'>[]
      }
    >
      {narrow && filtersOpen && (
        <ContentDialog title={t('Bộ lọc')} closeLabel={t('Đóng')} onClose={() => setFiltersOpen(false)}>
          {searchField}
          <div className={styles.mobileFilters}>
            {calendarFilters}
            {calendarOptions}
          </div>
        </ContentDialog>
      )}
      {managedStays && unassignedOpen && (
        <UnassignedRoomsDialog
          list={unassigned.data}
          error={unassigned.error}
          timeZone={timeZone}
          roomTypeName={typeName}
          onRetry={() => void unassigned.refetch()}
          onOpen={(bookingId) => {
            setUnassignedOpen(false);
            setOpen(bookingId);
          }}
          onClose={() => setUnassignedOpen(false)}
        />
      )}
      {transition &&
        (transition.target === 'CHECKED_OUT' ? (
          <BookingCheckoutDialog
            checkoutStaffId={checkoutStaffId}
            processSteps={processSteps}
            {...deps}
            key={transition.bookingId}
            bookingId={transition.bookingId}
            timeZone={timeZone}
            can={can}
            onClose={() => setTransition(null)}
            onOpenServices={
              onOpenReservation
                ? (id) => {
                    setTransition(null);
                    onOpenReservation(id, 'services');
                  }
                : undefined
            }
            renderSettlement={(options) => (
              <CheckoutSettlement
                {...options}
                dependencies={{ ...deps, queryClient }}
                can={can}
                timeZone={timeZone}
                onOpenServices={
                  onOpenReservation
                    ? (id) => {
                        setTransition(null);
                        onOpenReservation(id, 'services');
                      }
                    : undefined
                }
              />
            )}
          />
        ) : (
          <BookingTransitionDialog
            {...deps}
            key={`${transition.bookingId}-${transition.target}`}
            {...transition}
            can={can}
            onClose={() => setTransition(null)}
          />
        ))}
      {manual && (
        <ManualBookingDialog
          client={client}
          sessionScope={sessionScope}
          accommodationId={accommodationId}
          timeZone={timeZone}
          managedStays={managedStays}
          can={can}
          bookingId={manual.bookingId}
          onClose={() => setManual(null)}
          onCreated={(id) => {
            setManual(null);
            setOpen(id);
          }}
        />
      )}
      {open && !editing && (
        <BookingDetailDrawer
          client={client}
          sessionScope={sessionScope}
          accommodationId={accommodationId}
          bookingId={open}
          onOpenReservation={onOpenReservation}
          onEdit={can('booking.booking.update') ? () => setEditing(true) : undefined}
          timeZone={timeZone}
          roomTypeName={(id) => typeName(id) ?? id}
          onCheckOut={
            can('booking.stay.check_out')
              ? () => {
                  setTransition({ bookingId: open, target: 'CHECKED_OUT' });
                  setOpen(undefined);
                }
              : undefined
          }
          onCheckIn={
            can('booking.stay.check_in')
              ? () => {
                  setManual({ bookingId: open });
                  setOpen(undefined);
                }
              : undefined
          }
          onClose={() => {
            setOpen(undefined);
            if (initialBookingId) onCloseBooking?.();
          }}
        />
      )}
      {open && editing && (
        <EditBookingDialog
          client={client}
          sessionScope={sessionScope}
          accommodationId={accommodationId}
          bookingId={open}
          timeZone={timeZone}
          can={can}
          managedStays={managedStays}
          onOpenReservation={onOpenReservation}
          onClose={() => setEditing(false)}
        />
      )}
    </DataWorkspace>
  );
}
