import { GroupPaymentSelect } from '@di/ui/group-payment-select.web';
import { groupPaymentModeOptions } from '@repo/entities/checkin-group';
import type { GroupPaymentState } from '@repo/features/check-in-stay';
import { translateMessage, translateUi } from '@/shared/lib';

/** How a group pays, chosen at its first room check-in; renders nothing where the booking pays as one. */
export function GroupPaymentField({ payment, disabled }: { payment: GroupPaymentState; disabled: boolean }) {
  if (!payment.shown) return null;
  return (
    <GroupPaymentSelect
      name="paymentMode"
      label={translateUi('Cách thanh toán của đoàn')}
      placeholder={translateUi('Chọn cách thanh toán')}
      options={groupPaymentModeOptions(translateMessage)}
      value={payment.value}
      disabled={disabled}
      lockedHint={
        payment.locked
          ? translateUi('Muốn đổi: hủy nhận phòng đó khi chưa có phòng khác đang ở, rồi tạo mã QR mới.')
          : undefined
      }
      onValueChange={payment.choose}
    />
  );
}
