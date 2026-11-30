import { useState } from 'react';
import { Button, Check, QrImage, Text, YStack } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import type { ReceivedReservation } from '@repo/entities/reservation';
import { useConsoleText } from '@/shared/i18n';

/** Deliberate reveal: the guest link is never a route, query cache value or default visible content. */
export function ReceptionReceipt({ receipt, onClose }: { receipt: ReceivedReservation; onClose: () => void }) {
  const { t } = useConsoleText();
  const [showQr, setShowQr] = useState(false);
  return (
    <DesktopOverlay
      showClose
      title={t('Đã nhận khách')}
      eyebrow={t('Lưu trú')}
      onClose={onClose}
      footer={<Button onPress={onClose}>{t('Hoàn tất')}</Button>}
    >
      <YStack gap={14} alignItems="center" paddingVertical={20}>
        <Check size={28} color="$operationsSuccessTextThemed" />
        <Text fontSize={20} fontWeight="700">
          {receipt.reservation.code}
        </Text>
        <Text muted textAlign="center">
          {t('Khách đã nhận phòng. Quản lý thời gian ở, dịch vụ và thanh toán trong Lưu trú.')}
        </Text>
        {receipt.guestCredential && (
          <>
            <Button intent="outline" onPress={() => setShowQr((value) => !value)}>
              {t(showQr ? 'Ẩn mã QR của khách' : 'Hiện mã QR của khách')}
            </Button>
            {showQr && (
              <QrImage
                value={receipt.guestCredential.guestUrl}
                size={220}
                label={t('Mã QR truy cập dịch vụ lưu trú')}
              />
            )}
          </>
        )}
        {!receipt.guestCredential && (
          <Text muted>{t('Lưu trú này đã kết thúc. Không cấp lại mã truy cập của khách.')}</Text>
        )}
      </YStack>
    </DesktopOverlay>
  );
}
