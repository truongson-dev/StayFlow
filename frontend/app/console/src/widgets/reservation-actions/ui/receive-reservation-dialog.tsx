import { useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Button,
  FieldGroup,
  Form,
  FormSection,
  LoadFailedState,
  Plus,
  ChoicePicker,
  Text,
  ToastNotice,
  Trash2,
  XStack,
  useForm,
} from '@di/ui';
import { ChoiceField, DesktopOverlay, DesktopOverlayClose } from '@di/ui/desktop.web';
import {
  availabilityQueryOptions,
  earlySurchargeAsked,
  earlySurchargeDecision,
  type EarlySurchargeChoiceValue,
} from '@repo/entities/booking';
import { roomTypeCollectionQueryOptions } from '@repo/entities/property';
import type { ReceivedReservation } from '@repo/entities/reservation';
import {
  checkInSelection,
  manualPeopleFieldErrors,
  manualPersonFields,
  manualPeopleFieldOrder,
  toCheckInPerson,
  useManualEntries,
  type ManualEntryField,
} from '@repo/features/check-in-stay';
import {
  receiveReservationFieldErrors,
  receiveReservationFieldOrder,
  receiveReservationInputSchema,
  receiveReservationMutationOptions,
  receiveReservationTargets,
  type ReceiveReservationField,
} from '@repo/features/receive-reservation';
import { addDays, formatMoney, translateFieldErrors, zonedDate, zonedInstant } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { newIdempotencyKey, requestError } from '@/shared/lib';
import type { ReservationActionDialogProps } from '../model/types';
import { OccupantFields } from '@/shared/ui';
import { ReceptionReceipt } from './reception-receipt';
import { StayTimeFields } from './stay-time-fields';

export function ReceiveReservationDialog(
  props: Omit<ReservationActionDialogProps, 'processSteps'> & { roomId?: string },
) {
  const { deps: d, can, timeZone, onClose, onReceived } = props;
  const { t, message, intl } = useConsoleText();
  const [now] = useState(() => new Date().toISOString());
  const today = zonedDate(now, timeZone);
  const [date, setDate] = useState(addDays(today, 1));
  const [time, setTime] = useState('12:00');
  const [roomId, setRoomId] = useState(props.roomId ?? '');
  const [ratePlan, setRatePlan] = useState<'HOUR' | 'DAY' | 'OVERNIGHT'>('DAY');
  const manual = useManualEntries(today);
  const [receipt, setReceipt] = useState<ReceivedReservation | null>(null);
  const [appliedEarly, setAppliedEarly] = useState<boolean | undefined>(undefined);
  const [earlyChoice, setEarlyChoice] = useState<EarlySurchargeChoiceValue>(null);
  const intent = useRef<{ payload: string; key: string } | null>(null);
  const mutation = useMutation(receiveReservationMutationOptions(d));
  const checkOut = date && time ? zonedInstant(date, time, timeZone) : '';
  const types = useQuery({ ...roomTypeCollectionQueryOptions(d), enabled: can('property.room_type.read') && !receipt });
  const available = useQuery({
    ...availabilityQueryOptions(d.client, d.sessionScope, d.accommodationId, {
      checkIn: now,
      checkOut: checkOut || now,
    }),
    enabled: can('property.room.read') && !!checkOut && Date.parse(checkOut) > Date.parse(now) && !receipt,
  });
  const targets = receiveReservationTargets(available.data ?? []);
  const readableTypes = can('property.room_type.read') ? types.data : undefined;
  const room = targets.find((row) => row.roomId === roomId);
  const selection = checkInSelection(
    manual.occupants,
    readableTypes?.find((type) => type.id === room?.roomTypeId) ?? null,
  );
  const askedEarly = earlySurchargeAsked(mutation.error);
  const decision = earlySurchargeDecision(can('billing.folio.read'), earlyChoice);
  const applyEarly = askedEarly && decision ? decision === 'apply' : appliedEarly;
  const body = {
    roomId,
    checkOut,
    ratePlan,
    people: manual.occupants.map(toCheckInPerson),
    ...(applyEarly !== undefined ? { applyEarlySurcharge: applyEarly } : {}),
  };
  const sameSubmittedIntent = mutation.isError && intent.current?.payload === JSON.stringify(body);
  const pending = mutation.isPending;
  // Every block of occupants is checked on its own fields; the birth date of the primary guest is one of them.
  const peopleErrors = manualPeopleFieldErrors(manual.entries, today);
  const problems = receiveReservationFieldErrors({
    error: receiveReservationInputSchema.safeParse({ ...body, idempotencyKey: 'validate' }).error,
    roomGone: can('property.room.read') && !!roomId && !room && !sameSubmittedIntent,
    checkOutAfterNow: Date.parse(checkOut) > Date.parse(now),
    overCapacity: selection.overCapacity,
    earlyUndecided: !!askedEarly && !decision,
  });
  const form = useForm<ReceiveReservationField | ManualEntryField>({
    errors: translateFieldErrors({ ...peopleErrors, ...problems }, message),
    order: receiveReservationFieldOrder.flatMap((field) =>
      field === 'people' ? [...manualPeopleFieldOrder(manual.entries), field] : [field],
    ),
    busy: pending,
  });
  const blocked = !can('booking.stay.check_in')
    ? t('Bạn không có quyền thực hiện thao tác này.')
    : !can('property.room.read') && !props.roomId
      ? t('Cần quyền đọc danh mục phòng để chọn phòng nhận khách.')
      : null;
  const submit = () => {
    if (blocked) return;
    // Only a changed submitted intent gets a new key. An uncertain network response retries the exact same request.
    setAppliedEarly(body.applyEarlySurcharge);
    const payload = JSON.stringify(body);
    if (intent.current?.payload !== payload) intent.current = { payload, key: newIdempotencyKey() };
    mutation.mutate(
      { ...body, idempotencyKey: intent.current.key },
      {
        onSuccess: (result) => {
          setReceipt(result);
          onReceived?.(result);
        },
      },
    );
  };
  if (receipt) return <ReceptionReceipt receipt={receipt} onClose={onClose} />;
  return (
    <Form form={form} onSubmit={submit}>
      <DesktopOverlay
        showClose
        title={t('Nhận khách trực tiếp')}
        eyebrow={t('Lưu trú')}
        onClose={onClose}
        isDirty={
          manual.started ||
          date !== addDays(today, 1) ||
          time !== '12:00' ||
          roomId !== (props.roomId ?? '') ||
          ratePlan !== 'DAY'
        }
        closeDisabled={pending}
        contentGap={24}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={pending} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            {/* Rooms still loading keep the action locked. */}
            <Form.Submit
              component={Button}
              blocked={blocked}
              disabled={available.isLoading}
              busyLabel={t('Đang nhận khách…')}
            >
              {t('Xác nhận nhận khách')}
            </Form.Submit>
          </>
        }
      >
        <Text muted>{t('Nhận khách không có đặt phòng. Hồ sơ lưu trú và tài khoản phòng được tạo cùng lúc.')}</Text>
        <FormSection
          title={t('Phòng và thời gian ở')}
          description={t('Thời gian theo múi giờ khách sạn: {0}', timeZone)}
        >
          {can('property.room.read') ? (
            <ChoiceField
              label={t('Phòng sẵn sàng')}
              name="roomId"
              required
              value={roomId}
              disabled={pending || available.isPending}
              options={[
                { value: '', label: t(available.isPending ? 'Đang tải phòng…' : 'Chọn phòng sẵn sàng') },
                ...targets.map((row) => ({
                  value: row.roomId,
                  label: `${row.roomCode}${readableTypes?.find((type) => type.id === row.roomTypeId)?.name ? ` · ${readableTypes?.find((type) => type.id === row.roomTypeId)?.name}` : ''}`,
                })),
              ]}
              onValueChange={(value) => {
                setRoomId(value);
                mutation.reset();
                setEarlyChoice(null);
                setAppliedEarly(undefined);
              }}
            />
          ) : (
            <Text muted>
              {t(
                props.roomId
                  ? 'Nhận khách vào phòng đã chọn trên sơ đồ.'
                  : 'Cần quyền đọc danh mục phòng để chọn phòng nhận khách.',
              )}
            </Text>
          )}
          {available.isError && (
            <>
              <ToastNotice eventKey={available.error}>{message(requestError(available.error))}</ToastNotice>
              <LoadFailedState message={t('Chưa tải được phòng sẵn sàng.')} onRetry={() => void available.refetch()} />
            </>
          )}
          {available.isSuccess && targets.length === 0 && (
            <Text muted>{t('Chưa có phòng sẵn sàng trong khoảng thời gian này.')}</Text>
          )}
          <StayTimeFields
            name="checkOut"
            date={date}
            time={time}
            min={today}
            disabled={pending}
            onDate={(value) => {
              setDate(value);
              setEarlyChoice(null);
              setAppliedEarly(undefined);
              mutation.reset();
            }}
            onTime={(value) => {
              setTime(value);
              setEarlyChoice(null);
              setAppliedEarly(undefined);
              mutation.reset();
            }}
          />
          <ChoiceField
            label={t('Gói giá')}
            value={ratePlan}
            disabled={pending}
            options={[
              { value: 'DAY', label: t('Theo ngày') },
              { value: 'HOUR', label: t('Theo giờ') },
              { value: 'OVERNIGHT', label: t('Qua đêm') },
            ]}
            onValueChange={(value) => {
              setRatePlan(value);
              setEarlyChoice(null);
              setAppliedEarly(undefined);
              mutation.reset();
            }}
          />
        </FormSection>
        {manual.entries.map((entry, index) => (
          <OccupantFields
            key={entry.key}
            title={t(index === 0 ? 'Người ở {0} · Khách đại diện' : 'Người ở {0}', index + 1)}
            description={index === 0 ? t('Khai báo mọi người lưu trú, kể cả trẻ em. Địa chỉ từ 5 ký tự.') : undefined}
            action={
              manual.canRemove && (
                <Button
                  intent="link"
                  aria-label={t('Xóa người ở {0}', index + 1)}
                  disabled={pending}
                  onPress={() => manual.remove(entry.key)}
                >
                  <Trash2 size={14} />
                  {t('Xóa')}
                </Button>
              )
            }
            disabled={pending}
            fields={manualPersonFields(entry, today, (person) => manual.change(entry.key, person))}
          />
        ))}
        <FieldGroup name="people" label={t('Người lưu trú')}>
          {manual.canAdd ? (
            <XStack>
              <Button intent="link" disabled={pending} onPress={manual.add}>
                <Plus size={16} />
                {t('Thêm người ở khác')}
              </Button>
            </XStack>
          ) : (
            <Text muted>{t('Mỗi phòng nhận tối đa 20 người ở.')}</Text>
          )}
          {selection.overCapacity && !form.error('people') && (
            <Text color="$actionWarningTextThemed">
              {t('Số người vượt sức chứa của hạng phòng. Vui lòng chọn phòng phù hợp.')}
            </Text>
          )}
        </FieldGroup>
        {askedEarly && (
          <FormSection title={t('Phụ thu nhận sớm')}>
            <Text>
              {can('billing.folio.read') && askedEarly.amount !== null
                ? t('Phụ thu nhận sớm: {0}', formatMoney(askedEarly.amount, intl))
                : t('Khách đến trước giờ nhận phòng tiêu chuẩn. Cần xác nhận phụ thu nhận sớm.')}
            </Text>
            {can('billing.folio.read') ? (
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
            ) : (
              <Text muted>{t('Phụ thu sẽ được tính theo chính sách khách sạn.')}</Text>
            )}
          </FormSection>
        )}
        {mutation.isError && !askedEarly && (
          <ToastNotice eventKey={mutation.error}>{message(requestError(mutation.error))}</ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
