import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Button,
  Field,
  Form,
  FormSection,
  Input,
  LoadFailedState,
  ChoicePicker,
  Text,
  ToastNotice,
  useForm,
} from '@di/ui';
import { ChoiceField, DesktopOverlay, DesktopOverlayClose } from '@di/ui/desktop.web';
import { availabilityQueryOptions } from '@repo/entities/booking';
import { roomTypeCollectionQueryOptions } from '@repo/entities/property';
import type { ManagedReservation } from '@repo/entities/reservation';
import {
  extendReservationFieldErrors,
  extendReservationFieldOrder,
  extendReservationMutationOptions,
} from '@repo/features/extend-reservation';
import {
  canRerateReservationMove,
  moveReservationFieldErrors,
  moveReservationFieldOrder,
  moveReservationMutationOptions,
} from '@repo/features/move-reservation';
import { moveTargets } from '@repo/features/move-room';
import { translateFieldErrors, zonedDate, zonedTime, zonedInstant, type FieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, requestError } from '@/shared/lib';
import type { ReservationActionDialogProps } from '../model/types';
import { StayTimeFields } from './stay-time-fields';

export function ChangeReservationDialog(
  props: Omit<ReservationActionDialogProps, 'processSteps'> & { kind: 'extend' | 'move'; stay: ManagedReservation },
) {
  const { kind, stay, deps: d, timeZone, can, onClose, onChanged } = props;
  const { t, message, intl } = useConsoleText();
  const [now] = useState(() => new Date().toISOString());
  const [date, setDate] = useState(zonedDate(stay.checkOut, timeZone));
  const [time, setTime] = useState(zonedTime(stay.checkOut, timeZone));
  const [roomId, setRoomId] = useState('');
  const [reason, setReason] = useState('');
  const [rerate, setRerate] = useState(false);
  const saved = () => {
    onChanged?.(stay.id);
    onClose();
  };
  const extend = useMutation({
    ...extendReservationMutationOptions(d),
    // Close before onSettled refreshes the stay: its new check-out now equals the submitted draft.
    onSuccess: saved,
  });
  const move = useMutation(moveReservationMutationOptions(d));
  const pending = extend.isPending || move.isPending;
  const types = useQuery({
    ...roomTypeCollectionQueryOptions(d),
    enabled: kind === 'move' && can('property.room_type.read'),
  });
  const available = useQuery({
    ...availabilityQueryOptions(d.client, d.sessionScope, d.accommodationId, { checkIn: now, checkOut: stay.checkOut }),
    enabled: kind === 'move' && can('property.room.read') && Date.parse(stay.checkOut) > Date.parse(now),
  });
  const groups = moveTargets(available.data ?? [], stay, types.data ?? []);
  const target = groups.flatMap((group) => group.rooms).find((room) => room.roomId === roomId);
  const rerateApplies = canRerateReservationMove(target, stay);
  const checkOut = date && time ? zonedInstant(date, time, timeZone) : '';
  const problems: FieldErrors<'checkOut' | 'roomId' | 'reason'> =
    kind === 'extend'
      ? extendReservationFieldErrors({ reservationId: stay.id, checkOut, currentCheckOut: stay.checkOut, now })
      : moveReservationFieldErrors({ roomId, targetAvailable: !!target, reason });
  const form = useForm<'checkOut' | 'roomId' | 'reason'>({
    errors: translateFieldErrors(problems, message),
    order: kind === 'extend' ? extendReservationFieldOrder : moveReservationFieldOrder,
    busy: pending,
  });
  const blocked =
    !can('reservation.reservation.update') || (kind === 'move' && !can('booking.stay.check_in'))
      ? t('Bạn không có quyền thực hiện thao tác này.')
      : kind === 'move' && !can('property.room.read')
        ? t('Cần quyền đọc danh mục phòng để đổi phòng.')
        : stay.status !== 'IN_HOUSE'
          ? t('Lượt lưu trú không còn đang ở. Vui lòng làm mới.')
          : null;
  const error = kind === 'extend' ? extend.error : move.error;
  const save = () => {
    if (blocked) return;
    if (kind === 'extend') extend.mutate({ reservationId: stay.id, checkOut });
    else
      move.mutate(
        { reservationId: stay.id, roomId, reason: reason.trim(), ...(rerateApplies ? { rerate } : {}) },
        { onSuccess: saved },
      );
  };
  return (
    <Form form={form} onSubmit={save}>
      <DesktopOverlay
        showClose
        title={t(kind === 'extend' ? 'Gia hạn lưu trú' : 'Đổi phòng')}
        eyebrow={t('Phòng {0} · {1}', stay.roomCode, stay.code)}
        isDirty={kind === 'extend' ? Date.parse(checkOut) !== Date.parse(stay.checkOut) : !!roomId || !!reason}
        closeDisabled={pending}
        onClose={onClose}
        contentGap={24}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={pending} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} blocked={blocked} busyLabel={t('Đang lưu…')}>
              {t(kind === 'extend' ? 'Xác nhận gia hạn' : 'Xác nhận đổi phòng')}
            </Form.Submit>
          </>
        }
      >
        <FormSection title={t('Lưu trú hiện tại')}>
          <Text fontWeight="600">
            {stay.roomCode} · {stay.roomTypeName}
          </Text>
          <Text muted>{t('Trả phòng dự kiến: {0}', formatDateTime(stay.checkOut, intl, timeZone))}</Text>
        </FormSection>
        {kind === 'extend' ? (
          <FormSection
            title={t('Thời gian trả phòng mới')}
            description={t('Thời gian theo múi giờ khách sạn: {0}', timeZone)}
          >
            <StayTimeFields
              name="checkOut"
              date={date}
              time={time}
              min={zonedDate(stay.checkOut, timeZone)}
              disabled={pending}
              onDate={setDate}
              onTime={setTime}
            />
            <Text muted>
              {t('Giá và tình trạng phòng được kiểm tra lại khi xác nhận. Các đêm đã ở được giữ nguyên.')}
            </Text>
          </FormSection>
        ) : (
          <FormSection title={t('Phòng chuyển đến')}>
            {!can('property.room.read') ? (
              <Text muted>{t('Cần quyền đọc danh mục phòng để đổi phòng.')}</Text>
            ) : (
              <ChoiceField
                label={t('Phòng sẵn sàng')}
                name="roomId"
                required
                value={roomId}
                disabled={pending || available.isPending}
                options={[
                  { value: '', label: t('Chọn phòng chuyển đến') },
                  ...groups.flatMap((group) =>
                    group.rooms.map((room) => ({
                      value: room.roomId,
                      label: room.roomCode,
                      group: types.data?.find((type) => type.id === group.roomTypeId)?.name ?? '',
                    })),
                  ),
                ]}
                onValueChange={(value) => {
                  setRoomId(value);
                  setRerate(false);
                }}
              />
            )}
            {available.isError && (
              <>
                <ToastNotice eventKey={available.error}>{message(requestError(available.error))}</ToastNotice>
                <LoadFailedState
                  message={t('Chưa tải được phòng sẵn sàng.')}
                  onRetry={() => void available.refetch()}
                />
              </>
            )}
            {available.isSuccess && groups.length === 0 && (
              <Text muted>{t('Chưa có phòng phù hợp để chuyển trong thời gian ở còn lại.')}</Text>
            )}
            {stay.overdue && (
              <Text color="$actionWarningTextThemed">{t('Lưu trú đã quá hạn. Hãy gia hạn trước khi đổi phòng.')}</Text>
            )}
            <Field label={t('Lý do đổi phòng')} name="reason" required>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  value={reason}
                  maxLength={500}
                  disabled={pending}
                  onChangeText={setReason}
                />
              )}
            </Field>
            {rerateApplies && (
              <>
                <ChoicePicker
                  label={t('Giá sau khi đổi phòng')}
                  value={rerate ? 'rerate' : 'keep'}
                  disabled={pending}
                  options={[
                    { value: 'keep', label: t('Giữ giá hiện tại') },
                    { value: 'rerate', label: t('Tính theo phòng mới') },
                  ]}
                  onValueChange={(value) => setRerate(value === 'rerate')}
                />
                <Text muted>
                  {t('Chỉ khoảng ở còn lại được tính lại khi chọn giá phòng mới. Các đêm đã ở được giữ nguyên.')}
                </Text>
              </>
            )}
          </FormSection>
        )}
        {error && <ToastNotice eventKey={error}>{message(requestError(error))}</ToastNotice>}
      </DesktopOverlay>
    </Form>
  );
}
