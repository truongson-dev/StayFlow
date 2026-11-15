import { ContentDialogActions } from '@di/ui/option-dialog.web';
import { ResourceGrid } from '@di/ui/resource-grid.web';
import { roomListLabel } from '@/shared/lib';
import { BookingArrivalContact } from '@/widgets/booking-arrival-contact';
import { DeclaredRoomPreference } from '@/widgets/declared-room-preference';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Text, XStack, YStack, Check, FieldGroup, Form, FormPanel, useForm } from '@di/ui';
import {
  availabilityQueryOptions,
  bookingQueryOptions,
  earlyCheckInQueryOptions,
  earlySurchargeAsked,
  earlySurchargeDecision,
  earlySurchargeDue,
  type CheckInResult,
  type EarlySurchargeChoiceValue,
} from '@repo/entities/booking';
import { checkinGroupQueryOptions, usableIdentities } from '@repo/entities/guest';
import type { CheckInProcess, CheckInWizardStep } from '@repo/features/check-in-process';
import { roomTypeCollectionQueryOptions } from '@repo/entities/property';
import {
  checkInSelection,
  bookedGuestPerson,
  checkInStayMutationOptions,
  declaredCheckInPeople,
  declaredSelectionGuests,
  declaredStayFieldErrors,
  declaredStayFieldOrder,
  declaredSelection,
  groupPaymentFieldOrder,
  manualPeopleFieldErrors,
  manualPeopleFieldOrder,
  sameGuestAnswer,
  sameGuestQuestion,
  toCheckInPerson,
  useGroupPaymentMode,
  useManualEntries,
  type CheckInStayDependencies,
  type SameGuestAnswer,
  type DeclaredStayField,
  type GroupPaymentFormField,
  type ManualEntryField,
} from '@repo/features/check-in-stay';
import { translateFieldErrors, zonedDate, zonedTime } from '@repo/shared/lib';
import {
  formatStayTime,
  roomTypeLabel,
  translateMessage,
  translateUi,
  useNavigationState,
  useUiLanguage,
  type NavigationReporter,
} from '@/shared/lib';
import { ArrivalSuccess, arrivalSuccessDoneLabel } from '@/widgets/arrival-success';
import { EarlySurchargeChoice } from '@/widgets/early-surcharge';
import { GroupPaymentField } from '@/widgets/group-payment';
import { ManualPeopleForm } from '@/widgets/manual-people';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';
import { SameGuestQuestionCard } from '@/widgets/same-guest-question';

interface Props {
  dependencies: CheckInStayDependencies;
  timeZone: string;
  bookingId: string;
  bookingRoomId: string;
  /** The declaration the guests come from; none where reception types them from their documents. */
  groupCode: string | null;
  initialPeople?: string[];
  canReadGroups: boolean;
  canReadRoomTypes: boolean;
  /** `guest.identity.read`: may see the tail of a declared identity document beside the booking's guest. */
  canReadIdentities: boolean;
  /** `billing.folio.read`: may waive the early check-in surcharge (otherwise it applies). */
  canWaiveEarlySurcharge: boolean;
  onDone: () => void;
  onNavigationState?: NavigationReporter;
  successHeadingInShell?: boolean;
  /** The arrival's check-in process: told which step is shown and when the room is committed and its QR handed over. */
  process?: Pick<CheckInProcess, 'wizardStep' | 'commitCaseId' | 'committed' | 'accessIssued'>;
}

const processStep = { room: 'rooms', people: 'people', confirm: 'review' } as const satisfies Record<
  string,
  CheckInWizardStep
>;

/** A room produces one reservation. Its occupants come from a declaration, or are typed by reception without one. */
export function CheckInPage({
  dependencies: d,
  timeZone,
  bookingId,
  bookingRoomId,
  groupCode,
  initialPeople = [],
  canReadGroups,
  canReadRoomTypes,
  canReadIdentities,
  canWaiveEarlySurcharge,
  onDone,
  onNavigationState,
  successHeadingInShell = false,
  process,
}: Props) {
  useUiLanguage();
  const booking = useQuery({
    ...bookingQueryOptions(d.client, d.sessionScope, d.accommodationId, bookingId),
    staleTime: 0,
  });
  const group = useQuery({
    ...checkinGroupQueryOptions(d.client, d.sessionScope, d.accommodationId, groupCode ?? ''),
    enabled: canReadGroups && groupCode !== null,
  });
  const types = useQuery({ ...roomTypeCollectionQueryOptions(d), enabled: canReadRoomTypes });
  const checkIn = useMutation(checkInStayMutationOptions(d));
  const [step, showStep] = useState<'room' | 'people' | 'confirm'>('room');
  const [now] = useState(() => new Date().toISOString());
  const [roomId, setRoomId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>(initialPeople);
  const [result, setResult] = useState<CheckInResult | null>(null);
  const [moreToSeatAfterSuccess, setMoreToSeatAfterSuccess] = useState(false);
  const [earlyChoice, setEarlyChoice] = useState<EarlySurchargeChoiceValue>(null);
  const [givenSameGuest, setGivenSameGuest] = useState<{ key: string; answer: SameGuestAnswer } | null>(null);
  const initialized = useRef(false);
  const acknowledge = useRef<ComponentRef<typeof Button>>(null);
  const [acknowledgedMismatch, setAcknowledgedMismatch] = useState('');
  const today = zonedDate(now, timeZone);
  const typed = groupCode === null;
  const entry = typed ? 'manual' : 'code';
  /** Every step change tells the process what is now shown. */
  const setStep = (next: typeof step) => {
    showStep(next);
    process?.wizardStep(processStep[next], entry);
  };
  // Typed at the desk, the primary guest opens as the booking's own guest, so the stay keeps that profile.
  const bookedGuest = useMemo(() => (typed ? bookedGuestPerson(booking.data) : null), [typed, booking.data]);
  const manual = useManualEntries(today, bookedGuest);
  const payment = useGroupPaymentMode(d, booking.data, group.data?.group.paymentMode);
  const room = booking.data?.rooms.find((item) => item.id === bookingRoomId);
  useEffect(() => {
    if (initialized.current || !room || booking.isFetching) return;
    initialized.current = true;
    // The wizard opens on the Người step where the booking already assigned the room.
    const first = room.roomId ? 'people' : 'room';
    showStep(first);
    if (room.status === 'PENDING') process?.wizardStep(processStep[first], entry);
  }, [room, booking.isFetching, process, entry]);
  const availability = useQuery({
    ...availabilityQueryOptions(d.client, d.sessionScope, d.accommodationId, {
      checkIn: now,
      checkOut: booking.data?.checkOut ?? now,
      roomTypeId: room?.roomTypeId,
    }),
    enabled: !!room && step === 'room',
  });
  // B34: what arriving now costs before the standard check-in time, asked before the desk confirms.
  const early = useQuery({
    ...earlyCheckInQueryOptions(d.client, d.sessionScope, d.accommodationId, bookingId, bookingRoomId),
    enabled: step === 'confirm' && room?.status === 'PENDING' && !result,
  });
  const askedEarly = earlySurchargeAsked(checkIn.error);
  const earlyDue = askedEarly ?? earlySurchargeDue(early.data);
  const earlyDecision = earlySurchargeDecision(canWaiveEarlySurcharge, earlyChoice);
  const preferredTypeId = group.data?.group.preferredRoomTypeId;
  const mismatchKey =
    preferredTypeId && room && preferredTypeId !== room.roomTypeId
      ? `${group.data?.group.id}:${bookingRoomId}:${preferredTypeId}:${room.roomTypeId}`
      : '';
  const mismatchAcknowledged = !mismatchKey || mismatchKey === acknowledgedMismatch;
  const available = group.data ? usableIdentities(group.data) : [];
  const type = types.data?.find((item) => item.id === room?.roomTypeId);
  const selection = declaredSelection(group.data, selected, today, type ?? null);
  const { people } = selection;
  // A QR declarer carries no guest profile: the desk says whether it is the booking's guest (never matched by name).
  const sameGuest = typed ? null : sameGuestQuestion(booking.data, people, canReadIdentities);
  const sameGuestChoice = sameGuestAnswer(sameGuest, givenSameGuest);
  const typedSelection = checkInSelection(manual.occupants, type ?? null);
  const names = typed
    ? manual.entries.map(({ person }) => person.fullName.trim())
    : people.map((person) => person.person?.fullName);
  const ready = availability.data?.filter((item) => item.available && item.statusCode === 'READY') ?? [];
  const roomName = ready.find((item) => item.roomId === roomId)?.roomCode ?? room?.roomCode ?? '';
  useNavigationState(
    !result && (selected.length > 0 || roomId !== null || manual.started),
    checkIn.isPending,
    onNavigationState,
    !!result,
  );
  const form = useForm<DeclaredStayField | ManualEntryField | GroupPaymentFormField, 'room' | 'people' | 'confirm'>({
    errors: translateFieldErrors(
      {
        ...(typed ? manualPeopleFieldErrors(manual.entries, today) : {}),
        ...declaredStayFieldErrors({
          roomChosen: !!roomId || !!room?.roomId,
          // The birth date of a typed representative is already worded on its own field.
          guests: typed ? (typedSelection.overCapacity ? 'incomplete' : null) : declaredSelectionGuests(selection),
          selection: typed ? { overCapacity: typedSelection.overCapacity, representativeProblem: false } : selection,
          mismatchAcknowledged,
          earlyDecisionMissing: earlyDue !== null && earlyDecision === null,
          sameGuestMissing: sameGuest !== null && sameGuestChoice === null,
        }),
        ...payment.errors,
      },
      translateMessage,
    ),
    order: [
      ...(typed ? manualPeopleFieldOrder(manual.entries) : []),
      ...declaredStayFieldOrder,
      ...groupPaymentFieldOrder,
    ],
    busy: checkIn.isPending,
    steps: {
      order: ['room', 'people', 'confirm'] as const,
      current: step,
      onStep: setStep,
      fields: {
        room: ['roomId'],
        people: typed ? [...manualPeopleFieldOrder(manual.entries), 'people'] : ['people'],
        confirm: ['roomType', 'earlySurcharge', ...groupPaymentFieldOrder, 'sameGuest'],
      },
    },
  });
  function confirm() {
    const processCaseId = process?.commitCaseId();
    // Declared people this room leaves without one: the arrival goes on to its next room. A typed entry is one room.
    const moreToSeat = !typed && available.some((person) => !selected.includes(person.id));
    checkIn.mutate(
      {
        bookingId,
        bookingRoomId,
        ...(roomId ? { roomId } : {}),
        ...(groupCode === null ? {} : { checkinGroupCode: groupCode }),
        people: typed
          ? manual.occupants.map(toCheckInPerson)
          : declaredCheckInPeople(people, sameGuest, sameGuestChoice),
        ...(earlyDue && earlyDecision ? { applyEarlySurcharge: earlyDecision === 'apply' } : {}),
        ...payment.request,
        ...(processCaseId ? { processCaseId } : {}),
      },
      {
        onSuccess: (done) => {
          setMoreToSeatAfterSuccess(moreToSeat);
          setResult(done);
          process?.committed(moreToSeat);
        },
        onError: () => {
          if (!typed) void group.refetch();
          void booking.refetch();
        },
      },
    );
  }
  if (result) {
    const stay = result.booking.rooms.find((item) => item.id === bookingRoomId);
    return (
      <ArrivalSuccess
        dependencies={d}
        bookingCode={result.booking.code}
        rooms={
          stay
            ? [
                {
                  ...stay,
                  roomTypeName: types.data?.find((item) => item.id === stay.roomTypeId)?.name,
                  startsAt: stay.checkedInAt,
                  expiresAt: result.booking.checkOut,
                },
              ]
            : []
        }
        headingInShell={successHeadingInShell}
        credential={result.guestCredential}
        timeZone={timeZone}
        busy={false}
        onDone={onDone}
        doneLabel={translateUi(arrivalSuccessDoneLabel(groupCode, moreToSeatAfterSuccess)) ?? undefined}
        onIssued={process?.accessIssued}
      />
    );
  }
  if (!booking.data || !room)
    return <QueryFeedback pending={booking.isPending} error={booking.error} onRetry={() => void booking.refetch()} />;
  if (room.status !== 'PENDING')
    return (
      <YStack gap="$md">
        <Text>{translateUi('Phòng này đã được xử lý. Về nhóm để xem trạng thái mới nhất.')}</Text>
        <ContentDialogActions>
          <Button onPress={onDone}>{translateUi('Về nhóm khách')}</Button>
        </ContentDialogActions>
      </YStack>
    );
  return (
    <Form form={form} onSubmit={confirm}>
      <YStack gap="$md">
        {group.data?.group && (
          <FieldGroup
            name="roomType"
            label={translateUi('Hạng phòng khách mong muốn')}
            control={acknowledge}
            flexShrink={0}
          >
            <DeclaredRoomPreference
              group={group.data.group}
              acknowledgeRef={acknowledge}
              mismatch={!!mismatchKey}
              acknowledged={mismatchAcknowledged}
              onAcknowledge={
                step === 'confirm' ? () => setAcknowledgedMismatch(mismatchAcknowledged ? '' : mismatchKey) : undefined
              }
            />
          </FieldGroup>
        )}
        {/* R5-31 #10: the heading and its step line read as one block; sections keep the wider gap. */}
        <FormPanel padding={16} gap={8}>
          <Text fontWeight="700">
            {[roomListLabel(roomName ? [roomName] : []), type ? roomTypeLabel(type.name) : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Text muted fontSize={12}>
            {translateUi(
              step === 'room'
                ? typed
                  ? 'Chọn phòng → Nhập khách → Nhận phòng'
                  : 'Chọn phòng → Chia khách → Nhận phòng'
                : step === 'people'
                  ? typed
                    ? 'Nhập khách → Nhận phòng'
                    : 'Chia khách → Nhận phòng'
                  : 'Nhận phòng',
            )}
          </Text>
        </FormPanel>
        {step === 'room' && (
          <YStack gap="$sm">
            {room.roomId && (
              <Button
                intent="outline"
                onPress={() => {
                  setRoomId(null);
                  setStep('people');
                }}
              >
                {translateUi('Giữ phòng đã xếp {0}', room.roomCode ?? '')}
              </Button>
            )}
            <QueryFeedback
              pending={availability.isLoading}
              error={availability.error}
              loaded={!!availability.data}
              onRetry={() => void availability.refetch()}
            />
            {availability.data && ready.length === 0 && (
              <Text muted>{translateUi('Không có phòng cùng hạng đang sẵn sàng.')}</Text>
            )}
            <FieldGroup name="roomId" label={translateUi('Chọn phòng')}>
              <ResourceGrid
                label={translateUi('Chọn phòng')}
                cardSize="xsmall"
                cardFields={['subtitle', 'status']}
                items={ready.map((item) => ({
                  id: item.roomId,
                  label: item.roomCode,
                  title: item.roomCode,
                  subtitle: type ? roomTypeLabel(type.name) : undefined,
                  status: { label: translateUi('Sẵn sàng'), tone: 'success' },
                  selected: roomId === item.roomId,
                  onPress: () => setRoomId(item.roomId),
                }))}
              />
            </FieldGroup>
            <ContentDialogActions>
              <Form.Submit>{translateUi('Tiếp tục')}</Form.Submit>
            </ContentDialogActions>
          </YStack>
        )}
        {step === 'people' && typed && (
          <YStack gap="$sm">
            <XStack alignItems="center" gap="$sm">
              <Button intent="ghost" onPress={() => setStep('room')}>
                {translateUi('Đổi phòng')}
              </Button>
            </XStack>
            <ManualPeopleForm
              entries={manual.entries}
              today={today}
              disabled={checkIn.isPending}
              canAdd={manual.canAdd}
              canRemove={manual.canRemove}
              onChange={manual.change}
              onAdd={manual.add}
              onRemove={manual.remove}
            />
            <FieldGroup name="people" label={translateUi('Người ở ({0})', manual.entries.length)}>
              {type && (
                <Text muted fontSize={12}>
                  {translateUi('Sức chứa tối đa: {0} người lớn · {1} trẻ em', type.maxAdult, type.maxChildren)}
                </Text>
              )}
            </FieldGroup>
            <ContentDialogActions>
              <Form.Submit>{translateUi('Tiếp tục')}</Form.Submit>
            </ContentDialogActions>
          </YStack>
        )}
        {step === 'people' && !typed && (
          <YStack gap="$sm">
            <XStack alignItems="center" gap="$sm">
              <Button intent="ghost" onPress={() => setStep('room')}>
                {translateUi('Đổi phòng')}
              </Button>
            </XStack>
            <Text muted>{translateUi('Chọn khách vào phòng. Khách đầu tiên là người đại diện.')}</Text>
            <QueryFeedback
              pending={group.isLoading}
              error={group.error}
              loaded={!!group.data}
              onRetry={() => void group.refetch()}
            />
            {available.map((person) => (
              <Button
                key={person.id}
                intent="outline"
                height="auto"
                minHeight={48}
                padding="$sm"
                aria-pressed={selected.includes(person.id)}
                onPress={() =>
                  setSelected((old) =>
                    old.includes(person.id) ? old.filter((id) => id !== person.id) : [...old, person.id],
                  )
                }
              >
                <YStack width={18} height={18} flexShrink={0} alignItems="center" justifyContent="center">
                  {selected.includes(person.id) && <Check size={18} color="$actionTextThemed" />}
                </YStack>
                <YStack flex={1} minWidth={0} alignItems="stretch">
                  <Text textAlign="left">{person.person?.fullName}</Text>
                  <Text muted fontSize={11} textAlign="left">
                    {translateUi(person.ageGroup === 'CHILD' ? 'Trẻ em' : 'Người lớn')}
                  </Text>
                </YStack>
              </Button>
            ))}
            {!available.length && group.data && (
              <Text muted>{translateUi('Nhóm không còn người nào để nhận phòng.')}</Text>
            )}
            <FieldGroup name="people" label={translateUi('Người ở ({0})', people.length)}>
              <FormPanel padding={16} gap={8}>
                <Text fontWeight="600">{translateUi('Người ở ({0})', people.length)}</Text>
                {people.map((person, index) => (
                  // Every occupant row is one button high, with or without its action.
                  <XStack key={person.id} gap="$sm" alignItems="center" minHeight="$button">
                    <Text flex={1} fontSize={13}>
                      {person.person?.fullName}
                      {index === 0 ? ' · ' + translateUi('Đại diện') : ''}
                    </Text>
                    {index > 0 && (
                      <Button
                        intent="ghost"
                        onPress={() => setSelected([person.id, ...selected.filter((id) => id !== person.id)])}
                      >
                        {translateUi('Làm đại diện')}
                      </Button>
                    )}
                  </XStack>
                ))}
              </FormPanel>
            </FieldGroup>
            {type && (
              <Text muted fontSize={12}>
                {translateUi('Sức chứa tối đa: {0} người lớn · {1} trẻ em', type.maxAdult, type.maxChildren)}
              </Text>
            )}
            <ContentDialogActions>
              <Form.Submit disabled={group.isFetching}>{translateUi('Tiếp tục')}</Form.Submit>
            </ContentDialogActions>
          </YStack>
        )}
        {step === 'confirm' && (
          <YStack gap="$md">
            <YStack gap={4}>
              <Text>{names.join(' · ')}</Text>
              <Text muted fontSize={12}>
                {translateUi('Trả phòng: {0}', formatStayTime(booking.data.checkOut, timeZone))}
              </Text>
            </YStack>
            {earlyDue && (
              <FieldGroup name="earlySurcharge" label={translateUi('Phụ thu nhận sớm')}>
                <EarlySurchargeChoice
                  due={earlyDue}
                  canWaive={canWaiveEarlySurcharge}
                  value={earlyChoice}
                  scheduled={
                    earlyDue.scheduledCheckIn
                      ? { time: zonedTime(earlyDue.scheduledCheckIn, timeZone), minutes: earlyDue.earlyMinutes }
                      : null
                  }
                  onValueChange={setEarlyChoice}
                />
              </FieldGroup>
            )}
            <QueryFeedback
              pending={early.isLoading}
              error={early.error}
              loaded={!!early.data}
              onRetry={() => void early.refetch()}
            />
            <GroupPaymentField payment={payment} disabled={checkIn.isPending} />
            {payment.locked && (
              <QueryFeedback
                pending={payment.loading}
                error={payment.loadError}
                loaded={payment.value !== null}
                failed={translateUi('Chưa tải được cách thanh toán của đoàn.')}
                onRetry={payment.retry}
              />
            )}
            <BookingArrivalContact
              booker={booking.data.booker}
              expected={booking.data.stayingGuest}
              declared={
                typed
                  ? manual.entries.map(({ person }) => ({
                      fullName: person.fullName.trim(),
                      phone: person.phone.trim(),
                    }))
                  : (group.data?.group.people.map((identity) => identity.person ?? {}) ?? [])
              }
            />
            {sameGuest && (
              <FieldGroup name="sameGuest" label={translateUi('Người khai báo có phải người đặt phòng không?')}>
                <SameGuestQuestionCard
                  question={sameGuest}
                  answer={sameGuestChoice}
                  busy={checkIn.isPending}
                  onAnswer={(answer) => setGivenSameGuest({ key: sameGuest.key, answer })}
                />
              </FieldGroup>
            )}
            {askedEarly === null && <OperationError error={checkIn.error} />}
            <ContentDialogActions>
              <Form.Submit disabled={group.isFetching || early.isLoading}>
                {translateUi(checkIn.isPending ? 'Đang nhận phòng…' : 'Xác nhận nhận phòng')}
              </Form.Submit>
            </ContentDialogActions>
            <ContentDialogActions>
              <Button intent="ghost" disabled={checkIn.isPending} onPress={() => setStep('people')}>
                {translateUi('Quay lại')}
              </Button>
            </ContentDialogActions>
          </YStack>
        )}
      </YStack>
    </Form>
  );
}
