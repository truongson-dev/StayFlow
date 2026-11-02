import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Button,
  FieldGroup,
  Form,
  FormSection,
  LoadFailedState,
  ChoicePicker,
  Text,
  ToastNotice,
  WizardPanel,
  WizardSteps,
  useForm,
} from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import {
  bookingActions,
  bookingQueryOptions,
  bookingStayGuest,
  availabilityQueryOptions,
  earlyCheckInQueryOptions,
  earlySurchargeAsked,
  earlySurchargeDecision,
  bookingStatusLabels,
  earlySurchargeDue,
  minutesLabel,
  type CheckInResult,
  type EarlySurchargeChoiceValue,
} from '@repo/entities/booking';
import { guestQueryOptions } from '@repo/entities/guest';
import { roomTypeCollectionQueryOptions } from '@repo/entities/property';
import {
  arrivalRooms,
  checkInStayMutationOptions,
  checkInSelection,
  groupPaymentFieldOrder,
  heldRoomReady,
  manualCheckInField,
  manualPeopleFieldErrors,
  manualPeopleFieldOrder,
  bookedGuestPerson,
  manualPeopleFieldValues,
  readyRooms,
  toCheckInPerson,
  useGroupPaymentMode,
  useManualEntries,
  type CheckInStayDependencies,
  type GroupPaymentFormField,
  type ManualEntryField,
} from '@repo/features/check-in-stay';
import { confirmBookingMutationOptions } from '@repo/features/confirm-booking';
import { formatMoney, translateFieldErrors, zonedDate, zonedTime, type FieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import { CheckInMoneyStep } from './check-in-money-step';
import { CheckInPeopleStep } from './check-in-people-step';
import { CheckInRoomStep } from './check-in-room-step';
import { CheckInRecap } from './check-in-step-parts';
import { CheckInSuccess } from './check-in-success';
import { CheckInSummary } from './check-in-summary';
import { GroupPaymentSection } from './group-payment-section';

/** The dialog's own fields; each occupant's fields are named after the occupant (`ManualEntryField`). */
type DrawerField = 'bookingRoomId' | 'roomId' | 'people' | 'earlySurcharge';
type Step = 'room' | 'people' | 'money';

/**
 * Manual check-in (C06), one question at a time: the room, the people staying, then the guest's money with how a
 * group pays and the early surcharge. An external PMS hotel handles no money, so the room is handed over from the
 * people step. The first occupant is the primary guest and opens with what the booking knows about its Người lưu trú.
 * A room the booking already holds, when it is its only one and ready, passes the first step by itself. The money
 * shown never blocks the check-in.
 */
export function ManualCheckIn({
  dependencies: d,
  timeZone,
  bookingId,
  managedStays,
  can,
  onPending,
  onDirty,
  onClose,
  children,
}: {
  dependencies: CheckInStayDependencies;
  timeZone: string;
  bookingId: string;
  /** False in an external PMS hotel: no money step and no surcharge. */
  managedStays: boolean;
  can: (permission: string) => boolean;
  onPending: (value: boolean) => void;
  onDirty: (value: boolean) => void;
  /** Asks to close; the caller confirms first when the form holds unsaved input. */
  onClose: () => void;
  /** Dialogs the caller stacks above this one (the leave confirmation). */
  children?: ReactNode;
}) {
  const { t, message, intl } = useConsoleText();
  const booking = useQuery(bookingQueryOptions(d.client, d.sessionScope, d.accommodationId, bookingId));
  const confirm = useMutation(confirmBookingMutationOptions(d));
  const checkIn = useMutation(checkInStayMutationOptions(d));
  const [picked, setPicked] = useState('');
  const [roomId, setRoomId] = useState('');
  const [received, setReceived] = useState<{ result: CheckInResult; bookingRoomId: string } | null>(null);
  const [now] = useState(() => new Date().toISOString());
  const [earlyChoice, setEarlyChoice] = useState<EarlySurchargeChoiceValue>(null);
  const [opened, setOpened] = useState<Step | null>(null);
  const [heading, setHeading] = useState<1 | -1>(1);
  const arrivals = booking.data ? arrivalRooms(booking.data) : [];
  const row = arrivals.length === 1 ? arrivals[0] : arrivals.find((room) => room.id === picked);
  const bookingRoomId = row?.id ?? '';
  // B34: the early check-in surcharge is quoted before the desk confirms; only a folio reader may waive it (I9).
  const early = useQuery({
    ...earlyCheckInQueryOptions(d.client, d.sessionScope, d.accommodationId, bookingId, bookingRoomId),
    enabled: managedStays && row?.status === 'PENDING' && can('booking.stay.check_in') && !received,
  });
  const canWaiveEarly = can('billing.folio.read');
  const askedEarly = earlySurchargeAsked(checkIn.error);
  const earlyDue = managedStays ? (askedEarly ?? earlySurchargeDue(early.data)) : null;
  const earlyDecision = earlySurchargeDecision(canWaiveEarly, earlyChoice);
  const types = useQuery({ ...roomTypeCollectionQueryOptions(d), enabled: can('property.room_type.read') });
  const type = types.data?.find((item) => item.id === row?.roomTypeId);
  const canReadRooms = can('property.room.read');
  const availability = useQuery({
    ...availabilityQueryOptions(d.client, d.sessionScope, d.accommodationId, {
      checkIn: now,
      checkOut: booking.data?.checkOut ?? now,
      roomTypeId: row?.roomTypeId,
    }),
    enabled: !!row && canReadRooms && !received,
  });
  const ready = readyRooms(availability.data ?? []);
  // Null while the list cannot say; the backend decides then, as it does for any room.
  const heldReady = row?.roomId && availability.data ? heldRoomReady(availability.data, row.roomId) : null;
  const chosenRoomId = ready.some((room) => room.roomId === roomId) ? roomId : '';
  const held = row?.roomId && heldReady ? { roomId: row.roomId, roomCode: row.roomCode ?? '' } : null;
  const rooms = [...(held ? [held] : []), ...ready.filter((room) => room.roomId !== held?.roomId)];
  const roomCode = rooms.find((room) => room.roomId === chosenRoomId)?.roomCode ?? row?.roomCode ?? '';

  const today = zonedDate(now, timeZone);
  const stayGuest = booking.data ? bookingStayGuest(booking.data) : null;
  // A profile gives the guest's nationality; it records no view, unlike the sealed identity this form never reads.
  const profile = useQuery({
    ...guestQueryOptions(d.client, d.sessionScope, d.accommodationId, stayGuest?.guestId ?? ''),
    enabled: !!bookedGuestPerson(booking.data) && can('guest.guest.read') && !received,
  });
  // The primary guest opens as the booking's own guest, so the stay keeps that profile.
  const bookedGuest = useMemo(() => bookedGuestPerson(booking.data, profile.data), [booking.data, profile.data]);
  const manual = useManualEntries(today, bookedGuest);
  const payment = useGroupPaymentMode(d, booking.data);
  const selection = checkInSelection(manual.occupants, type ?? null);
  const { overCapacity } = selection;
  const pending = checkIn.isPending || confirm.isPending;
  const problems: FieldErrors<DrawerField> = {
    ...(!row
      ? { bookingRoomId: { key: 'Chọn phòng nhận khách.' } }
      : !chosenRoomId && (!row.roomId || heldReady === false)
        ? { roomId: { key: 'Chọn một phòng đang sẵn sàng để tiếp tục.' } }
        : {}),
    ...(overCapacity ? { people: { key: 'Số người vượt sức chứa tối đa của phòng.' } } : {}),
    ...(earlyDue && earlyDecision === null
      ? { earlySurcharge: { key: 'Chọn tính hoặc miễn phụ thu nhận phòng sớm.' } }
      : {}),
  };
  const order: readonly Step[] = managedStays ? ['room', 'people', 'money'] : ['room', 'people'];
  const step = opened ?? (arrivals.length === 1 && heldReady ? 'people' : 'room');
  const moveTo = (target: Step) => {
    setHeading(order.indexOf(target) < order.indexOf(step) ? -1 : 1);
    setOpened(target);
  };
  const refusal = checkIn.error && !askedEarly ? checkIn.error : null;
  const refusedField = manualCheckInField(refusal, manual.entries);
  const form = useForm<DrawerField | ManualEntryField | GroupPaymentFormField, Step>({
    errors: translateFieldErrors(
      { ...manualPeopleFieldErrors(manual.entries, today), ...problems, ...payment.errors },
      message,
    ),
    order: [
      'bookingRoomId',
      'roomId',
      ...manualPeopleFieldOrder(manual.entries),
      'people',
      ...groupPaymentFieldOrder,
      'earlySurcharge',
    ],
    values: {
      ...manualPeopleFieldValues(manual.entries),
      bookingRoomId,
      roomId,
      people: manual.entries.length,
      earlySurcharge: earlyChoice,
    },
    server: refusal && { ...(refusedField ? { field: refusedField } : {}), message: message(requestError(refusal)) },
    busy: pending,
    steps: {
      order,
      current: step,
      onStep: moveTo,
      fields: {
        room: ['bookingRoomId', 'roomId'],
        people: (field) => field === 'people' || field.includes('.'),
        money: [...groupPaymentFieldOrder, 'earlySurcharge'],
      },
    },
    reveal: (field) => {
      if (field === 'bookingRoomId' || field === 'roomId') moveTo('room');
      else if (field === 'earlySurcharge' || field === 'paymentMode') moveTo('money');
      else moveTo('people');
    },
  });
  const dirty = !received && manual.started;
  useEffect(() => {
    onPending(pending);
    return () => onPending(false);
  }, [pending, onPending]);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const submit = () =>
    can('booking.stay.check_in') &&
    checkIn.mutate(
      {
        bookingId,
        bookingRoomId,
        ...(chosenRoomId ? { roomId: chosenRoomId } : {}),
        people: manual.occupants.map(toCheckInPerson),
        ...(earlyDue && earlyDecision ? { applyEarlySurcharge: earlyDecision === 'apply' } : {}),
        ...payment.request,
      },
      {
        onSuccess: (result) => setReceived({ result, bookingRoomId }),
        onError: () => {
          void booking.refetch();
          void availability.refetch();
        },
      },
    );
  const pickBooked = (id: string) => {
    setPicked(id);
    setRoomId('');
    setEarlyChoice(null);
    checkIn.reset();
  };
  const receiveNext = () => {
    setReceived(null);
    setOpened(null);
    setPicked('');
    setRoomId('');
    setEarlyChoice(null);
    payment.reset();
    manual.reset();
    form.reset();
    checkIn.reset();
  };
  const overlay = (body: ReactNode, footer: ReactNode) => (
    <Form form={form} onSubmit={submit}>
      <DesktopOverlay
        mode="dialog"
        workflow
        showClose
        title={t('Nhận phòng cho khách')}
        onClose={onClose}
        contentGap={20}
        footer={footer}
      >
        {body}
        {children}
      </DesktopOverlay>
    </Form>
  );
  if (received) {
    const { result } = received;
    const room = result.booking.rooms.find((item) => item.id === received.bookingRoomId);
    return overlay(
      <CheckInSuccess
        key={result.guestCredential.reservationId}
        dependencies={d}
        result={result}
        room={room}
        roomTypeName={types.data?.find((item) => item.id === room?.roomTypeId)?.name}
        timeZone={timeZone}
        canReadHotel={can('property.accommodation.read')}
      />,
      <>
        <Button intent="outline" onPress={onClose}>
          {t('Đóng')}
        </Button>
        {arrivalRooms(result.booking).length > 0 && <Button onPress={receiveNext}>{t('Nhận phòng tiếp')}</Button>}
      </>,
    );
  }
  const data = booking.data;
  const recapRoom = {
    label: t('Phòng {0}', roomCode),
    editLabel: t('Sửa phòng'),
    onEdit: () => form.goTo('room'),
  };
  const recapPeople = {
    label: t('{0} người ở', manual.entries.length),
    editLabel: t('Sửa người ở'),
    onEdit: () => form.goTo('people'),
  };
  return overlay(
    <>
      {booking.isPending && <Text>{t('Đang tải…')}</Text>}
      {booking.isError && (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: () => void booking.refetch() }} eventKey={booking.error}>
            {message(requestError(booking.error))}
          </ToastNotice>
          {!data && <LoadFailedState message={t('Chưa tải được đặt phòng.')} onRetry={() => void booking.refetch()} />}
        </>
      )}
      {data && (
        <>
          <CheckInSummary booking={data} roomTypes={types.data ?? []} today={today} timeZone={timeZone}>
            {bookingActions(data).confirm && (
              <>
                <Text muted>{message(bookingStatusLabels[data.status])}</Text>
                {can('booking.booking.update') && (
                  <Button intent="outline" disabled={pending} onPress={() => confirm.mutate(bookingId)}>
                    {t('Xác nhận đặt phòng')}
                  </Button>
                )}
              </>
            )}
          </CheckInSummary>
          {confirm.isError && (
            <ToastNotice eventKey={confirm.error}>{message(requestError(confirm.error))}</ToastNotice>
          )}
          <WizardSteps
            animated
            labels={[t('Chọn phòng'), t('Người ở'), ...(managedStays ? [t('Tiền')] : [])]}
            {...form.wizard}
          />
          <WizardPanel step={step} direction={heading}>
            {step === 'room' && (
              <CheckInRoomStep
                arrivals={arrivals}
                row={row}
                roomTypes={types.data ?? []}
                rooms={rooms}
                selectedRoomId={chosenRoomId || held?.roomId || ''}
                holdsUnreadyRoom={heldReady === false}
                availability={availability}
                canReadRooms={canReadRooms}
                needsConfirming={bookingActions(data).confirm}
                pending={pending}
                onPickBooked={pickBooked}
                onPickRoom={(id) => setRoomId(id === held?.roomId ? '' : id)}
              />
            )}
            {step === 'people' && (
              <>
                <CheckInPeopleStep
                  manual={manual}
                  today={today}
                  capacity={type}
                  overCapacity={overCapacity && !form.error('people')}
                  pending={pending}
                />
                {roomCode && <CheckInRecap items={[recapRoom]} />}
              </>
            )}
            {step === 'money' && (
              <>
                <CheckInMoneyStep
                  dependencies={d}
                  bookingId={bookingId}
                  roomCount={data.rooms.filter((room) => room.status !== 'CANCELLED').length}
                  canRead={can('billing.folio.read')}
                >
                  <GroupPaymentSection payment={payment} disabled={pending} />
                  {earlyDue && (
                    <FormSection title={t('Nhận phòng sớm')}>
                      <Text>
                        {earlyDue.amount === null
                          ? t('Có phụ thu nhận phòng sớm.')
                          : t('Nhận phòng sớm: phụ thu {0}.', formatMoney(earlyDue.amount, intl))}
                      </Text>
                      {earlyDue.scheduledCheckIn && earlyDue.earlyMinutes > 0 && (
                        <Text muted fontSize={12}>
                          {t(
                            'Giờ nhận phòng tiêu chuẩn {0}, khách đến sớm {1}.',
                            zonedTime(earlyDue.scheduledCheckIn, timeZone),
                            message(minutesLabel(earlyDue.earlyMinutes)),
                          )}
                        </Text>
                      )}
                      {canWaiveEarly && (
                        <FieldGroup name="earlySurcharge" label={t('Phụ thu nhận sớm')}>
                          <ChoicePicker
                            label={t('Phụ thu nhận sớm')}
                            value={earlyChoice ?? ''}
                            options={[
                              { value: 'apply', label: t('Tính phụ thu') },
                              { value: 'skip', label: t('Miễn phụ thu') },
                            ]}
                            onValueChange={setEarlyChoice}
                          />
                        </FieldGroup>
                      )}
                      <Text muted fontSize={12}>
                        {t('Phụ thu chưa tính vào các số tiền ở trên.')}
                      </Text>
                    </FormSection>
                  )}
                  {early.isError && (
                    <>
                      <ToastNotice
                        action={{ label: t('Thử lại'), onPress: () => void early.refetch() }}
                        eventKey={early.error}
                      >
                        {message(requestError(early.error))}
                      </ToastNotice>
                      <LoadFailedState
                        message={t('Chưa tải được phụ thu nhận sớm.')}
                        onRetry={() => void early.refetch()}
                      />
                    </>
                  )}
                </CheckInMoneyStep>
                <CheckInRecap items={[recapRoom, recapPeople]} />
              </>
            )}
          </WizardPanel>
          {form.formError && <ToastNotice eventKey={checkIn.error}>{form.formError}</ToastNotice>}
        </>
      )}
    </>,
    <>
      {form.wizard.step === 1 ? (
        <Button intent="outline" disabled={pending} onPress={onClose}>
          {t('Hủy')}
        </Button>
      ) : (
        <Form.Back intent="outline">{t('Quay lại')}</Form.Back>
      )}
      <Form.Submit
        component={Button}
        blocked={!can('booking.stay.check_in') && t('Bạn không có quyền thực hiện thao tác này.')}
        disabled={form.lastStep && early.isLoading}
      >
        {form.lastStep ? t('Giao phòng {0}', roomCode) : t('Tiếp tục')}
      </Form.Submit>
    </>,
  );
}
