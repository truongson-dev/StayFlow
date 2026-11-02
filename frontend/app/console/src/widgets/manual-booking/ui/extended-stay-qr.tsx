import { useMutation } from '@tanstack/react-query';
import { Button, QrImage, Text, ToastNotice, YStack } from '@di/ui';
import {
  generateReservationQrMutationOptions,
  type GenerateReservationQrDependencies,
} from '@repo/features/generate-reservation-qr';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, requestError } from '@/shared/lib';

/** Use the existing credential feature; QR values remain only in its short-lived mutation observer. */
export function ExtendedStayQr({
  dependencies,
  roomCode,
  timeZone,
}: {
  dependencies: GenerateReservationQrDependencies;
  roomCode: string;
  timeZone: string;
}) {
  const { t, message, intl } = useConsoleText();
  const qr = useMutation(generateReservationQrMutationOptions(dependencies));
  return (
    <YStack gap={12} alignItems="center">
      <Text fontWeight="700">{t('Phòng {0}', roomCode)}</Text>
      {qr.data ? (
        <>
          <QrImage value={qr.data.guestUrl} size={220} label={t('Mã QR truy cập dịch vụ lưu trú')} />
          <Text muted>{t('QR dùng được đến {0}.', formatDateTime(qr.data.expiresAt, intl, timeZone))}</Text>
        </>
      ) : (
        <Button disabled={qr.isPending} onPress={() => qr.mutate()}>
          {t(qr.isPending ? 'Đang tạo…' : 'Tạo QR mới')}
        </Button>
      )}
      {qr.isError && <ToastNotice eventKey={qr.error}>{message(requestError(qr.error))}</ToastNotice>}
    </YStack>
  );
}
