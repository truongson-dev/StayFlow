import { useQuery } from '@tanstack/react-query';
import { Button, Text, YStack, XStack } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import {
  orderStockAdjustmentsQueryOptions,
  type ServiceOrderDependencies,
  type ServiceOrder,
} from '@repo/entities/service-order';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';

export function OrderStockHistory({
  deps,
  order,
  onClose,
}: {
  deps: ServiceOrderDependencies;
  order: ServiceOrder;
  onClose: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const query = useQuery(orderStockAdjustmentsQueryOptions(deps, order.id));
  return (
    <DesktopOverlay showClose title={t('Lịch sử xử lý hàng · {0}', order.code)} onClose={onClose}>
      <Text muted>{t('Lịch sử này ghi hàng thực trả, đã dùng và hao hụt; không thay thế lịch sử thanh toán.')}</Text>
      {query.isPending ? (
        <Text>{t('Đang tải…')}</Text>
      ) : query.isError ? (
        <YStack gap={12}>
          <Text>{message(requestError(query.error))}</Text>
          <Button onPress={() => void query.refetch()}>{t('Thử lại')}</Button>
        </YStack>
      ) : !query.data.length ? (
        <Text>{t('Chưa có lần xử lý hàng nào được ghi nhận.')}</Text>
      ) : (
        query.data.map((row) => (
          <YStack
            key={`${row.version}:${row.itemId}`}
            gap={8}
            padding={16}
            borderWidth={1}
            borderColor="$borderColor"
            borderRadius={12}
          >
            <Text fontWeight="600">{row.itemName}</Text>
            <Text muted>
              {new Intl.DateTimeFormat(intl, { dateStyle: 'medium', timeStyle: 'short' }).format(
                new Date(row.occurredAt),
              )}
            </Text>
            <XStack gap={16} flexWrap="wrap">
              <Text>
                {t('Thực trả kho')}: {row.returnedQty}
              </Text>
              <Text>
                {t('Đã dùng / không thu hồi')}: {row.consumedQty}
              </Text>
              <Text>
                {t('Hao hụt / hỏng')}: {row.wastedQty}
              </Text>
            </XStack>
            <Text>{row.reason}</Text>
          </YStack>
        ))
      )}
    </DesktopOverlay>
  );
}
