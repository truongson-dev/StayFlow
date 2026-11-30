import { useCallback, useEffect, useState } from 'react';
import { ContentDialogActions } from '@di/ui/option-dialog.web';
import { Button, ChevronRight, FieldGroup, Form, Text, YStack, useForm } from '@di/ui';
import type { ReceivedReservation } from '@repo/entities/reservation';
import {
  checkInSelection,
  declaredStayFieldErrors,
  declaredStayFieldOrder,
  manualPeopleFieldErrors,
  manualPeopleFieldOrder,
  toCheckInPerson,
  useManualEntries,
  type DeclaredStayField,
  type ManualEntryField,
} from '@repo/features/check-in-stay';
import type { RegisterReservationDependencies } from '@repo/features/register-reservation';
import { translateFieldErrors, zonedTime } from '@repo/shared/lib';
import {
  translateMessage,
  translateUi,
  useNavigationState,
  useUiLanguage,
  type NavigationReporter,
} from '@/shared/lib';
import { ArrivalStayFields, useArrivalStay, useWalkInAdmission, type ArrivalFeedback } from '@/widgets/arrival-stay';
import { ArrivalSuccess } from '@/widgets/arrival-success';
import { EarlySurchargeChoice } from '@/widgets/early-surcharge';
import { ManualPeopleForm } from '@/widgets/manual-people';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';
import { RoomPicker } from '@/widgets/room-picker';

const renderFeedback = (state: ArrivalFeedback) => <QueryFeedback {...state} />;

interface Props {
  dependencies: RegisterReservationDependencies;
  timeZone: string;
  initialRoomId?: string;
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
  /** The screen's title and back go to the shell's one heading row, as on every other desk screen. */
  onTitleChange?: (title: string | null) => void;
  onBackChange?: (handler: (() => void) | null) => void;
  successHeadingInShell?: boolean;
}

/**
 * A guest without a declaration code: reception types the guests from their documents, picks a ready room and admits
 * them in one request. The terms (rate plan, departure) and the money rules are the declared walk-in's: no price
 * where an external PMS keeps the money (T11).
 */
export function ManualWalkInPage({
  dependencies: d,
  timeZone,
  initialRoomId,
  canReadRoomTypes,
  canReadFloors = false,
  canReadStatuses = false,
  canWaiveEarlySurcharge,
  canReadRooms = true,
  canReadPolicies,
  onCreated,
  onNavigationState,
  onTitleChange,
  onBackChange,
  successHeadingInShell = false,
}: Props) {
  useUiLanguage();
  const [now] = useState(() => new Date().toISOString());
  const [step, setStep] = useState<'people' | 'rooms'>('people');
  const [roomId, setRoomId] = useState(initialRoomId ?? '');
  const stay = useArrivalStay({ dependencies: d, timeZone, now, canReadPolicies, canReadRoomTypes, canReadRooms });
  const manual = useManualEntries(stay.today);
  const admission = useWalkInAdmission({ dependencies: d, stay, canWaiveEarlySurcharge });
  const { create, result, sent, askedEarly, earlyChoice, setEarlyChoice, earlyDecision, unknownOutcome } = admission;
  const room = stay.ready.find((item) => item.roomId === roomId);
  const type = stay.types.data?.find((item) => item.id === room?.roomTypeId) ?? null;
  const selection = checkInSelection(manual.occupants, type);
  useNavigationState(
    !result && (manual.started || stay.changed || roomId !== ''),
    create.isPending,
    onNavigationState,
    !!result,
  );
  const { forget } = admission;
  const locked = create.isPending || unknownOutcome;
  const switchStep = useCallback(
    (value: 'people' | 'rooms') => {
      if (locked) return;
      // A surcharge question belongs to the room and guests it was asked for.
      forget();
      setStep(value);
    },
    [locked, forget],
  );
  const form = useForm<DeclaredStayField | ManualEntryField, 'people' | 'rooms'>({
    errors: translateFieldErrors(
      {
        ...manualPeopleFieldErrors(manual.entries, stay.today),
        ...declaredStayFieldErrors({
          departure: stay.problem,
          roomChosen: !!room,
          // The birth date of the representative is already worded on its own field.
          guests: selection.overCapacity ? 'incomplete' : null,
          selection: { overCapacity: selection.overCapacity, representativeProblem: false },
          mismatchAcknowledged: true,
          earlyDecisionMissing: askedEarly !== null && earlyDecision === null,
        }),
      },
      translateMessage,
    ),
    order: [...manualPeopleFieldOrder(manual.entries), ...declaredStayFieldOrder],
    // An admission of unknown outcome is retried as sent, never edited or sent again.
    busy: locked,
    steps: {
      order: ['people', 'rooms'] as const,
      current: step,
      onStep: switchStep,
      fields: { people: manualPeopleFieldOrder(manual.entries), rooms: declaredStayFieldOrder },
    },
  });
  const heading = result ? null : translateUi(step === 'people' ? 'Nhập tay' : 'Chọn phòng');
  useEffect(() => {
    onTitleChange?.(heading);
  }, [heading, onTitleChange]);
  useEffect(() => () => onTitleChange?.(null), [onTitleChange]);
  // From the rooms back to the guests; from the guests the screen stack's own back returns to the choice.
  useEffect(() => {
    onBackChange?.(step === 'rooms' && !result ? () => switchStep('people') : null);
    return () => onBackChange?.(null);
  }, [step, result, switchStep, onBackChange]);
  const confirm = () => {
    if (!room) return;
    admission.admit(
      {
        roomId: room.roomId,
        people: manual.occupants.map(toCheckInPerson),
        checkOut: stay.checkOut,
        ...stay.ratePlanRequest,
      },
      manual.entries.map(({ key, person }) => ({ id: key, fullName: person.fullName.trim() })),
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
        onDone={() => onCreated(result)}
      />
    );
  return (
    <Form form={form} onSubmit={confirm}>
      <YStack gap="$md" className="arrival-flow" flexShrink={0}>
        {step === 'people' && (
          <>
            <ManualPeopleForm
              entries={manual.entries}
              today={stay.today}
              disabled={create.isPending}
              canAdd={manual.canAdd}
              canRemove={manual.canRemove}
              onChange={manual.change}
              onAdd={manual.add}
              onRemove={manual.remove}
            />
            <ContentDialogActions>
              <Form.Submit iconAfter={ChevronRight}>{translateUi('Tiếp tục: chọn phòng')}</Form.Submit>
            </ContentDialogActions>
          </>
        )}
        {step === 'rooms' && (
          <YStack gap="$sm" className="arrival-stage" flexShrink={0}>
            <Text muted>
              {translateUi(
                'Người đại diện: {0} · {1} khách',
                manual.entries[0]!.person.fullName.trim(),
                manual.entries.length,
              )}
            </Text>
            <ArrivalStayFields
              stay={stay}
              renderFeedback={renderFeedback}
              renderRoomPicker={(picker) => <RoomPicker dependencies={d} renderFeedback={renderFeedback} {...picker} />}
              rooms={stay.ready}
              roomId={roomId}
              disabled={locked}
              canReadRooms={canReadRooms}
              canReadFloors={canReadFloors}
              canReadStatuses={canReadStatuses}
              canReadRoomTypes={canReadRoomTypes}
              onPlan={(value) => {
                // A surcharge question belonged to the old plan.
                stay.choosePlan(value);
                forget();
              }}
              onRoom={setRoomId}
            />
            <FieldGroup name="people" label={translateUi('Người ở ({0})', manual.entries.length)}>
              {type ? (
                <Text muted fontSize={12}>
                  {translateUi('Sức chứa tối đa: {0} người lớn · {1} trẻ em', type.maxAdult, type.maxChildren)}
                </Text>
              ) : (
                <Text muted fontSize={12}>
                  {translateUi('Chọn phòng để kiểm tra sức chứa.')}
                </Text>
              )}
            </FieldGroup>
            {stay.validRange && !stay.ready.length && !stay.availability.isPending && (
              <Text muted>{translateUi('Không có phòng sẵn sàng đến giờ trả phòng này.')}</Text>
            )}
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
              <Form.Submit disabled={!stay.context.data || unknownOutcome}>
                {translateUi(create.isPending ? 'Đang nhận phòng…' : 'Xác nhận nhận phòng')}
              </Form.Submit>
            </ContentDialogActions>
          </YStack>
        )}
      </YStack>
    </Form>
  );
}
