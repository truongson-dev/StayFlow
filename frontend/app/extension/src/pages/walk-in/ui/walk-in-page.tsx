import { ContentDialogActions } from '@di/ui/option-dialog.web';
import { DeclaredRoomPreference } from '@/widgets/declared-room-preference';
import { useRef, useState, type ComponentRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  WizardSteps,
  Bed,
  Users,
  CheckCircle,
  Label,
  ChoicePicker,
  SelectField,
  Text,
  XStack,
  YStack,
  Check,
  ChevronRight,
  FieldGroup,
  Form,
  FormPanel,
  useForm,
} from '@di/ui';
import { checkinGroupQueryOptions, usableIdentities } from '@repo/entities/guest';
import type { ReceivedReservation } from '@repo/entities/reservation';
import type { RegisterReservationDependencies } from '@repo/features/register-reservation';
import {
  declaredSelection,
  declaredStayFieldErrors,
  declaredStayFieldOrder,
  walkInDraft,
} from '@repo/features/check-in-stay';
import { translateFieldErrors, zonedTime } from '@repo/shared/lib';
import {
  roomTypeLabel,
  translateMessage,
  translateUi,
  useNavigationState,
  useUiLanguage,
  type NavigationReporter,
} from '@/shared/lib';
import { ArrivalStayFields, useArrivalStay, useWalkInAdmission, type ArrivalFeedback } from '@/widgets/arrival-stay';
import { ArrivalSuccess, arrivalSuccessDoneLabel } from '@/widgets/arrival-success';
import { EarlySurchargeChoice } from '@/widgets/early-surcharge';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';
import { RoomPicker } from '@/widgets/room-picker';

const renderFeedback = (state: ArrivalFeedback) => <QueryFeedback {...state} />;

interface Props {
  dependencies: RegisterReservationDependencies;
  timeZone: string;
  initialRoomId?: string;
  groupCode: string;
  initialPeople?: string[];
  canSearchGuests: boolean;
  canReadRoomTypes: boolean;
  canReadFloors?: boolean;
  canReadStatuses?: boolean;
  /** `billing.folio.read`: may waive the early check-in surcharge (otherwise it applies). */
  canWaiveEarlySurcharge: boolean;
  canReadRooms?: boolean;
  /** `configuration.business_policy.read`: the checkout time starts at the hotel's `stay.check_in_out` (B35). */
  canReadPolicies: boolean;
  onCreated: (reservation: ReceivedReservation) => void;
  onNavigationState?: NavigationReporter;
  successHeadingInShell?: boolean;
}
/** Room choices and assignments are local drafts. Only the final atomic reception request holds inventory. */
export function WalkInPage({
  dependencies: d,
  timeZone,
  initialRoomId,
  groupCode,
  initialPeople = [],
  canReadRoomTypes,
  canReadFloors = false,
  canReadStatuses = false,
  canWaiveEarlySurcharge,
  canReadRooms = true,
  canReadPolicies,
  onCreated,
  onNavigationState,
  successHeadingInShell = false,
}: Props) {
  useUiLanguage();
  const [now] = useState(() => new Date().toISOString());
  const [selectedRoom, setSelectedRoom] = useState(initialRoomId ?? '');
  const selected = selectedRoom ? [selectedRoom] : [];
  const [assignments, setAssignments] = useState<Record<string, string[]>>({});
  const [active, setActive] = useState(initialRoomId ?? '');
  const [step, setStep] = useState<'rooms' | 'people' | 'review'>('rooms');
  const [showEveryone, setShowEveryone] = useState(false);
  const [typeFilterOverride, setTypeFilter] = useState<string | null>(null);
  const [acknowledgedMismatch, setAcknowledgedMismatch] = useState('');
  const group = useQuery(checkinGroupQueryOptions(d.client, d.sessionScope, d.accommodationId, groupCode));
  // CI-06: every room of the walk-in takes the one rate plan chosen. T11: none is sold where an external PMS keeps the money.
  const stay = useArrivalStay({
    dependencies: d,
    timeZone,
    now,
    declaredCheckOut: group.data?.group.checkOutDate,
    canReadPolicies,
    canReadRoomTypes,
    canReadRooms,
  });
  const {
    today,
    context,
    ratePlanRequest,
    arrivalStatuses,
    availability,
    types,
    checkOut,
    problem,
    validRange,
    ready,
  } = stay;
  const admission = useWalkInAdmission({ dependencies: d, stay, canWaiveEarlySurcharge });
  const { create, result, sent, askedEarly, earlyChoice, setEarlyChoice, earlyDecision, unknownOutcome } = admission;
  const preferredTypeId = group.data?.group.preferredRoomTypeId ?? '';
  const typeFilter = typeFilterOverride ?? preferredTypeId;
  const suggestedRooms = typeFilter ? ready.filter((room) => room.roomTypeId === typeFilter) : ready;
  const allPeople = group.data ? usableIdentities(group.data) : [];
  const draft = walkInDraft(group.data, selected, assignments, availability.data ?? [], types.data ?? [], today);
  const mismatchedRooms = preferredTypeId
    ? draft.rooms
        .filter(
          ({ roomId }) => availability.data?.find((room) => room.roomId === roomId)?.roomTypeId !== preferredTypeId,
        )
        .map(({ roomId }) => roomId)
        .sort()
        .join('|')
    : '';
  const mismatchKey = mismatchedRooms ? `${group.data?.group.id}:${preferredTypeId}:${mismatchedRooms}` : '';
  const mismatchAcknowledged = !mismatchKey || acknowledgedMismatch === mismatchKey;
  const people =
    initialPeople.length && !showEveryone ? allPeople.filter((person) => initialPeople.includes(person.id)) : allPeople;
  const roomName = (id: string) => availability.data?.find((room) => room.roomId === id)?.roomCode ?? id;
  const roomDraftReady =
    selected.length === 1 &&
    draft.ready &&
    selected.every((id) => {
      const first = allPeople.find((person) => person.id === assignments[id]?.[0]);
      return first?.ageGroup === 'ADULT';
    });
  const activeRoom = availability.data?.find((room) => room.roomId === active);
  const activeType = types.data?.find((type) => type.id === activeRoom?.roomTypeId);
  const activeSelection = declaredSelection(group.data, assignments[active] ?? [], today, activeType ?? null);
  const admitted = new Set(draft.rooms.flatMap((room) => room.people.map((person) => person.identityId)));
  const moreToSeat = allPeople.some((person) => !admitted.has(person.id));
  useNavigationState(
    !create.isSuccess && (selected.length > 0 || stay.changed),
    create.isPending,
    onNavigationState,
    !!result,
  );
  const switchStep = (value: typeof step) => {
    if (create.isPending || unknownOutcome) return;
    // A surcharge question belongs to the rooms and guests it was asked for.
    admission.forget();
    if (value === 'people' && selectedRoom) setActive(selectedRoom);
    setStep(value);
  };
  const acknowledge = useRef<ComponentRef<typeof Button>>(null);
  const form = useForm({
    errors: translateFieldErrors(
      declaredStayFieldErrors({
        departure: problem,
        roomChosen: selected.length > 0,
        guests: roomDraftReady ? null : 'incomplete',
        selection: activeSelection,
        mismatchAcknowledged,
        earlyDecisionMissing: askedEarly !== null && earlyDecision === null,
      }),
      translateMessage,
    ),
    order: declaredStayFieldOrder,
    // An admission of unknown outcome is retried as sent, never edited or sent again.
    busy: create.isPending || unknownOutcome,
    steps: {
      order: ['rooms', 'people', 'review'] as const,
      current: step,
      onStep: switchStep,
      fields: { rooms: ['checkOut', 'roomId'], people: ['people'], review: ['roomType', 'earlySurcharge'] },
    },
  });
  const confirm = () => {
    const room = draft.rooms[0];
    if (room)
      admission.admit(
        {
          roomId: room.roomId,
          people: room.people,
          checkOut,
          checkinGroupCode: groupCode,
          ...ratePlanRequest,
        },
        room.people.map(({ identityId }) => ({
          id: identityId,
          fullName: allPeople.find((member) => member.id === identityId)?.person?.fullName ?? null,
        })),
      );
  };
  if (result)
    return (
      <ArrivalSuccess
        headingInShell={successHeadingInShell}
        dependencies={d}
        bookingCode={result.reservation.code}
        referenceLabel={translateUi('Lưu trú {0}', result.reservation.code)}
        autoGenerateQr={false}
        credential={result.guestCredential ?? undefined}
        rooms={[
          {
            reservationId: result.reservation.id,
            roomCode: admission.receipt?.roomCode ?? null,
            occupants: admission.receipt?.occupants ?? [],
            roomTypeName: admission.receipt?.roomTypeName,
            startsAt: result.reservation.startsAt,
            expiresAt: result.reservation.expiresAt,
            stayCode: result.reservation.code,
          },
        ]}
        timeZone={timeZone}
        busy={false}
        doneLabel={translateUi(arrivalSuccessDoneLabel(groupCode, moreToSeat)) ?? undefined}
        onDone={() => onCreated(result)}
      />
    );
  return (
    <Form form={form} onSubmit={confirm}>
      <YStack gap="$sm" className="arrival-flow" flexShrink={0}>
        {step === 'review' && group.data?.group && (
          <FieldGroup
            name="roomType"
            label={translateUi('Hạng phòng khách mong muốn')}
            control={acknowledge}
            flexShrink={0}
          >
            <DeclaredRoomPreference
              appearance="plain"
              group={group.data.group}
              acknowledgeRef={acknowledge}
              mismatch={!!mismatchKey}
              acknowledged={mismatchAcknowledged}
              onAcknowledge={() => setAcknowledgedMismatch(mismatchAcknowledged ? '' : mismatchKey)}
            />
          </FieldGroup>
        )}
        <WizardSteps
          icons={[
            <Bed key="rooms" size={18} color="$primaryForeground" />,
            <Users key="people" size={18} color={step === 'rooms' ? '$primary' : '$primaryForeground'} />,
            <CheckCircle key="review" size={18} color={step === 'review' ? '$primaryForeground' : '$primary'} />,
          ]}
          compact
          labels={[translateUi('Chọn phòng'), translateUi('Xếp khách'), translateUi('Xác nhận')]}
          {...form.wizard}
        />
        <FormPanel appearance="plain" padding={0} gap={8}>
          <Text fontWeight="700">{translateUi('Đoàn {0} · {1} khách chưa nhận phòng', groupCode, people.length)}</Text>
          <Text muted fontSize={12}>
            {translateUi('Bạn đang xếp thử. Phòng chỉ được giữ khi xác nhận nhận phòng.')}
          </Text>
        </FormPanel>
        <QueryFeedback
          pending={group.isPending || types.isLoading || context.isPending}
          error={group.error ?? types.error ?? context.error}
          loaded={[group, types, context].every((query) => !query.isError || !!query.data)}
          onRetry={() => {
            void group.refetch();
            void types.refetch();
            void context.refetch();
          }}
        />
        <OperationError error={askedEarly ? null : create.error} />
        {unknownOutcome && sent && (
          <YStack gap={8}>
            <Text muted>
              {translateUi(
                'Chưa nhận được kết quả. Thử lại đúng yêu cầu đã gửi để kiểm tra nhận phòng, không tạo lượt ở mới.',
              )}
            </Text>
            <Button disabled={create.isPending} onPress={admission.retry}>
              {translateUi('Thử lại yêu cầu nhận phòng')}
            </Button>
          </YStack>
        )}
        {step === 'rooms' && (
          <YStack gap="$sm" className="arrival-stage" flexShrink={0}>
            <ArrivalStayFields
              stay={stay}
              renderFeedback={renderFeedback}
              renderRoomPicker={(picker) => <RoomPicker dependencies={d} renderFeedback={renderFeedback} {...picker} />}
              rooms={suggestedRooms}
              roomId={selectedRoom}
              disabled={create.isPending || unknownOutcome}
              canReadRooms={canReadRooms}
              canReadFloors={canReadFloors}
              canReadStatuses={canReadStatuses}
              canReadRoomTypes={canReadRoomTypes}
              onPlan={(value) => {
                // A surcharge question belonged to the old plan.
                stay.choosePlan(value);
                if (askedEarly) create.reset();
              }}
              onRoom={(id) => {
                if (id !== selectedRoom) setAssignments({});
                setSelectedRoom(id);
                setActive(id);
              }}
              filter={
                <>
                  {preferredTypeId && (
                    <ChoicePicker
                      label={translateUi('Hạng phòng')}
                      value={typeFilter ? 'preferred' : 'all'}
                      disabled={create.isPending}
                      options={[
                        { value: 'preferred', label: translateUi('Hạng phòng khách chọn') },
                        { value: 'all', label: translateUi('Tất cả hạng phòng') },
                      ]}
                      onValueChange={(value) => setTypeFilter(value === 'preferred' ? preferredTypeId : '')}
                    />
                  )}
                  {typeFilter && !suggestedRooms.length && !availability.isPending && (
                    <YStack gap="$sm">
                      <Text muted>
                        {translateUi(
                          'Hạng phòng khách chọn chưa có phòng sẵn sàng. Xem hạng khác để tư vấn cho khách.',
                        )}
                      </Text>
                      <Button intent="outline" disabled={create.isPending} onPress={() => setTypeFilter('')}>
                        {translateUi('Xem tất cả hạng phòng')}
                      </Button>
                    </YStack>
                  )}
                </>
              }
            />
            <YStack flexShrink={0} gap="$sm" backgroundColor="$background">
              <Text>
                {translateUi(
                  'Đã chọn {0} phòng · Còn {1} khách chờ',
                  selected.length,
                  Math.max(0, allPeople.length - draft.peopleCount),
                )}
              </Text>
              {validRange && !typeFilter && !ready.length && !availability.isPending && (
                <Text muted>{translateUi('Không có phòng sẵn sàng đến giờ trả phòng này.')}</Text>
              )}
              <ContentDialogActions>
                <Form.Submit iconAfter={ChevronRight}>{translateUi('Tiếp tục · Xếp khách')}</Form.Submit>
              </ContentDialogActions>
            </YStack>
          </YStack>
        )}
        {step === 'people' && (
          <YStack gap="$md" className="arrival-stage">
            <Text fontWeight="700">
              {translateUi('Phòng {0} · {1} khách', roomName(active), assignments[active]?.length ?? 0)}
            </Text>
            {activeType && (
              <Text muted>
                {roomTypeLabel(activeType.name)} ·{' '}
                {translateUi('Tối đa {0} người lớn, {1} trẻ em', activeType.maxAdult, activeType.maxChildren)}
              </Text>
            )}
            {(!activeRoom?.available || !arrivalStatuses.includes(activeRoom.statusCode)) && (
              <Text color="$error">
                {translateUi('Phòng này vừa không còn trống. Chọn phòng khác; thông tin khách vẫn được giữ.')}
              </Text>
            )}
            {initialPeople.length > 0 && !showEveryone && (
              <Button intent="ghost" onPress={() => setShowEveryone(true)}>
                {translateUi('Hiện tất cả khách trong đoàn')}
              </Button>
            )}
            <FieldGroup name="people" label={translateUi('Khách trong phòng')}>
              <YStack gap="$md">
                {people.map((person) => {
                  const chosen = assignments[active]?.includes(person.id) ?? false;
                  const exceedsCapacity =
                    !chosen &&
                    declaredSelection(
                      group.data,
                      [...(assignments[active] ?? []), person.id],
                      today,
                      activeType ?? null,
                    ).overCapacity;
                  return (
                    <Button
                      key={person.id}
                      height="auto"
                      minHeight={52}
                      padding="$md"
                      justifyContent="flex-start"
                      intent={chosen ? 'secondary' : 'outline'}
                      disabled={exceedsCapacity}
                      aria-pressed={chosen}
                      onPress={() =>
                        setAssignments((old) => ({
                          ...old,
                          [active]: chosen
                            ? (old[active] ?? []).filter((id) => id !== person.id)
                            : [...(old[active] ?? []), person.id].sort((a, b) => {
                                const adult = (id: string) => people.find((p) => p.id === id)?.ageGroup === 'ADULT';
                                return Number(adult(b)) - Number(adult(a));
                              }),
                        }))
                      }
                    >
                      <XStack
                        width={24}
                        height={24}
                        flexShrink={0}
                        alignItems="center"
                        justifyContent="center"
                        borderRadius="$sm"
                        borderWidth={1}
                        borderColor={chosen ? '$primary' : '$borderColor'}
                        backgroundColor={chosen ? '$primary' : '$background'}
                      >
                        {chosen && <Check size={16} color="$primaryForeground" />}
                      </XStack>
                      <YStack flex={1} alignItems="flex-start">
                        <Text>{person.person?.fullName}</Text>
                        <Text muted fontSize={12}>
                          {translateUi(person.ageGroup === 'CHILD' ? 'Trẻ em' : 'Người lớn')}
                        </Text>
                      </YStack>
                    </Button>
                  );
                })}
                {activeSelection.people.length > 0 && (
                  <YStack gap="$xs">
                    <Label htmlFor="room-representative">{translateUi('Đại diện phòng')}</Label>
                    <SelectField
                      id="room-representative"
                      accessibilityLabel={translateUi('Đại diện phòng')}
                      value={activeSelection.people[0]?.ageGroup === 'ADULT' ? activeSelection.people[0].id : ''}
                      options={[
                        { value: '', label: translateUi('Chọn người lớn làm đại diện phòng') },
                        ...activeSelection.people
                          .filter((person) => person.ageGroup === 'ADULT')
                          .map((person) => ({ value: person.id, label: person.person?.fullName ?? '' })),
                      ]}
                      onValueChange={(id) => {
                        if (!activeSelection.people.some((person) => person.id === id && person.ageGroup === 'ADULT'))
                          return;
                        setAssignments((old) => ({
                          ...old,
                          [active]: [id, ...(old[active] ?? []).filter((value) => value !== id)],
                        }));
                      }}
                    />
                  </YStack>
                )}
              </YStack>
            </FieldGroup>
            <ContentDialogActions>
              <Form.Submit>
                {translateUi('Xem lại · {0} phòng, {1} khách', draft.rooms.length, draft.peopleCount)}
              </Form.Submit>
            </ContentDialogActions>
          </YStack>
        )}
        {step === 'review' && (
          <YStack gap="$md" className="arrival-stage">
            <Text fontSize={20} fontWeight="700">
              {translateUi('Nhận {0} phòng · {1} khách', draft.rooms.length, draft.peopleCount)}
            </Text>
            {draft.rooms.map((room) => (
              <YStack
                key={room.roomId}
                gap="$sm"
                padding="$md"
                borderWidth={1}
                borderColor={room.ready ? '$borderColor' : '$error'}
                borderRadius="$lg"
              >
                <Text fontWeight="700">{translateUi('Phòng {0}', roomName(room.roomId))}</Text>
                {room.people.map((person) => (
                  <Text key={person.identityId}>
                    {people.find((item) => item.id === person.identityId)?.person?.fullName}
                  </Text>
                ))}
                {!room.ready && (
                  <Text color="$error">
                    {translateUi('Phòng hoặc khách đã thay đổi. Quay lại xếp khách để kiểm tra.')}
                  </Text>
                )}
              </YStack>
            ))}
            <Text muted>
              {translateUi('Còn {1} khách chờ.', draft.ignoredRooms, people.length - draft.peopleCount)}
            </Text>
            {askedEarly && (
              <FieldGroup name="earlySurcharge" label={translateUi('Phụ thu nhận sớm')}>
                <EarlySurchargeChoice
                  due={askedEarly}
                  canWaive={canWaiveEarlySurcharge}
                  value={earlyChoice}
                  scheduled={
                    askedEarly.scheduledCheckIn
                      ? { time: zonedTime(askedEarly.scheduledCheckIn, timeZone), minutes: askedEarly.earlyMinutes }
                      : null
                  }
                  onValueChange={setEarlyChoice}
                />
              </FieldGroup>
            )}
            <ContentDialogActions>
              {/* The hotel's arrival terms decide whether the stay is priced: the admission waits for them to load. */}
              <Form.Submit disabled={!context.data}>
                {translateUi(create.isPending ? 'Đang nhận phòng…' : 'Xác nhận nhận phòng')}
              </Form.Submit>
            </ContentDialogActions>
            <ContentDialogActions>
              <Button intent="ghost" disabled={create.isPending || unknownOutcome} onPress={() => switchStep('people')}>
                {translateUi('Quay lại xếp khách')}
              </Button>
            </ContentDialogActions>
          </YStack>
        )}
      </YStack>
    </Form>
  );
}
