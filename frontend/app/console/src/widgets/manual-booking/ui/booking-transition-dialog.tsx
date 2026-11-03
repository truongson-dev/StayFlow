import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  DescriptionGrid,
  Field,
  Form,
  Input,
  LoadFailedState,
  Text,
  ToastNotice,
  YStack,
  useForm,
} from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import {
  bookingQueryOptions,
  bookingStatusLabels,
  bookingTransitionAction,
  type BookingStatus,
} from '@repo/entities/booking';
import { confirmBookingMutationOptions } from '@repo/features/confirm-booking';
import {
  cancelBookingFieldErrors,
  cancelBookingFieldOrder,
  cancelBookingMutationOptions,
} from '@repo/features/cancel-booking';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney, translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';

/** Reread the selected booking before presenting an explicit confirmation; dropping never writes. */
export function BookingTransitionDialog({
  client,
  sessionScope,
  accommodationId,
  bookingId,
  target,
  can,
  onClose,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  bookingId: string;
  target: BookingStatus;
  can: (permission: string) => boolean;
  onClose: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const d = { client, sessionScope, accommodationId, queryClient: useQueryClient() };
  const booking = useQuery({
    ...bookingQueryOptions(client, sessionScope, accommodationId, bookingId),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const confirm = useMutation(confirmBookingMutationOptions(d));
  const cancel = useMutation(cancelBookingMutationOptions(d));
  const [reason, setReason] = useState('');
  const lock = useRef(false);
  const cancelling = target === 'CANCELLED';
  const busy = confirm.isPending || cancel.isPending;
  const allowed =
    booking.data &&
    bookingTransitionAction(booking.data, target) === (cancelling ? 'cancel' : 'confirm') &&
    can(cancelling ? 'booking.booking.cancel' : 'booking.booking.update');
  const form = useForm({
    errors: cancelling ? translateFieldErrors(cancelBookingFieldErrors({ bookingId, reason }), message) : {},
    order: cancelBookingFieldOrder,
    busy,
  });
  const submit = () => {
    if (lock.current || !allowed || booking.isFetching) return;
    lock.current = true;
    const after = {
      onSuccess: onClose,
      onSettled: () => {
        lock.current = false;
      },
    };
    if (cancelling) cancel.mutate({ bookingId, reason: reason.trim() }, after);
    else confirm.mutate(bookingId, after);
  };
  return (
    <Form form={form} onSubmit={submit}>
      <DesktopOverlay
        mode="dialog"
        title={t(cancelling ? 'Hủy đặt phòng' : 'Xác nhận đặt phòng')}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <Button intent="outline" disabled={busy} onPress={onClose}>
              {t('Quay lại')}
            </Button>
            {/* A changed booking or a missing permission is explained in the body above. */}
            <Form.Submit
              component={Button}
              intent={cancelling ? 'danger' : 'primary'}
              disabled={!allowed || booking.isFetching}
            >
              {t(cancelling ? 'Xác nhận hủy' : 'Xác nhận đặt phòng')}
            </Form.Submit>
          </>
        }
      >
        {booking.isError ? (
          <LoadFailedState message={t('Chưa tải được thông tin đặt phòng.')} onRetry={() => void booking.refetch()} />
        ) : booking.data ? (
          <YStack gap={16}>
            <DescriptionGrid
              items={[
                [t('Mã'), booking.data.code],
                [t('Khách đặt'), booking.data.booker.fullName ?? '—'],
                [t('Trạng thái'), message(bookingStatusLabels[booking.data.status])],
              ]}
            />
            {!allowed && <Text>{t('Đặt phòng đã thay đổi hoặc bạn không có quyền thực hiện thao tác này.')}</Text>}
            {cancelling && (
              <>
                <Field label={t('Lý do hủy')} name="reason" required>
                  {({ id, describedBy, invalid }) => (
                    <Input
                      id={id}
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      value={reason}
                      onChangeText={setReason}
                      maxLength={500}
                      disabled={busy}
                    />
                  )}
                </Field>
                <Text muted>{t('Tiền khách đã trả được giữ lại, không thu thêm.')}</Text>
                {!!booking.data.folio?.paid && (
                  <Text>{t('Khách đã trả {0}.', formatMoney(booking.data.folio.paid, intl))}</Text>
                )}
              </>
            )}
          </YStack>
        ) : (
          <Text muted>{t('Đang tải đặt phòng…')}</Text>
        )}
        {(confirm.error || cancel.error || booking.error) && (
          <ToastNotice eventKey={confirm.error ?? cancel.error ?? booking.error}>
            {message(requestError(confirm.error ?? cancel.error ?? booking.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
