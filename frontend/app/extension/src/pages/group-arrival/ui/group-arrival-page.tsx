import { ContentDialogActions } from '@di/ui/option-dialog.web';
import { roomListLabel } from '@/shared/lib';
import { bookingRoomCodes } from '@repo/entities/booking';
import { DeclaredRoomPreference } from '@/widgets/declared-room-preference';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Calendar,
  Input,
  Label,
  Text,
  XStack,
  YStack,
  ChevronRight,
  ChevronDown,
  Search,
  NavigationTabs,
  Badge,
  Bed,
  FieldGroup,
  Form,
  FormPanel,
  useForm,
} from '@di/ui';
import { ReceptionArrivalIllustration } from '@di/ui/reception-arrival.web';
import { parseCheckinGroupCode } from '@repo/entities/checkin-group';
import { checkinGroupQueryOptions, usableIdentities } from '@repo/entities/guest';
import {
  bookingActions,
  bookingListQueryOptions,
  bookingQueryOptions,
  bookingStatusLabels,
} from '@repo/entities/booking';
import {
  arrivalRooms,
  arrivalProgress,
  assignedStays,
  declaredBooker,
  groupCodeFieldErrors,
  groupCodeFieldOrder,
  type CheckInStayDependencies,
} from '@repo/features/check-in-stay';
import { translateFieldErrors } from '@repo/shared/lib';
import { translateMessage, translateUi, useUiLanguage, formatBusinessDate, formatStayTime } from '@/shared/lib';
import type { CheckInProcess } from '@repo/features/check-in-process';
import { arrivalBack } from '../model/arrival-entry';
import { arrivalCandidates, groupBookingMatch, phoneDecides } from '../model/group-booking';
import { BookingPicker } from './booking-picker';
import { ArrivalMethodChoice } from '@/widgets/arrival-method';
import { DeclaredPersonDialog } from '@/widgets/declared-person';
import type { NavigationReporter } from '@/shared/lib';
import { QueryFeedback } from '@/widgets/operation-feedback';

interface Props {
  dependencies: CheckInStayDependencies;
  timeZone: string;
  code: string | null;
  bookingId: string | null;
  /** The booking room chosen before the code was entered (room map, booking detail); it is the primary action. */
  preferredBookingRoomId?: string;
  canReadGroups: boolean;
  canReadBookings?: boolean;
  /** `property.room_type.read`: the booking lookup filters and labels by room type. */
  canReadRoomTypes: boolean;
  canCreate: boolean;
  canCheckIn: boolean;
  /** `booking.stay.check_in`: reception may type the guests from their documents instead of a declaration. */
  canManual: boolean;
  /** How reception enters the guests, chosen on the first screen; none until then. */
  method: 'code' | null;
  onMethod: (method: 'code' | null) => void;
  /** The guests are typed at the desk: for the booking room this arrival was started for, else a walk-in. */
  onManual: () => void;
  /** Starts the arrival of one booking room picked from the list. */
  onRoom: (bookingId: string, bookingRoomId: string) => void;
  onCode: (code: string | null) => void;
  onBooking: (id: string | null) => void;
  onCreate: (people: string[]) => void;
  onCheckIn: (bookingId: string, bookingRoomId: string, people: string[]) => void;
  /** Leaves a fully received declaration. In a popup this closes it; otherwise it resets the arrival. */
  onComplete: () => void;
  onNavigationState?: NavigationReporter;
  /** R5-14: the screen's title and back go to the shell's one heading row, as on every other desk screen. */
  onTitleChange?: (title: string | null) => void;
  onBackChange?: (handler: (() => void) | null) => void;
  /** The arrival's check-in process: told which screen is shown and when the desk corrects a person. */
  process?: Pick<CheckInProcess, 'arrivalShown' | 'codeEntryShown' | 'codeOpened' | 'editBegan'>;
}

/** Code-first reception. Personal details stay in the scoped query; no copy is persisted in the browser. */
export function GroupArrivalPage({
  dependencies: d,
  timeZone,
  code,
  bookingId,
  preferredBookingRoomId,
  canReadGroups,
  canReadBookings = true,
  canReadRoomTypes,
  canCreate,
  canCheckIn,
  canManual,
  method,
  onMethod,
  onManual,
  onRoom,
  onCode,
  onBooking,
  onCreate,
  onCheckIn,
  onComplete,
  onNavigationState,
  onTitleChange,
  onBackChange,
  process,
}: Props) {
  useUiLanguage();
  const [personId, setPersonId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupDetail, setLookupDetail] = useState(false);
  const [view, setView] = useState<string | null>(null);
  const parsed = parseCheckinGroupCode(input, d.accommodationId);
  const codeInput = useRef<ComponentRef<typeof Input>>(null);
  const codeForm = useForm({
    errors: translateFieldErrors(groupCodeFieldErrors(parsed), translateMessage),
    order: groupCodeFieldOrder,
  });
  const openCode = () => {
    if ('code' in parsed) onCode(parsed.code);
  };
  const group = useQuery({
    ...checkinGroupQueryOptions(d.client, d.sessionScope, d.accommodationId, code ?? ''),
    enabled: canReadGroups && !!code,
  });
  const booking = useQuery({
    ...bookingQueryOptions(d.client, d.sessionScope, d.accommodationId, bookingId ?? ''),
    // Before the code, an arrival started for one booking room shows that room as its context.
    enabled: canReadBookings && !!bookingId && (!!group.data || (!code && !!preferredBookingRoomId)),
    staleTime: 0,
  });
  const progress = group.data ? arrivalProgress(group.data) : null;
  const folders = progress?.folders ?? [];
  const remaining = progress?.waiting ?? 0;
  const pendingRooms = booking.data ? arrivalRooms(booking.data) : [];
  /** The group's booking is found and still has rooms to check in: walk-in becomes a secondary link (no duplicate). */
  const matched = !!booking.data && (pendingRooms.length > 0 || bookingActions(booking.data).confirm);
  const available = group.data ? usableIdentities(group.data) : [];
  const assigned = progress?.assigned ?? 0;
  const unavailable = folders.find((folder) => folder.key !== 'assigned' && folder.key !== 'waiting');
  const activeView = view ?? (!remaining && assigned ? 'assigned' : 'waiting');
  const representative = group.data?.group.people.find((person) => person.role === 'REPRESENTATIVE');
  const representativePhone = representative?.person?.phone?.trim() ?? '';
  const representativeName = representative?.person?.fullName?.trim() ?? '';
  /** The desk chose "Chọn booking khác" for this code: the match is not offered again. */
  const [pickedByHand, setPickedByHand] = useState(false);
  const lookup = (q: string) =>
    bookingListQueryOptions(d.client, d.sessionScope, d.accommodationId, {
      q,
      from: group.data?.group.checkInDate,
      to: group.data?.group.checkOutDate,
      page: 0,
      size: 5,
    });
  const matching = canReadBookings && !!group.data && !bookingId && !pickedByHand && remaining > 0;
  // A declared group opens on its booking found over its dates: by the representative's phone, else by name.
  const byPhone = useQuery({
    ...lookup(representativePhone),
    enabled: matching && !!representativePhone,
    staleTime: 0,
    select: arrivalCandidates,
  });
  const byName = useQuery({
    ...lookup(representativeName),
    enabled:
      matching && !!representativeName && (!representativePhone || (byPhone.isSuccess && !phoneDecides(byPhone.data))),
    staleTime: 0,
    select: arrivalCandidates,
  });
  const matchedId = groupBookingMatch(byPhone.data, byName.data);
  useEffect(() => {
    if (matchedId && !bookingId && !pickedByHand) onBooking(matchedId);
  }, [matchedId, bookingId, pickedByHand, onBooking]);
  const arriving = preferredBookingRoomId
    ? booking.data?.rooms.find((room) => room.id === preferredBookingRoomId)
    : null;
  // The shell keeps the back handler: a stable one, reading the latest callbacks, so reporting it does not loop.
  const callbacks = useRef({ onCode, onBooking, onMethod });
  useEffect(() => {
    callbacks.current = { onCode, onBooking, onMethod };
  }, [onCode, onBooking, onMethod]);
  const backToChoice = useCallback(() => callbacks.current.onMethod(null), []);
  // Leaving a group (also one opened by a scan) is changing the code, so the code entry follows, not the choice.
  const leaveGroup = useCallback(() => {
    callbacks.current.onMethod('code');
    callbacks.current.onCode(null);
    callbacks.current.onBooking(null);
    setPickedByHand(false);
    setInput('');
    setView(null);
  }, []);
  const forRoom = !code && !!bookingId && !!preferredBookingRoomId;
  const heading = lookupOpen
    ? translateUi(lookupDetail ? 'Chi tiết đặt phòng' : 'Tìm đặt phòng có sẵn')
    : code
      ? translateUi('Đoàn {0}', representative?.person?.fullName ?? code)
      : method === 'code'
        ? translateUi('Mã khai báo')
        : forRoom
          ? arriving?.roomCode
            ? translateUi('Nhận phòng {0}', arriving.roomCode)
            : translateUi('Nhận phòng')
          : null;
  useEffect(() => {
    onTitleChange?.(heading);
  }, [heading, onTitleChange]);
  useEffect(() => () => onTitleChange?.(null), [onTitleChange]);
  const shown = code ? (group.data ? 'group' : null) : method === 'code' ? 'code-entry' : 'choice';
  useEffect(() => {
    if (shown === 'choice') process?.arrivalShown();
    else if (shown === 'code-entry') process?.codeEntryShown();
    else if (shown === 'group') process?.codeOpened();
  }, [shown, process]);
  // A group's back leaves the group for the code entry, like "Đổi mã", and the code entry's back returns to the
  // choice of how the guests are entered; elsewhere the screen stack's own back.
  useEffect(() => {
    const back = arrivalBack({ lookupOpen, group: !!code, method });
    onBackChange?.(
      back === 'lookup'
        ? () => {
            setLookupOpen(false);
            setLookupDetail(false);
          }
        : back === 'group'
          ? leaveGroup
          : back === 'choice'
            ? backToChoice
            : null,
    );
    return () => onBackChange?.(null);
  }, [code, lookupOpen, method, leaveGroup, backToChoice, onBackChange]);
  if (lookupOpen && canReadBookings)
    return (
      <BookingPicker
        dependencies={d}
        timeZone={timeZone}
        checkInDate={group.data?.group.checkInDate ?? ''}
        checkOutDate={group.data?.group.checkOutDate ?? ''}
        initialSearch={representativeName}
        initialRoomTypeId={group.data?.group.preferredRoomTypeId ?? ''}
        canReadRoomTypes={canReadRoomTypes}
        canCheckIn={!!code && canCheckIn}
        onPreview={setLookupDetail}
        people={available.map((person) => ({
          id: person.id,
          name: person.person?.fullName ?? translateUi('Khách chưa có tên'),
          primary: person.role === 'REPRESENTATIVE',
        }))}
        onBack={() => {
          setLookupOpen(false);
          setLookupDetail(false);
        }}
        onSelect={(id) => {
          setLookupOpen(false);
          onBooking(id);
        }}
        onRoom={
          code || !canManual
            ? undefined
            : (id, roomId) => {
                setLookupOpen(false);
                setLookupDetail(false);
                onRoom(id, roomId);
              }
        }
      />
    );
  if (!code) {
    const bookingList = canReadBookings && (
      <ContentDialogActions>
        <Button intent="outline" icon={Calendar} onPress={() => setLookupOpen(true)}>
          {translateUi('Danh sách đặt phòng')}
        </Button>
      </ContentDialogActions>
    );
    const room = forRoom && (
      <YStack gap="$xs">
        <QueryFeedback
          pending={booking.isLoading}
          error={booking.error}
          loaded={!!booking.data}
          onRetry={() => void booking.refetch()}
        />
        {booking.data && (
          <Text muted fontSize={13}>
            {(booking.data.stayingGuest?.fullName ?? booking.data.booker.fullName)
              ? `${booking.data.stayingGuest?.fullName ?? booking.data.booker.fullName}`
              : translateUi('Khách chưa có tên')}
          </Text>
        )}
      </YStack>
    );
    if (method === null)
      return (
        <YStack flexShrink={0} gap={16} paddingVertical={8}>
          {room}
          <Text muted fontSize={13}>
            {translateUi('Chọn cách nhập thông tin khách')}
          </Text>
          <ArrivalMethodChoice
            onCode={() => onMethod('code')}
            onManual={onManual}
            codeBlocked={!canReadGroups && translateUi('Bạn không có quyền xem bản khai báo khách.')}
            manualBlocked={!canManual && translateUi('Bạn không có quyền nhận phòng cho khách.')}
          />
          {bookingList}
        </YStack>
      );
    return (
      <YStack flexShrink={0} gap={20} paddingVertical={8}>
        {room}
        {forRoom && (
          <Text muted fontSize={13}>
            {translateUi('Nhập mã khai báo của khách để nhận phòng này.')}
          </Text>
        )}
        <YStack className="reservation-introduction" alignSelf="center" width="100%" maxWidth={260}>
          <ReceptionArrivalIllustration />
        </YStack>
        <Form form={codeForm} onSubmit={openCode}>
          <FormPanel padding={16} gap={12}>
            <Label htmlFor="arrival-code">{translateUi('Mã khai báo của khách')}</Label>
            <FieldGroup control={codeInput} name="code" label={translateUi('Mã khai báo của khách')}>
              <Input
                ref={codeInput}
                id="arrival-code"
                value={input}
                onChangeText={setInput}
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="ABC123"
                accessibilityLabel={translateUi('Mã khai báo của khách')}
                onKeyPress={(event) => {
                  if (event.nativeEvent.key === 'Enter' && canReadGroups) codeForm.submit(openCode);
                }}
              />
            </FieldGroup>
            <ContentDialogActions>
              <Form.Submit icon={Search} disabled={!canReadGroups}>
                {translateUi('Mở nhóm khách')}
              </Form.Submit>
            </ContentDialogActions>
            <Text muted fontSize={12}>
              {translateUi('Nhập mã 6 ký tự trên bản khai của khách.')}
            </Text>
            {!canReadGroups && <Text muted>{translateUi('Bạn không có quyền xem bản khai báo khách.')}</Text>}
          </FormPanel>
        </Form>
      </YStack>
    );
  }
  return (
    <YStack gap="$lg" className="arrival-stage">
      {personId && group.data?.group.people.find((person) => person.id === personId) && (
        <DeclaredPersonDialog
          key={personId}
          identity={group.data.group.people.find((person) => person.id === personId)!}
          canEdit={canCheckIn && usableIdentities(group.data).some((person) => person.id === personId)}
          dependencies={d}
          timeZone={timeZone}
          onClose={() => setPersonId(null)}
          onEdit={process?.editBegan}
          onNavigationState={onNavigationState}
        />
      )}
      <XStack alignItems="center" gap="$sm">
        <Text flex={1} minWidth={0} muted fontSize={13}>
          {translateUi('Nhóm {0}', code)}
        </Text>
        <Button intent="ghost" onPress={leaveGroup}>
          {translateUi('Đổi mã')}
        </Button>
      </XStack>
      <QueryFeedback
        pending={group.isLoading}
        error={group.error}
        loaded={!!group.data}
        onRetry={() => void group.refetch()}
      />
      {group.data && (
        <>
          <XStack gap={16} alignItems="center" paddingVertical={12} borderTopWidth={1} borderColor="$borderColor">
            <Calendar size={24} color="$primary" />
            <YStack flex={1} gap={6}>
              <Text muted fontSize={13}>
                {translateUi('Nhận phòng')}
              </Text>
              <Text fontWeight="700">{formatBusinessDate(group.data.group.checkInDate)}</Text>
            </YStack>
            <YStack flex={1} gap={6} paddingLeft={16} borderLeftWidth={1} borderColor="$borderColor">
              <Text muted fontSize={13}>
                {translateUi('Dự kiến trả')}
              </Text>
              <Text fontWeight="700">{formatBusinessDate(group.data.group.checkOutDate)}</Text>
            </YStack>
          </XStack>
          <XStack gap={16} alignItems="center" paddingBottom={16} borderBottomWidth={1} borderColor="$borderColor">
            <Bed size={24} color="$primary" />
            <YStack flex={1} minWidth={0}>
              <DeclaredRoomPreference group={group.data.group} appearance="plain" />
            </YStack>
          </XStack>
          {progress?.complete && (
            <FormPanel padding={16} gap={4}>
              <Text role="status" fontWeight="700">
                {translateUi('Đã nhận đủ {0}/{1} khách trong đoàn', progress.received, progress.receivable)}
              </Text>
            </FormPanel>
          )}
          {remaining > 0 && (
            <YStack gap="$sm">
              {bookingId && <Text fontWeight="700">{translateUi('Đặt phòng của đoàn')}</Text>}
              {bookingId ? (
                <>
                  <QueryFeedback
                    pending={booking.isLoading}
                    error={booking.error}
                    loaded={!!booking.data}
                    onRetry={() => void booking.refetch()}
                  />
                  {booking.data && (
                    <FormPanel padding={16} gap={8}>
                      <Text fontWeight="700">
                        {roomListLabel(
                          bookingRoomCodes(booking.data.rooms),
                          booking.data.stayingGuest?.fullName ||
                            booking.data.booker.fullName ||
                            translateUi('Khách chưa có tên'),
                        )}
                      </Text>
                      <Text>
                        {bookingRoomCodes(booking.data.rooms).length
                          ? booking.data.stayingGuest?.fullName ||
                            booking.data.booker.fullName ||
                            translateUi('Khách chưa có tên')
                          : translateUi('Chưa xếp phòng')}
                      </Text>
                      <Text muted fontSize={12}>
                        {formatStayTime(booking.data.checkIn, timeZone)} →{' '}
                        {formatStayTime(booking.data.checkOut, timeZone)}
                      </Text>
                      <Text muted>{translateMessage(bookingStatusLabels[booking.data.status])}</Text>
                      {bookingActions(booking.data).confirm && (
                        <Text muted fontSize={12}>
                          {translateUi('Đặt phòng đang giữ. Xác nhận trên Console trước khi nhận khách.')}
                        </Text>
                      )}
                      {pendingRooms.map((room, index) => (
                        <Button
                          key={room.id}
                          intent={room.id === preferredBookingRoomId ? 'primary' : 'outline'}
                          disabled={!canCheckIn || booking.isFetching}
                          onPress={() => onCheckIn(bookingId, room.id, [])}
                        >
                          {room.roomId
                            ? translateUi('Nhận phòng {0}', room.roomCode ?? '')
                            : translateUi('Chọn phòng cho phòng đặt {0}', index + 1)}
                        </Button>
                      ))}
                      {!pendingRooms.length && !bookingActions(booking.data).confirm && (
                        <Text muted>{translateUi('Đặt phòng này không còn phòng chờ nhận.')}</Text>
                      )}
                    </FormPanel>
                  )}
                  <Button
                    intent="ghost"
                    onPress={() => {
                      setPickedByHand(true);
                      onBooking(null);
                    }}
                  >
                    {translateUi('Chọn booking khác')}
                  </Button>
                </>
              ) : null}
            </YStack>
          )}
          <YStack gap="$md">
            <XStack alignItems="center" gap={8}>
              <Text fontSize={17} fontWeight="700">
                {translateUi('Khách trong đoàn')}
              </Text>
              <Badge>{group.data.group.people.length}</Badge>
            </XStack>
            {/* R5-14: the desk's one tab style. */}
            <NavigationTabs
              label={translateUi('Khách trong đoàn')}
              value={activeView}
              onValueChange={setView}
              options={[
                { value: 'waiting', label: translateUi('Đang chờ · {0}', remaining) },
                { value: 'assigned', label: translateUi('Đã nhận · {0}', assigned) },
                ...(unavailable?.people.length
                  ? [{ value: 'unavailable', label: translateUi('Không khả dụng ({0})', unavailable.people.length) }]
                  : []),
              ]}
            />
            {activeView === 'assigned' ? (
              assignedStays(group.data).map((stay) => (
                <AssignedStay key={stay.reservationId} dependencies={d} stay={stay} onPerson={setPersonId} />
              ))
            ) : (
              <YStack borderRadius="$lg" overflow="hidden" gap="$xs">
                {(activeView === 'waiting' ? available : (unavailable?.people ?? [])).map((person) => (
                  <XStack
                    key={person.id}
                    alignItems="center"
                    paddingVertical={8}
                    gap="$xs"
                    borderBottomWidth={1}
                    borderColor="$borderColor"
                  >
                    <Button
                      intent="ghost"
                      flex={1}
                      minWidth={0}
                      height="auto"
                      minHeight={64}
                      padding="$sm"
                      justifyContent="flex-start"
                      aria-haspopup="dialog"
                      onPress={() => setPersonId(person.id)}
                    >
                      <YStack
                        width={36}
                        height={36}
                        borderRadius="$circle"
                        backgroundColor="$operationsTabSurfaceThemed"
                        alignItems="center"
                        justifyContent="center"
                      >
                        <Text color="$actionTextThemed" fontSize={12} fontWeight="700">
                          {person.person?.fullName
                            .split(/\s+/)
                            .slice(-2)
                            .map((part) => part[0])
                            .join('') ?? '—'}
                        </Text>
                      </YStack>
                      <YStack flex={1} minWidth={0} gap="$xs" alignItems="stretch">
                        <Text fontWeight="600" textAlign="left">
                          {person.person?.fullName ?? translateUi('Thông tin đã được xóa')}
                        </Text>
                        <Text muted fontSize={12} textAlign="left">
                          {translateUi(
                            person.role === 'REPRESENTATIVE'
                              ? 'Đại diện nhóm'
                              : person.ageGroup === 'CHILD'
                                ? 'Trẻ em'
                                : 'Người đi cùng',
                          )}
                        </Text>
                      </YStack>
                      <ChevronRight size={16} color="$muted" />
                    </Button>
                  </XStack>
                ))}
              </YStack>
            )}
            {activeView === 'waiting' && !remaining && (
              <Text muted>{translateUi('Không còn khách khả dụng để nhận phòng trong bản khai này.')}</Text>
            )}
            {activeView === 'assigned' && !assigned && <Text muted>{translateUi('Chưa có khách nhận phòng.')}</Text>}
          </YStack>
          {progress?.complete && (
            <ContentDialogActions>
              <Button onPress={onComplete}>{translateUi('Hoàn tất')}</Button>
            </ContentDialogActions>
          )}
          {remaining > 0 && canReadBookings && !bookingId && (
            <Button
              intent="outline"
              height={56}
              justifyContent="space-between"
              icon={Search}
              iconAfter={ChevronRight}
              onPress={() => setLookupOpen(true)}
            >
              {translateUi('Tìm đặt phòng có sẵn')}
            </Button>
          )}
          {remaining > 0 && (
            <ContentDialogActions>
              {' '}
              {canCreate && declaredBooker(group.data) && (
                <Button intent={matched ? 'link' : 'primary'} onPress={() => onCreate([])}>
                  {translateUi('Tiếp tục xếp phòng')}
                </Button>
              )}
            </ContentDialogActions>
          )}
        </>
      )}
    </YStack>
  );
}

/** Each completed folder is an actual reservation, not an unsaved UI allocation. */
function AssignedStay({
  dependencies: d,
  stay,
  onPerson,
}: {
  dependencies: CheckInStayDependencies;
  stay: ReturnType<typeof assignedStays>[number];
  onPerson: (id: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const booking = useQuery({
    ...bookingQueryOptions(d.client, d.sessionScope, d.accommodationId, stay.bookingId ?? ''),
    enabled: !!stay.bookingId,
  });
  const room = booking.data?.rooms.find((item) => item.reservationId === stay.reservationId);
  return (
    <YStack borderWidth={1} borderColor="$borderColor" borderRadius="$md" padding="$sm" gap="$sm">
      <XStack alignItems="center" gap="$sm">
        <Button
          flex={1}
          justifyContent="flex-start"
          intent="ghost"
          icon={open ? ChevronDown : ChevronRight}
          aria-expanded={open}
          onPress={() => setOpen(!open)}
        >
          {room?.roomCode ? translateUi('Phòng {0} · Đã nhận', room.roomCode) : translateUi('Đã tạo lượt lưu trú')}
        </Button>
      </XStack>
      {open &&
        stay.people.map((person) => (
          <Button
            key={person.id}
            intent="ghost"
            height="auto"
            minHeight={48}
            justifyContent="flex-start"
            aria-haspopup="dialog"
            onPress={() => onPerson(person.id)}
          >
            <Text flex={1} fontSize={13} textAlign="left">
              {person.person?.fullName ?? translateUi('Thông tin đã được xóa')}
            </Text>
            <ChevronRight size={18} color="$muted" />
          </Button>
        ))}
    </YStack>
  );
}
