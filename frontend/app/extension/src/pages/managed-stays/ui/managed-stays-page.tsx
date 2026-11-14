import { OperationsEmptyIllustration } from '@di/ui/operations-empty.web';
import { EmptyState, OnboardingAnchor } from '@di/ui';
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Input, SearchFilterBar, SelectField, Text, XStack, YStack } from '@di/ui';
import { FilterDialog } from '@di/ui/option-dialog.web';
import { ResourceGrid } from '@di/ui/resource-grid.web';
import { bookedRoomToday, tapeChartQueryOptions } from '@repo/entities/booking';
import { hasPermission, type MyAccess } from '@repo/entities/access';
import {
  floorCollectionQueryOptions,
  roomCollectionQueryOptions,
  roomStatusCollectionQueryOptions,
  roomTypeCollectionQueryOptions,
} from '@repo/entities/property';
import {
  type ManagedReservation,
  managedReservationSnapshotQueryOptions,
  managedReservationGuestLabel,
  managedReservationStatusLabels,
  managedReservationCheckoutStageLabels,
  managedReservationTiming,
  managedReservationCardNotice,
} from '@repo/entities/reservation';
import type { RegisterReservationDependencies } from '@repo/features/register-reservation';
import { formatZonedDate, zonedDate } from '@repo/shared/lib';
import {
  readableQueryData,
  getUiDateLocale,
  formatStayTime,
  roomStatusLabel,
  translateMessage,
  translateUi,
} from '@/shared/lib';
import { QueryFeedback } from '@/widgets/operation-feedback';

const cardFields = ['subtitle', 'status', 'period'] as const;

/** The Lưu trú grid. A stay or occupied-room card opens the view-only stay detail; stay changes and money live in Console. */
export function ManagedStaysPage({
  dependencies: d,
  access,
  timeZone: fallbackTimeZone,
  onOpen,
  onReceive,
  onBooked,
  headerActions,
}: {
  dependencies: RegisterReservationDependencies;
  access: MyAccess;
  timeZone: string;
  onOpen: (reservationId: string) => void;
  /** The arrival flow. */
  onReceive?: () => void;
  onBooked?: (bookingId: string, bookingRoomId: string) => void;
  /** What the app shows beside the page's actions in its header, such as DiAgent's state. */
  headerActions?: ReactNode;
}) {
  const [search, setSearch] = useState('');
  const [floorId, setFloorId] = useState('');
  const [statusId, setStatusId] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterDraft, setFilterDraft] = useState({ floorId: '', statusId: '' });
  const [collapsedFloors, setCollapsedFloors] = useState<Set<string>>(() => new Set());
  const readRooms = hasPermission(access, 'property.room.read');
  const rooms = useQuery({ ...roomCollectionQueryOptions(d), enabled: readRooms });
  const readStays = hasPermission(access, 'reservation.reservation.read');
  const stays = useQuery({
    ...managedReservationSnapshotQueryOptions(d.client, d.sessionScope, d.accommodationId, { inHouse: true }),
    enabled: readStays,
  });
  const timeZone = (readStays ? readableQueryData(stays)?.timeZone : undefined) ?? fallbackTimeZone;
  const stayItems = readStays ? readableQueryData(stays)?.items : undefined;
  const floors = useQuery({ ...floorCollectionQueryOptions(d), enabled: hasPermission(access, 'property.floor.read') });
  const statuses = useQuery({
    ...roomStatusCollectionQueryOptions(d),
    enabled: hasPermission(access, 'property.room_status.read'),
  });
  const types = useQuery({
    ...roomTypeCollectionQueryOptions(d),
    enabled: hasPermission(access, 'property.room_type.read'),
  });
  const floorItems = hasPermission(access, 'property.floor.read') ? readableQueryData(floors) : undefined;
  const statusItems = hasPermission(access, 'property.room_status.read') ? readableQueryData(statuses) : undefined;
  const typeItems = hasPermission(access, 'property.room_type.read') ? readableQueryData(types) : undefined;
  const guestLabel = (stay: ManagedReservation) =>
    managedReservationGuestLabel(stay, hasPermission(access, 'guest.identity.read'));
  const period = (stay: ManagedReservation) => ({
    start: formatZonedDate(stay.checkIn, getUiDateLocale(), timeZone, false),
    end: formatZonedDate(stay.checkOut, getUiDateLocale(), timeZone, false),
    description: `${formatStayTime(stay.checkIn, timeZone)} → ${formatStayTime(stay.checkOut, timeZone)}`,
  });
  const today = zonedDate(new Date().toISOString(), timeZone);
  const readBookings = hasPermission(access, 'booking.booking.read');
  const bookings = useQuery({
    ...tapeChartQueryOptions(d.client, d.sessionScope, d.accommodationId, today, today),
    enabled: readBookings,
    refetchInterval: 15_000,
  });
  const bookedRooms = readBookings ? readableQueryData(bookings)?.rooms : undefined;
  const selected = (readableQueryData(rooms) ?? []).filter((room) => {
    const stay = stayItems?.find((item) => item.roomId === room.id);
    const guest = stay ? guestLabel(stay).name : null;
    return (
      (!floorId || room.floorId === floorId) &&
      (!statusId || room.roomStatusId === statusId) &&
      [room.code, room.name, stay?.code, guest]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase())
    );
  });
  if (!readRooms)
    return (
      <YStack gap={12} flex={1} minHeight={0}>
        <XStack gap={8} alignItems="center">
          <Text flex={1} fontSize={22} fontWeight="700">
            {translateUi('Lưu trú')}
          </Text>
          {headerActions}
          {onReceive && (
            <OnboardingAnchor id="extension:receive">
              <Button onPress={() => onReceive()}>{translateUi('Nhận khách')}</Button>
            </OnboardingAnchor>
          )}
        </XStack>
        {readStays && (
          <>
            <QueryFeedback
              pending={stays.isPending}
              error={stays.error}
              loaded={!!stays.data}
              onRetry={() => void stays.refetch()}
            />
            <OnboardingAnchor id="extension:room-list" flex={1} minHeight={0}>
              <ResourceGrid
                label={translateUi('Lưu trú')}
                density="compact"
                cardSize="small"
                cardFields={cardFields}
                viewportHeight="remaining"
                items={(stayItems ?? []).map((stay) => ({
                  id: stay.id,
                  label: translateUi('Phòng {0}', stay.roomCode),
                  title: stay.roomCode,
                  subtitle: stay.roomTypeName,
                  status: stay.checkoutStage
                    ? {
                        label: translateMessage(managedReservationCheckoutStageLabels[stay.checkoutStage]),
                        tone: 'warning',
                      }
                    : { label: translateMessage(managedReservationStatusLabels[stay.status]), tone: 'info' },
                  period: period(stay),
                  onPress: () => onOpen(stay.id),
                }))}
              />
            </OnboardingAnchor>
          </>
        )}
      </YStack>
    );
  return (
    <YStack gap={12} flex={1} minHeight={0} minWidth={0}>
      <XStack gap={8} alignItems="center" flexShrink={0}>
        <YStack flex={1} minWidth={0}>
          <Text fontSize={22} fontWeight="700">
            {translateUi('Lưu trú')}
          </Text>
          <Text variant="caption" muted>
            {translateUi('{0} phòng', rooms.data?.length ?? 0)}
          </Text>
        </YStack>
        {headerActions}
        {onReceive && !rooms.error && !stays.error && (
          <OnboardingAnchor id="extension:receive">
            <Button onPress={() => onReceive()}>{translateUi('Nhận khách')}</Button>
          </OnboardingAnchor>
        )}
      </XStack>
      <OnboardingAnchor id="extension:room-search">
        {floorItems || statusItems ? (
          <SearchFilterBar
            value={search}
            onChange={setSearch}
            searchLabel={translateUi('Tìm phòng, khách, mã lưu trú')}
            clearLabel={translateUi('Xóa tìm kiếm')}
            filterActionLabel={translateUi('Lọc phòng')}
            filterCount={Number(Boolean(floorId)) + Number(Boolean(statusId))}
            filterOpen={filterOpen}
            onFilter={() => {
              setFilterDraft({ floorId, statusId });
              setFilterOpen(true);
            }}
          />
        ) : (
          <Input
            appearance="search"
            aria-label={translateUi('Tìm phòng, khách, mã lưu trú')}
            placeholder={translateUi('Tìm phòng, khách, mã lưu trú')}
            value={search}
            onChangeText={setSearch}
          />
        )}
      </OnboardingAnchor>
      {filterOpen && (
        <FilterDialog
          title={translateUi('Lọc phòng')}
          closeLabel={translateUi('Đóng')}
          resetLabel={translateUi('Đặt lại')}
          applyLabel={translateUi('Áp dụng')}
          onClose={() => setFilterOpen(false)}
          onReset={() => setFilterDraft({ floorId: '', statusId: '' })}
          onApply={() => {
            setFloorId(filterDraft.floorId);
            setStatusId(filterDraft.statusId);
            setFilterOpen(false);
          }}
        >
          <YStack gap={16}>
            {floorItems && (
              <YStack gap={6}>
                <Text variant="caption" muted>
                  {translateUi('Tầng')}
                </Text>
                <SelectField
                  value={filterDraft.floorId}
                  accessibilityLabel={translateUi('Tầng')}
                  onValueChange={(floorId) => setFilterDraft((previous) => ({ ...previous, floorId }))}
                  options={[
                    { value: '', label: translateUi('Tất cả tầng') },
                    ...floorItems.map((floor) => ({ value: floor.id, label: floor.name })),
                  ]}
                />
              </YStack>
            )}
            {statusItems && (
              <YStack gap={6}>
                <Text variant="caption" muted>
                  {translateUi('Tình trạng phòng')}
                </Text>
                <SelectField
                  value={filterDraft.statusId}
                  accessibilityLabel={translateUi('Tình trạng phòng')}
                  onValueChange={(statusId) => setFilterDraft((previous) => ({ ...previous, statusId }))}
                  options={[
                    { value: '', label: translateUi('Tất cả trạng thái') },
                    ...statusItems.map((status) => ({
                      value: status.id,
                      label: roomStatusLabel(status.code, status.name),
                    })),
                  ]}
                />
              </YStack>
            )}
          </YStack>
        </FilterDialog>
      )}
      <QueryFeedback
        pending={rooms.isPending || stays.isLoading || bookings.isLoading}
        error={rooms.error ?? stays.error ?? bookings.error}
        loaded={!!rooms.data && (!readStays || !!stays.data) && (!readBookings || !!bookings.data)}
        onRetry={() => {
          void rooms.refetch();
          if (readStays) void stays.refetch();
          if (readBookings) void bookings.refetch();
        }}
      />
      <OnboardingAnchor id="extension:room-list" flex={1} minHeight={0}>
        <ResourceGrid
          label={translateUi('Danh sách phòng')}
          density="compact"
          cardSize="small"
          cardFields={cardFields}
          viewportHeight="remaining"
          onGroupToggle={(id) =>
            setCollapsedFloors((previous) => {
              const next = new Set(previous);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            })
          }
          groups={floorItems
            ?.filter((floor) => selected.some((room) => room.floorId === floor.id))
            .map((floor) => ({
              id: floor.id,
              label: floor.name,
              collapsed: collapsedFloors.has(floor.id),
              itemIds: selected.filter((room) => room.floorId === floor.id).map((room) => room.id),
            }))}
          items={selected.map((room) => {
            const stay = stayItems?.find((item) => item.roomId === room.id);
            const status = statusItems?.find((item) => item.id === room.roomStatusId);
            const booked = !stay
              ? bookedRoomToday(bookedRooms?.find((item) => item.roomId === room.id)?.segments ?? [], today, timeZone)
              : undefined;
            const timing = stay ? managedReservationTiming(stay, { today, timeZone }) : null;
            const notice = stay ? managedReservationCardNotice(stay, timing?.kind) : null;
            const tone =
              timing?.kind === 'overdue'
                ? 'danger'
                : timing?.kind === 'due-out'
                  ? 'warning'
                  : status?.code === 'DIRTY'
                    ? 'warning'
                    : status?.code === 'READY'
                      ? 'success'
                      : stay
                        ? 'info'
                        : 'neutral';
            return {
              id: room.id,
              label: translateUi('Phòng {0}', room.code),
              title: room.code,
              subtitle: typeItems?.find((type) => type.id === room.roomTypeId)?.name ?? stay?.roomTypeName,
              status: {
                label:
                  !stay && readBookings && !bookedRooms
                    ? translateUi('Chưa có trạng thái')
                    : booked
                      ? translateUi('Đã đặt')
                      : notice
                        ? translateMessage(notice.label)
                        : status
                          ? roomStatusLabel(status.code, status.name)
                          : stay
                            ? translateMessage(managedReservationStatusLabels[stay.status])
                            : translateUi('Chưa có trạng thái'),
                tone: booked ? 'info' : (notice?.tone ?? tone),
              },
              period: stay ? period(stay) : undefined,
              // A room with a stay opens its detail; an empty room has nothing to show.
              ...(stay && { onPress: () => onOpen(stay.id) }),
              ...(booked && onBooked && { onPress: () => onBooked(booked.bookingId, booked.bookingRoomId) }),
            };
          })}
          empty={
            rooms.isSuccess && !rooms.error ? (
              <EmptyState
                illustration={<OperationsEmptyIllustration kind="rooms" />}
                title={translateUi('Không có phòng phù hợp')}
                message={translateUi('Thử thay đổi tìm kiếm hoặc bộ lọc phòng.')}
              />
            ) : (
              <></>
            )
          }
        />
      </OnboardingAnchor>
    </YStack>
  );
}
