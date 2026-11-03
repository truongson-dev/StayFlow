import { Text, YStack } from '@di/ui';
import { hasPendingCash, type ServiceOrder } from '@repo/entities/service-order';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import { formatMoney } from '@repo/shared/lib';

export function ReservationServiceCash({
  order,
  collectorName,
  timeZone,
}: {
  order: ServiceOrder;
  collectorName?: string | null;
  timeZone: string;
}) {
  const { t, intl } = useConsoleText();
  if (!order.cash) return null;
  return (
    <YStack gap={4}>
      <Text fontSize={13} fontWeight="600">
        {t('Khách đã trả {0} tiền mặt', formatMoney(order.cash.amount, intl))}
      </Text>
      <Text fontSize={13}>{t('Người thu: {0}', collectorName ?? t('Nhân viên {0}', order.cash.collectedBy))}</Text>
      <Text fontSize={12} muted>
        {t('Thu lúc {0}', formatDateTime(order.cash.collectedAt, intl, timeZone))}
      </Text>
      <Text fontSize={13}>
        {hasPendingCash(order)
          ? t('Lễ tân chưa xác nhận nhận tiền')
          : t('Lễ tân đã xác nhận nhận tiền lúc {0}', formatDateTime(order.cash.receivedAt, intl, timeZone))}
      </Text>
    </YStack>
  );
}
