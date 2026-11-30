import { useQuery } from '@tanstack/react-query';
import { Button, LoadFailedState, Text, ToastNotice } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { managedReservationQueryOptions, type ManagedReservation } from '@repo/entities/reservation';
import { checkoutQueryOptions } from '@repo/entities/booking';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import type { ReservationActionDialogProps } from '../model/types';
import { ReceiveReservationDialog } from './receive-reservation-dialog';
import { ChangeReservationDialog } from './change-reservation-dialog';
import { CheckoutReservationDialog } from './checkout-reservation-dialog';
import { BookingCheckoutDialog } from './booking-checkout-dialog';

/** Session/hotel/action identity owns every draft, response and private reception receipt. */
export function ReservationActionDialog(props: ReservationActionDialogProps) {
  const { action, deps } = props;
  const identity = action.kind === 'receive' ? (action.roomId ?? '') : action.reservationId;
  return <Action key={`${deps.sessionScope}:${deps.accommodationId}:${action.kind}:${identity}`} {...props} />;
}

function Action(props: ReservationActionDialogProps) {
  return props.action.kind === 'receive' ? (
    <ReceiveReservationDialog {...props} roomId={props.action.roomId} />
  ) : (
    <ExistingStayAction {...props} reservationId={props.action.reservationId} />
  );
}

function ExistingStayAction(props: ReservationActionDialogProps & { reservationId: string }) {
  const { deps: d, reservationId, can, action, onClose } = props;
  const { t, message } = useConsoleText();
  const allowed = can('reservation.reservation.read');
  const stay = useQuery({
    ...managedReservationQueryOptions(d.client, d.sessionScope, d.accommodationId, reservationId),
    enabled: allowed,
  });
  if (!allowed || stay.isError || !stay.data)
    return (
      <DesktopOverlay showClose title={t('Lưu trú')} onClose={onClose}>
        {!allowed ? (
          <Text muted>{t('Bạn không có quyền xem lưu trú này.')}</Text>
        ) : stay.isPending ? (
          <Text muted>{t('Đang tải lưu trú…')}</Text>
        ) : (
          <>
            <ToastNotice eventKey={stay.error}>{message(requestError(stay.error))}</ToastNotice>
            <LoadFailedState message={t('Chưa tải được lưu trú.')} onRetry={() => void stay.refetch()} />
          </>
        )}
      </DesktopOverlay>
    );
  if (stay.data.nativePms === false)
    return (
      <DesktopOverlay showClose title={t('Lưu trú')} onClose={onClose}>
        <Text muted>{t('Khách sạn đang dùng PMS bên ngoài nên không thể ghi dữ liệu này.')}</Text>
      </DesktopOverlay>
    );
  if (action.kind === 'checkout')
    return <StayCheckout {...props} timeZone={stay.data.timeZone ?? props.timeZone} stay={stay.data} />;
  if (stay.data.status === 'CHECKED_OUT')
    return (
      <DesktopOverlay
        showClose
        title={t('Đã trả phòng')}
        onClose={onClose}
        footer={<Button onPress={onClose}>{t('Đóng')}</Button>}
      >
        <Text muted>
          {t('Lưu trú đã kết thúc. Quyền truy cập của khách đã được đóng và phòng được chuyển sang chờ dọn.')}
        </Text>
      </DesktopOverlay>
    );
  if (action.kind === 'extend' || action.kind === 'move')
    return (
      <ChangeReservationDialog
        {...props}
        timeZone={stay.data.timeZone ?? props.timeZone}
        kind={action.kind}
        stay={stay.data}
      />
    );
  return null;
}

/** Resume the authoritative booking workflow before mounting the per-room mutation UI. */
function StayCheckout(props: ReservationActionDialogProps & { stay: ManagedReservation }) {
  const { deps: d, stay, can, timeZone, onClose, renderSettlement, checkoutStaffId, processSteps } = props;
  const { t } = useConsoleText();
  const booking = useQuery({
    ...checkoutQueryOptions(d.client, d.sessionScope, d.accommodationId, stay.bookingId ?? ''),
    enabled: !!stay.bookingId && can('booking.stay.check_out'),
    refetchInterval: 5000,
  });
  if (stay.bookingId && can('booking.stay.check_out') && !booking.isSuccess)
    return (
      <DesktopOverlay showClose title={t('Trả phòng')} onClose={onClose}>
        {booking.isPending ? (
          <Text muted>{t('Đang tải…')}</Text>
        ) : (
          <LoadFailedState message={t('Chưa tải được thông tin trả phòng.')} onRetry={() => void booking.refetch()} />
        )}
      </DesktopOverlay>
    );
  if (stay.bookingId && booking.data?.checkout && !booking.data.checkout.finalizedAt)
    return (
      <BookingCheckoutDialog
        checkoutStaffId={checkoutStaffId}
        processSteps={processSteps}
        {...d}
        bookingId={stay.bookingId}
        timeZone={timeZone}
        can={can}
        onClose={onClose}
        renderSettlement={renderSettlement}
        onOpenServices={props.onOpenServices}
      />
    );
  return <CheckoutReservationDialog {...props} />;
}
