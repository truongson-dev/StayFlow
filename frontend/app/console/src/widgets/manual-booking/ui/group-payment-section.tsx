import { LoadFailedState, YStack } from '@di/ui';
import { GroupPaymentSelect } from '@di/ui/group-payment-select.web';
import { groupPaymentModeOptions } from '@repo/entities/checkin-group';
import type { GroupPaymentState } from '@repo/features/check-in-stay';
import { useConsoleText } from '@/shared/i18n';

/** How a group pays, chosen at its first room check-in; renders nothing where the booking pays as one. */
export function GroupPaymentSection({ payment, disabled }: { payment: GroupPaymentState; disabled: boolean }) {
  const { t, message } = useConsoleText();
  if (!payment.shown) return null;
  return (
    <YStack gap="$sm">
      <GroupPaymentSelect
        name="paymentMode"
        label={t('Cách thanh toán của đoàn')}
        placeholder={t('Chọn cách thanh toán')}
        options={groupPaymentModeOptions(message)}
        value={payment.value}
        disabled={disabled}
        lockedHint={
          payment.locked
            ? t('Muốn đổi: hủy nhận phòng đó khi chưa có phòng khác đang ở, rồi tạo mã QR mới.')
            : undefined
        }
        onValueChange={payment.choose}
      />
      {!!payment.loadError && (
        <LoadFailedState message={t('Chưa tải được cách thanh toán của đoàn.')} onRetry={payment.retry} />
      )}
    </YStack>
  );
}
