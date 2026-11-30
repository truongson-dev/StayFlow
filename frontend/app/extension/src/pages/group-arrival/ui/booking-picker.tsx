import { roomListLabel, roomTypeLabel } from '@/shared/lib';
import { roomTypeCollectionQueryOptions } from '@repo/entities/property';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  CompactChatAvatar,
  Calendar,
  Button,
  DateRangePicker,
  SearchFilterBar,
  SelectField,
  Text,
  XStack,
  YStack,
  Search,
  ChevronRight,
} from '@di/ui';
import { FilterDialog } from '@di/ui/option-dialog.web';
import { bookingListQueryOptions, bookingQueryOptions, bookingStatusLabels } from '@repo/entities/booking';
import { arrivalRooms, type CheckInStayDependencies } from '@repo/features/check-in-stay';
import { translateMessage, translateUi, formatBusinessDate, formatStayTime } from '@/shared/lib';
import { PageNavigation, QueryFeedback } from '@/widgets/operation-feedback';

/**
 * The desk's lookup for a declared group's booking, filled from the declaration: the representative's name (an OTA
 * booking carries no phone; the backend matches it unaccented in any word order), the declared stay dates and the
 * room type the guest chose. The desk widens any of them when nothing matches.
 */
export function BookingPicker({
  dependencies: d,
  initialSearch,
  initialRoomTypeId,
  checkInDate,
  checkOutDate,
  timeZone,
  canReadRoomTypes,
  canCheckIn,
  onSelect,
  onRoom,
  onBack,
  onPreview,
  people,
}: {
  dependencies: CheckInStayDependencies;
  initialSearch: string;
  initialRoomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  timeZone: string;
  canReadRoomTypes: boolean;
  canCheckIn: boolean;
  onSelect: (bookingId: string, roomId?: string) => void;
  /** Starts the arrival of one room of the booking without a declaration; the guests are typed at the desk. */
  onRoom?: (bookingId: string, bookingRoomId: string) => void;
  onBack: () => void;
  onPreview: (preview: boolean) => void;
  people: { id: string; name: string; primary: boolean }[];
}) {
  const [search, setSearch] = useState(initialSearch);
  const [range, setRange] = useState({ start: checkInDate, end: checkOutDate });
  const types = useQuery({ ...roomTypeCollectionQueryOptions(d), enabled: canReadRoomTypes });
  const [roomTypeId, setRoomTypeId] = useState(canReadRoomTypes ? initialRoomTypeId : '');
  // A preference for a room type that no longer exists filters nothing.
  const knownTypeId = types.data?.some((type) => type.id === roomTypeId) ? roomTypeId : '';
  const typeName = (id: string) => {
    const type = types.data?.find((item) => item.id === id);
    return type ? roomTypeLabel(type.name) : null;
  };
  const [request, setRequest] = useState<{ q: string; from?: string; to?: string; roomTypeId?: string }>({
    q: initialSearch,
    from: checkInDate || undefined,
    to: checkOutDate || undefined,
    roomTypeId: canReadRoomTypes ? initialRoomTypeId || undefined : undefined,
  });
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState({ range, roomTypeId });
  const matches = useQuery({
    ...bookingListQueryOptions(d.client, d.sessionScope, d.accommodationId, { ...request, page, size: 5 }),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const find = () => {
    setPage(0);
    setRequest({
      q: search.trim(),
      from: range.start || undefined,
      to: range.end || undefined,
      roomTypeId: knownTypeId || undefined,
    });
  };
  return (
    <YStack gap={16}>
      <Button
        intent="link"
        alignSelf="flex-start"
        onPress={
          selected
            ? () => {
                setSelected(null);
                onPreview(false);
              }
            : onBack
        }
      >
        {translateUi(selected ? 'Quay lại kết quả tìm kiếm' : 'Quay lại nhận khách')}
      </Button>
      {selected ? (
        <BookingRooms
          dependencies={d}
          id={selected}
          typeName={typeName}
          timeZone={timeZone}
          canCheckIn={canCheckIn}
          onSelect={onSelect}
          onRoom={onRoom}
          people={people}
        />
      ) : (
        <>
          <SearchFilterBar
            value={search}
            onChange={setSearch}
            searchLabel={translateUi('SĐT, tên người đặt hoặc mã booking')}
            clearLabel={translateUi('Xóa tìm kiếm')}
            filterActionLabel={translateUi('Lọc đặt phòng')}
            filterCount={Number(!!knownTypeId) + Number(!!range.start || !!range.end)}
            filterOpen={filterOpen}
            onFilter={() => {
              setDraft({ range, roomTypeId });
              setFilterOpen(true);
            }}
          />
          <XStack alignItems="center" gap={8}>
            <Text muted flex={1}>
              {range.start && range.end
                ? `${formatBusinessDate(range.start)} → ${formatBusinessDate(range.end)}`
                : translateUi('Tất cả ngày')}
            </Text>
            <Button intent="outline" icon={Search} onPress={find}>
              {translateUi('Tìm')}
            </Button>
          </XStack>
          {request && (
            <>
              <QueryFeedback
                pending={matches.isPending}
                error={matches.error}
                loaded={!!matches.data}
                empty={matches.isSuccess && !matches.data.items.length}
                emptyTitle={translateUi('Không tìm thấy đặt phòng')}
                emptyMessage={translateUi('Thử tên người đặt, mã booking hoặc thay đổi bộ lọc.')}
                onRetry={() => void matches.refetch()}
              />
              {matches.data?.items.map((item) => (
                <Button
                  key={item.id}
                  intent="outline"
                  height="auto"
                  padding={16}
                  justifyContent="flex-start"
                  onPress={() => {
                    setSelected(item.id);
                    onPreview(true);
                  }}
                >
                  <YStack flex={1} minWidth={0} alignItems="flex-start" gap={6}>
                    <Text fontWeight="700">
                      {item.stayingGuestName || item.bookerName || translateUi('Khách chưa có tên')}
                    </Text>
                    <Text muted fontSize={13}>
                      {item.code} · {translateMessage(bookingStatusLabels[item.status])}
                    </Text>
                    <Text muted fontSize={13}>
                      {formatStayTime(item.checkIn, timeZone)} → {formatStayTime(item.checkOut, timeZone)}
                    </Text>
                    <Text fontSize={13}>
                      {roomListLabel(item.roomCodes ?? [], translateUi('{0} phòng', item.roomCount))}
                    </Text>
                  </YStack>
                  <ChevronRight size={18} />
                </Button>
              ))}
              {matches.data && (
                <PageNavigation
                  soft
                  page={page}
                  hasNext={matches.data.hasNext}
                  busy={matches.isFetching}
                  onPage={setPage}
                />
              )}
            </>
          )}
        </>
      )}
      {filterOpen && (
        <FilterDialog
          title={translateUi('Lọc đặt phòng')}
          closeLabel={translateUi('Đóng')}
          resetLabel={translateUi('Đặt lại')}
          applyLabel={translateUi('Áp dụng')}
          onClose={() => setFilterOpen(false)}
          onReset={() => setDraft({ range: { start: checkInDate, end: checkOutDate }, roomTypeId: '' })}
          onApply={() => {
            setRange(draft.range);
            setRoomTypeId(draft.roomTypeId);
            setPage(0);
            setRequest({
              q: search.trim(),
              from: draft.range.start || undefined,
              to: draft.range.end || undefined,
              roomTypeId: draft.roomTypeId,
            });
            setFilterOpen(false);
          }}
        >
          <DateRangePicker
            label={translateUi('Khoảng ngày lưu trú')}
            value={draft.range}
            onValueChange={(range) => setDraft((old) => ({ ...old, range }))}
          />
          {canReadRoomTypes && (
            <SelectField
              accessibilityLabel={translateUi('Hạng phòng')}
              value={draft.roomTypeId}
              onValueChange={(roomTypeId) => setDraft((old) => ({ ...old, roomTypeId }))}
              options={[
                { value: '', label: translateUi('Tất cả hạng phòng') },
                ...(types.data ?? []).map((type) => ({ value: type.id, label: roomTypeLabel(type.name) })),
              ]}
            />
          )}
        </FilterDialog>
      )}
    </YStack>
  );
}

function BookingRooms({
  dependencies: d,
  id,
  typeName,
  timeZone,
  canCheckIn,
  onSelect,
  onRoom,
  people,
}: {
  dependencies: CheckInStayDependencies;
  id: string;
  typeName: (roomTypeId: string) => string | null;
  timeZone: string;
  canCheckIn: boolean;
  onSelect: (id: string, room?: string) => void;
  onRoom?: (bookingId: string, bookingRoomId: string) => void;
  people: { id: string; name: string; primary: boolean }[];
}) {
  const booking = useQuery({
    ...bookingQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 15_000,
  });
  const value = booking.data;
  const arriving = value ? arrivalRooms(value) : [];
  return (
    <YStack gap={16}>
      <QueryFeedback
        pending={booking.isPending}
        error={booking.error}
        failed={translateUi('Chưa tải được đặt phòng.')}
        loaded={!!booking.data}
        onRetry={() => void booking.refetch()}
      />
      {value && (
        <>
          <XStack gap={12} alignItems="center">
            <Text flex={1} fontSize={20} fontWeight="700">
              {value.code}
            </Text>
            <Badge>{translateMessage(bookingStatusLabels[value.status])}</Badge>
          </XStack>
          <XStack
            gap={12}
            paddingVertical={16}
            borderTopWidth={1}
            borderBottomWidth={1}
            borderColor="$borderColor"
            alignItems="center"
          >
            <CompactChatAvatar name={value.booker.fullName || translateUi('Khách chưa có tên')} size={44} />
            <YStack flex={1} gap={4}>
              <Text fontWeight="700">{value.booker.fullName || translateUi('Khách chưa có tên')}</Text>
              <Text muted fontSize={13}>
                {translateUi('Người đặt phòng')}
              </Text>
              {value.booker.phone && (
                <Text muted fontSize={13}>
                  {value.booker.phone}
                </Text>
              )}
            </YStack>
          </XStack>
          <XStack gap={16} alignItems="center" paddingVertical={8}>
            <Calendar size={24} color="$primary" />
            <YStack flex={1} gap={6}>
              <Text muted fontSize={13}>
                {translateUi('Nhận phòng')}
              </Text>
              <Text fontWeight="600">{formatStayTime(value.checkIn, timeZone)}</Text>
            </YStack>
            <YStack flex={1} gap={6} borderLeftWidth={1} borderColor="$borderColor" paddingLeft={16}>
              <Text muted fontSize={13}>
                {translateUi('Dự kiến trả')}
              </Text>
              <Text fontWeight="600">{formatStayTime(value.checkOut, timeZone)}</Text>
            </YStack>
          </XStack>
          {people.length > 0 && (
            <YStack gap={10} paddingVertical={12} borderTopWidth={1} borderColor="$borderColor">
              <Text fontWeight="600">{translateUi('Đoàn đang nhận')}</Text>
              {people.map((person) => (
                <XStack key={person.id} gap={10} alignItems="center">
                  <CompactChatAvatar name={person.name} size={36} />
                  <YStack flex={1} gap={3}>
                    <Text fontWeight="600">{person.name}</Text>
                    <Text muted fontSize={12}>
                      {translateUi(person.primary ? 'Đại diện nhóm' : 'Người đi cùng')}
                    </Text>
                  </YStack>
                </XStack>
              ))}
            </YStack>
          )}
          <Text fontSize={17} fontWeight="700">
            {translateUi('Phòng đã đặt')}
          </Text>
          {value.rooms.map((room, index) => (
            <YStack key={room.id} padding="$md" gap="$xs" borderWidth={1} borderColor="$borderColor" borderRadius="$md">
              <Text fontWeight="600">
                {room.roomCode
                  ? translateUi('Phòng {0}', room.roomCode)
                  : translateUi('Chưa xếp phòng · Phòng đặt {0}', index + 1)}
              </Text>
              <Text muted fontSize={12}>
                {[
                  typeName(room.roomTypeId),
                  translateUi(room.status === 'PENDING' ? 'Chờ nhận phòng' : 'Không còn chờ nhận'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {onRoom && arriving.some((item) => item.id === room.id) && (
                <Button disabled={booking.isFetching} onPress={() => onRoom(id, room.id)}>
                  {room.roomCode ? translateUi('Nhận phòng {0}', room.roomCode) : translateUi('Nhận phòng')}
                </Button>
              )}
            </YStack>
          ))}
          {canCheckIn && (
            <Button disabled={booking.isFetching} onPress={() => onSelect(id)}>
              {translateUi('Dùng đặt phòng này')}
            </Button>
          )}
        </>
      )}
    </YStack>
  );
}
