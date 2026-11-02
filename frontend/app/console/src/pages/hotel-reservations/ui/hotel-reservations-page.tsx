import { ConsoleDataWorkspace as DataWorkspace } from '@/shared/ui';
import { ConsoleFilterFields } from '@/shared/ui';
import { useEffect, useMemo, useState } from 'react';
import { useMediaQuery } from '@/shared/platform';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bed,
  ActiveFilters,
  OnboardingAnchor,
  Button,
  LoadFailedState,
  Plus,
  RefreshCw,
  StatusPill,
  Tabs,
  Text,
  ToastNotice,
  User,
  YStack,
} from '@di/ui';

import type { ResourceGridItem } from '@di/ui/resource-grid.web';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { DesktopOverlay, SelectField } from '@di/ui/desktop.web';
import {
  floorCollectionQueryOptions,
  roomCollectionQueryOptions,
  roomStatusCollectionQueryOptions,
  roomTypeCollectionQueryOptions,
} from '@repo/entities/property';
import {
  managedReservationSnapshotQueryOptions,
  managedReservationTiming,
  managedReservationCardNotice,
  managedReservationGuestLabel,
  type ManagedReservation,
} from '@repo/entities/reservation';
import { formatZonedDate, formatZonedTimeDate } from '@repo/shared/lib';
import type { HttpClient } from '@repo/shared/api';
import type { CheckOutProcessPort } from '@repo/features/check-out-process';
import { ReservationDetailPanel, type ReservationDetailTab } from '@/widgets/reservation-detail';
import { ReservationActionDialog, type ReservationAction } from '@/widgets/reservation-actions';
import { ReservationFolioDialog, CheckoutSettlement } from '@/widgets/reservation-folio';
import { ReservationServicesPanel } from '@/widgets/reservation-services';
import { useConsoleText } from '@/shared/i18n';
import { requestError, roomStatusLabel, roomStatusTone, useActiveScope, useHotelToday } from '@/shared/lib';
import { filterRack, filterStays, roomRack, type RackRoom, type ReservationStatusFilter } from '../model/room-rack';
import { ReservationList } from './reservation-list';
import styles from './hotel-reservations.module.css';

const desktopQuery = '(min-width: 1100px)';

/** The PMS room rack composes physical rooms and actual stays; all writes remain shared feature workflows. */
export function HotelReservationsPage({
  client,
  sessionScope,
  accommodationId,
  getScope,
  timeZone: propertyTimeZone,
  timeZoneKnown = true,
  nativePms: propertyNativePms = false,
  nativePmsKnown = false,
  can,
  checkoutStaffId,
  processSteps,
  initialReservationId,
  initialDetailTab = 'stay',
  initialStatus = 'all',
  onOpenReservation,
  onCloseReservation,
  onOpenBooking,
  onOpenInventory,
  onOpenInvoices,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  getScope: () => string | null;
  timeZone: string;
  timeZoneKnown?: boolean;
  nativePms?: boolean;
  nativePmsKnown?: boolean;
  can: (permission: string) => boolean;
  checkoutStaffId?: string;
  processSteps: CheckOutProcessPort;
  initialReservationId?: string;
  initialDetailTab?: 'stay' | 'account' | 'services';
  initialStatus?: ReservationStatusFilter;
  onOpenReservation: (id: string, tab?: 'account' | 'services') => void;
  onCloseReservation: () => void;
  onOpenBooking?: (id: string) => void;
  onOpenInventory?: () => void;
  onOpenInvoices?: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const activeScope = useActiveScope(getScope);
  const deps = { client, sessionScope, accommodationId };
  const writeDeps = { ...deps, queryClient, getScope: activeScope };
  const [foreground, setForeground] = useState(true);
  useEffect(() => {
    const changed = () => setForeground(document.visibilityState === 'visible');
    changed();
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, []);
  const [history, setHistory] = useState(false);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [query, setQuery] = useState('');
  const [floorId, setFloorId] = useState('');
  const [roomTypeId, setRoomTypeId] = useState('');
  const [status, setStatus] = useState<ReservationStatusFilter>(initialStatus);
  useEffect(() => setStatus(initialStatus), [initialStatus]);
  const [selected, setSelected] = useState(initialReservationId);
  useEffect(() => setSelected(initialReservationId), [initialReservationId]);
  const [detailTab, setDetailTab] = useState<ReservationDetailTab>(initialDetailTab);
  useEffect(() => setDetailTab(initialDetailTab), [initialDetailTab]);
  const [action, setAction] = useState<ReservationAction | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [receivedReservationId, setReceivedReservationId] = useState<string | null>(null);
  const [roomChoice, setRoomChoice] = useState<RackRoom | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const desktop = useMediaQuery(desktopQuery);
  const readable = can('reservation.reservation.read');
  const catalogReadable = can('property.room.read') && can('property.room_status.read');
  const namesReadable = can('guest.identity.read');
  const stays = useQuery({
    ...managedReservationSnapshotQueryOptions(client, sessionScope, accommodationId, { inHouse: !history }),
    enabled: readable,
    refetchInterval: foreground ? 30_000 : false,
    refetchIntervalInBackground: false,
  });
  const rooms = useQuery({
    ...roomCollectionQueryOptions(deps, { includeInactive: true }),
    enabled: !history && catalogReadable,
  });
  const statuses = useQuery({
    ...roomStatusCollectionQueryOptions(deps, { includeInactive: true }),
    enabled: !history && catalogReadable,
  });
  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([stays.refetch(), ...(catalogReadable ? [rooms.refetch(), statuses.refetch()] : [])]);
    } finally {
      setRefreshing(false);
    }
  };
  const types = useQuery({
    ...roomTypeCollectionQueryOptions(deps, { includeInactive: true }),
    enabled: can('property.room_type.read'),
  });
  const floors = useQuery({
    ...floorCollectionQueryOptions(deps, { includeInactive: true }),
    enabled: !history && catalogReadable && can('property.floor.read'),
  });
  const actualTimeZone = stays.data?.timeZone || (timeZoneKnown ? propertyTimeZone : undefined);
  const timeZone = actualTimeZone ?? 'UTC';
  const knownTimeZone = !!actualTimeZone;
  const today = useHotelToday(timeZone);
  const actualStays = useMemo(
    () =>
      (readable && !stays.isError ? (stays.data?.items ?? []) : []).map((stay) =>
        namesReadable ? stay : { ...stay, occupants: stay.occupants.map((person) => ({ ...person, fullName: null })) },
      ),
    [stays.data?.items, stays.isError, readable, namesReadable],
  );
  const rack = useMemo(
    () => roomRack(rooms.data ?? [], actualStays, statuses.data ?? [], types.data ?? [], floors.data ?? []),
    [rooms.data, actualStays, statuses.data, types.data, floors.data],
  );
  const gridAvailable =
    !history &&
    readable &&
    stays.isSuccess &&
    catalogReadable &&
    rooms.isSuccess &&
    statuses.isSuccess &&
    rack.unmatched.length === 0;
  const gridActive = gridAvailable && view === 'grid';
  const activeStatus = !gridActive && ['ready', 'dirty', 'maintenance'].includes(status) ? 'all' : status;
  const unknownDueFilter = activeStatus === 'due-out' && !knownTimeZone;
  const filter = { query, roomTypeId, status: activeStatus, today, timeZone };
  const shownRooms = unknownDueFilter ? [] : filterRack(rack.rooms, { ...filter, floorId });
  const shownStays = useMemo(
    () =>
      unknownDueFilter
        ? []
        : filterStays(actualStays, { query, roomTypeId, status: history ? 'all' : activeStatus, today, timeZone }),
    [actualStays, unknownDueFilter, query, roomTypeId, history, activeStatus, today, timeZone],
  );
  const selectStay = (id: string, tab: ReservationDetailTab = 'stay') => {
    if (activeScope() !== sessionScope) return;
    setSelected(id);
    setDetailTab(tab);
    onOpenReservation(id, tab === 'account' || tab === 'services' ? tab : undefined);
  };
  const closeDetail = () => {
    if (activeScope() !== sessionScope) return;
    setSelected(undefined);
    onCloseReservation();
  };
  const closeAction = () => {
    setAction(null);
    setReceivedReservationId(null);
    if (receivedReservationId) selectStay(receivedReservationId);
  };
  const guest = (stay: ManagedReservation) => {
    const label = managedReservationGuestLabel(stay, can('guest.identity.read'));
    return label.name ?? message(label.missing);
  };
  const timing = (stay: ManagedReservation) => managedReservationTiming(stay, { today, timeZone });
  const actualNativePms = stays.data?.nativePms ?? (nativePmsKnown && propertyNativePms);
  const canReceive = actualNativePms && can('booking.stay.check_in') && catalogReadable && knownTimeZone;
  const openRoom = (entry: RackRoom) => {
    if (entry.stays.length === 1) selectStay(entry.stays[0]!.id);
    else if (entry.stays.length > 1) setRoomChoice(entry);
    else if (entry.room.isActive && entry.status?.code === 'READY' && canReceive)
      setAction({ kind: 'receive', roomId: entry.room.id });
  };
  const gridItems: ResourceGridItem[] = shownRooms.map((entry) => {
    const stay = entry.stays.length === 1 ? entry.stays[0] : undefined;
    const when = stay ? timing(stay) : undefined;
    const notice = stay
      ? managedReservationCardNotice(stay, when?.kind === 'due-out' && !knownTimeZone ? undefined : when?.kind)
      : null;
    const stage = stay?.checkoutStage ? notice : null;
    const clickable = entry.stays.length > 0 || (entry.room.isActive && entry.status?.code === 'READY' && canReceive);
    const physical = entry.room.isActive
      ? entry.status
        ? roomStatusLabel(entry.status.code, entry.status.name, t)
        : t('Chưa có trạng thái')
      : t('Ngừng sử dụng');
    return {
      id: entry.room.id,
      label: t('Phòng {0}, {1}', entry.room.code, physical),
      title: entry.room.code,
      subtitle: entry.type?.name ?? stay?.roomTypeName,
      status: stage
        ? { label: message(stage.label), tone: stage.tone }
        : { label: physical, tone: entry.room.isActive ? roomStatusTone(entry.status?.code ?? '') : 'neutral' },
      selected: !!selected && entry.stays.some((current) => current.id === selected),
      content: (
        <div className={styles.cardLine}>
          {entry.stays.length ? <User size={14} /> : <Bed size={14} />}
          <span>
            {stay
              ? guest(stay)
              : entry.stays.length > 1
                ? t('{0} lượt lưu trú', entry.stays.length)
                : entry.status?.code === 'READY'
                  ? t('Phòng trống')
                  : physical}
          </span>
        </div>
      ),
      period: stay
        ? {
            start: formatZonedDate(stay.checkIn, intl, timeZone, false),
            end: formatZonedDate(stay.checkOut, intl, timeZone, false),
            description: `${formatZonedTimeDate(stay.checkIn, intl, timeZone)} → ${formatZonedTimeDate(stay.checkOut, intl, timeZone)}`,
          }
        : undefined,
      footer: !stage && notice ? <StatusPill tone={notice.tone}>{message(notice.label)}</StatusPill> : undefined,
      onPress: clickable ? () => openRoom(entry) : undefined,
    };
  });
  const groups = [...new Set(shownRooms.map((entry) => entry.room.floorId))].map((id) => ({
    id,
    label: shownRooms.find((entry) => entry.room.floorId === id)?.floor?.name ?? t('Chưa phân tầng'),
    itemIds: shownRooms.filter((entry) => entry.room.floorId === id).map((entry) => entry.room.id),
    collapsed: collapsed.has(id),
  }));
  const filterLabels: { value: ReservationStatusFilter; label: string; count: number }[] = [
    { value: 'all', label: t('Tất cả'), count: gridActive ? rack.rooms.length : actualStays.length },
    ...(gridActive
      ? [
          {
            value: 'ready' as const,
            label: t('Sẵn sàng'),
            count: filterRack(rack.rooms, { ...filter, query: '', roomTypeId: '', floorId: '', status: 'ready' })
              .length,
          },
        ]
      : []),
    { value: 'in-house', label: t('Đang ở'), count: actualStays.filter((stay) => stay.status === 'IN_HOUSE').length },
    ...(knownTimeZone
      ? [
          {
            value: 'due-out' as const,
            label: t('Sắp trả'),
            count: actualStays.filter((stay) => timing(stay).kind === 'due-out').length,
          },
        ]
      : []),
    { value: 'overdue', label: t('Quá hạn'), count: actualStays.filter((stay) => stay.overdue).length },
    ...(gridActive
      ? [
          {
            value: 'dirty' as const,
            label: t('Cần dọn dẹp'),
            count: rack.rooms.filter((entry) => entry.status?.code === 'DIRTY').length,
          },
          {
            value: 'maintenance' as const,
            label: t('Bảo trì'),
            count: rack.rooms.filter((entry) => entry.status?.code === 'MAINTENANCE').length,
          },
        ]
      : []),
  ];
  const selectedFloor = gridActive && floorId ? floors.data?.find((floor) => floor.id === floorId) : undefined;
  const selectedStatus =
    !history && activeStatus !== 'all' ? filterLabels.find((item) => item.value === activeStatus) : undefined;
  const selectedRoomType = roomTypeId ? types.data?.find((type) => type.id === roomTypeId) : undefined;
  const activeFilterItems = [
    ...(selectedFloor
      ? [
          {
            key: 'floor',
            label: `${t('Tầng')}: ${selectedFloor.name}`,
            removeLabel: t('Bỏ bộ lọc {0}', `${t('Tầng')}: ${selectedFloor.name}`),
            onRemove: () => setFloorId(''),
          },
        ]
      : []),
    ...(selectedStatus
      ? [
          {
            key: 'status',
            label: `${t('Trạng thái')}: ${selectedStatus.label}`,
            removeLabel: t('Bỏ bộ lọc {0}', `${t('Trạng thái')}: ${selectedStatus.label}`),
            onRemove: () => setStatus('all'),
          },
        ]
      : []),
    ...(selectedRoomType
      ? [
          {
            key: 'room-type',
            label: `${t('Hạng phòng')}: ${selectedRoomType.name}`,
            removeLabel: t('Bỏ bộ lọc {0}', `${t('Hạng phòng')}: ${selectedRoomType.name}`),
            onRemove: () => setRoomTypeId(''),
          },
        ]
      : []),
  ];
  const detail = selected ? (
    <ReservationDetailPanel
      key={`${sessionScope}:${accommodationId}:${selected}`}
      {...deps}
      reservationId={selected}
      timeZone={timeZone}
      timeZoneKnown={knownTimeZone}
      nativePms={actualNativePms}
      can={can}
      tab={detailTab}
      onTabChange={(tab) => selectStay(selected, tab)}
      onClose={closeDetail}
      onAction={(kind, id) => setAction({ kind, reservationId: id })}
      onOpenBooking={can('booking.booking.read') ? onOpenBooking : undefined}
      account={(stay) => (
        <ReservationFolioDialog
          key={stay.id}
          dependencies={writeDeps}
          stay={stay}
          timeZone={timeZone}
          can={can}
          onClose={() => selectStay(stay.id)}
          onOpenReservation={(id) => selectStay(id)}
          onOpenInvoices={onOpenInvoices}
          onOpenServices={(id) => selectStay(id, 'services')}
          onOpenCheckout={() => {
            selectStay(stay.id);
            setAction({ kind: 'checkout', reservationId: stay.id });
          }}
        />
      )}
      services={(stay) => (
        <ReservationServicesPanel
          deps={writeDeps}
          reservationId={stay.id}
          bookingId={stay.bookingId}
          timeZone={timeZone}
          can={can}
          onOpenInventory={onOpenInventory}
        />
      )}
    />
  ) : null;
  if (!readable) return <Text>{t('Bạn không có quyền xem lưu trú.')}</Text>;
  return (
    <>
      <div className={styles.layout} data-detail={desktop && selected ? true : undefined}>
        <div className={styles.workspace}>
          <div className={styles.summary}>
            <OnboardingAnchor id="console:stay-status">
              <Tabs
                items={[
                  { value: 'current', label: t('Đang ở') },
                  { value: 'history', label: t('Đã trả phòng') },
                ]}
                value={history ? 'history' : 'current'}
                onChange={(value) => {
                  setHistory(value === 'history');
                  setStatus('all');
                }}
              />
            </OnboardingAnchor>
            {stays.isSuccess && (
              <Text color="$muted" fontSize={13}>
                {query || roomTypeId || status !== 'all'
                  ? t('Hiển thị {0}/{1} lượt lưu trú', shownStays.length, actualStays.length)
                  : t('{0} lượt lưu trú', actualStays.length)}
              </Text>
            )}
          </div>
          {!knownTimeZone && (
            <div className={styles.notice}>
              {t(
                'Chưa có múi giờ khách sạn. Thời gian hiển thị theo UTC; chưa thể lọc phòng sắp trả hoặc nhập ngày lưu trú.',
              )}
            </div>
          )}
          {!history && !catalogReadable && (
            <div className={styles.notice}>
              {t(
                'Đang hiển thị các lượt lưu trú. Cần quyền xem danh mục phòng và trạng thái để xem sơ đồ phòng trống.',
              )}
            </div>
          )}
          {!history && catalogReadable && (rooms.isError || statuses.isError || rack.unmatched.length > 0) && (
            <div className={styles.notice}>
              {t('Chưa thể đối soát đầy đủ sơ đồ phòng. Danh sách lưu trú vẫn được giữ để quản lý khách đang ở.')}
            </div>
          )}
          {unknownDueFilter && (
            <div className={styles.notice} role="status">
              {t('Chưa có múi giờ khách sạn để lọc phòng sắp trả.')}
            </div>
          )}
          {stays.isError && (
            <>
              <ToastNotice eventKey={stays.error} action={{ label: t('Thử lại'), onPress: () => void stays.refetch() }}>
                {message(requestError(stays.error))}
              </ToastNotice>
              <LoadFailedState message={t('Chưa tải được danh sách lưu trú.')} onRetry={() => void stays.refetch()} />
            </>
          )}
          {stays.isPending ? (
            <Text color="$muted">{t('Đang tải lưu trú…')}</Text>
          ) : stays.isError ? null : (
            <OnboardingAnchor id="console:stay-workspace" flex={1}>
              <DataWorkspace
                label={t('Chế độ xem lưu trú')}
                value={gridAvailable ? view : 'list'}
                onValueChange={setView}
                search={{
                  label: t('Tìm phòng, khách, mã lưu trú'),
                  placeholder: t('Tìm phòng, khách, mã lưu trú…'),
                  value: query,
                  onChange: setQuery,
                }}
                filterCount={activeFilterItems.length}
                activeFilters={
                  activeFilterItems.length ? (
                    <ActiveFilters
                      label={t('Đang áp dụng bộ lọc')}
                      items={activeFilterItems}
                      resetLabel={t('Đặt lại bộ lọc')}
                      onReset={() => {
                        setFloorId('');
                        setStatus('all');
                        setRoomTypeId('');
                      }}
                    />
                  ) : undefined
                }
                actions={
                  <>
                    {canReceive && (
                      <OnboardingAnchor id="console:stay-receive">
                        <Button compactAction onPress={() => setAction({ kind: 'receive' })}>
                          <Plus size={16} color="$primaryForeground" />
                          {t('Nhận khách')}
                        </Button>
                      </OnboardingAnchor>
                    )}
                    <Button
                      intent="ghost"
                      iconOnly
                      aria-label={t(refreshing ? 'Đang làm mới' : 'Làm mới')}
                      aria-busy={refreshing}
                      compactAction
                      disabled={refreshing || stays.isFetching}
                      onPress={() => void refresh()}
                    >
                      <span className={refreshing ? styles.refreshingIcon : styles.refreshIcon} aria-hidden>
                        <RefreshCw size={16} />
                      </span>
                    </Button>
                  </>
                }
                filters={
                  !history || (gridActive && !!floors.data?.length) || !!types.data?.length ? (
                    <ConsoleFilterFields>
                      {gridActive && !!floors.data?.length && (
                        <div className={`${styles.filter} ${styles.floorFilter}`}>
                          <SelectField
                            accessibilityLabel={t('Tầng')}
                            value={floorId}
                            options={[
                              { value: '', label: t('Tất cả tầng') },
                              ...floors.data.map((floor) => ({ value: floor.id, label: floor.name })),
                            ]}
                            onValueChange={setFloorId}
                          />
                        </div>
                      )}
                      {!history && (
                        <div className={styles.filter}>
                          <SelectField
                            accessibilityLabel={t('Lọc trạng thái phòng')}
                            value={activeStatus}
                            options={filterLabels.map((filter) => ({
                              value: filter.value,
                              label: `${filter.label} · ${filter.count}`,
                            }))}
                            onValueChange={setStatus}
                          />
                        </div>
                      )}
                      {!!types.data?.length && (
                        <div className={styles.filter}>
                          <SelectField
                            accessibilityLabel={t('Hạng phòng')}
                            value={roomTypeId}
                            options={[
                              { value: '', label: t('Tất cả hạng phòng') },
                              ...types.data.map((type) => ({ value: type.id, label: type.name })),
                            ]}
                            onValueChange={setRoomTypeId}
                          />
                        </div>
                      )}
                    </ConsoleFilterFields>
                  ) : undefined
                }
                views={[
                  ...(gridAvailable
                    ? [
                        {
                          value: 'grid' as const,
                          label: t('Xem dạng lưới'),
                          kind: 'grid' as const,
                          grid: {
                            narrowDensity: 'compact' as const,
                            label: t('Sơ đồ phòng'),
                            items: gridItems,
                            groups,
                            viewportHeight: 'remaining',
                            onGroupToggle: (id: string) =>
                              setCollapsed((current) => {
                                const next = new Set(current);
                                if (next.has(id)) next.delete(id);
                                else next.add(id);
                                return next;
                              }),
                            empty: t('Không có phòng phù hợp bộ lọc.'),
                          },
                        },
                      ]
                    : []),
                  {
                    value: 'list',
                    label: t('Xem danh sách'),
                    kind: 'list',
                    render: () => (
                      <ReservationList
                        rows={shownStays}
                        timeZone={timeZone}
                        can={can}
                        filtered={!!query || !!roomTypeId || status !== 'all'}
                        history={history}
                        onOpen={selectStay}
                      />
                    ),
                  },
                ]}
              />
            </OnboardingAnchor>
          )}
        </div>
        {desktop && detail && <aside className={styles.detail}>{detail}</aside>}
      </div>
      {!desktop && detail && !action && (
        <DesktopOverlay title={t('Chi tiết lưu trú')} label={t('Chi tiết lưu trú')} size="detail" onClose={closeDetail}>
          {detail}
        </DesktopOverlay>
      )}
      {roomChoice && (
        <ContentDialog closeLabel={t('Đóng')} title={t('Chọn lượt lưu trú')} onClose={() => setRoomChoice(null)}>
          <YStack gap={10}>
            {roomChoice.stays.map((stay) => (
              <Button
                key={stay.id}
                intent="outline"
                onPress={() => {
                  setRoomChoice(null);
                  selectStay(stay.id);
                }}
              >
                {guest(stay)} · {stay.code}
              </Button>
            ))}
          </YStack>
        </ContentDialog>
      )}
      {action && actualNativePms && (
        <ReservationActionDialog
          checkoutStaffId={checkoutStaffId}
          processSteps={processSteps}
          action={action}
          deps={writeDeps}
          timeZone={timeZone}
          can={can}
          onClose={closeAction}
          onReceived={(receipt) => setReceivedReservationId(receipt.reservation.id)}
          onChanged={(id) => selectStay(id)}
          renderSettlement={({ stay, ...settlement }) => (
            <CheckoutSettlement
              key={stay.id}
              dependencies={writeDeps}
              stay={stay}
              can={can}
              timeZone={timeZone}
              {...settlement}
              onOpenServices={(id) => {
                if (activeScope() !== sessionScope) return;
                setAction(null);
                selectStay(id, 'services');
              }}
            />
          )}
          onOpenServices={(id) => {
            if (activeScope() !== sessionScope) return;
            setAction(null);
            selectStay(id, 'services');
          }}
        />
      )}
    </>
  );
}
