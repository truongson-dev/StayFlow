import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import { ConfirmationDialog } from '@/shared/ui';
import type { BookingDepositDraft } from '../model/use-booking-deposit';

/**
 * The booking exists but its deposit was not taken. The booking stays; the desk retries the same payment, which the
 * backend answers once however often it arrives, or leaves it for check-in.
 */
export function DepositFailedDialog({
  deposit,
  failure,
}: {
  deposit: BookingDepositDraft;
  failure: NonNullable<BookingDepositDraft['failure']>;
}) {
  const { t, message, intl } = useConsoleText();
  return (
    <ConfirmationDialog
      title={t('Đã tạo đặt phòng, chưa thu được cọc')}
      description={t(
        'Đặt phòng {0} đã tạo và được giữ nguyên. Khoản cọc {1} chưa ghi nhận được. Bấm Thử lại, khoản này không bị thu trùng. Nếu để sau, thu ở phần Thanh toán khi nhận phòng.',
        failure.code,
        formatMoney(failure.amount, intl),
      )}
      busy={deposit.retrying}
      error={deposit.error ? message(requestError(deposit.error)) : undefined}
      confirmLabel={t('Thử lại')}
      cancelLabel={t('Để sau')}
      onConfirm={deposit.retry}
      onClose={deposit.later}
    />
  );
}
