import { Text, XStack, YStack } from '@di/ui';
import { guestOrderSettlementLabels, type GuestOrder } from '@repo/entities/guest-minimart';
import { formatPrice, useGuestText } from '@/shared/lib';

/** Server order snapshots retain the quantities and prices agreed at checkout. */
export function RequestOrderSummary({ order }: { order: GuestOrder }) {
  const { t, message, locale } = useGuestText();
  return (
    <YStack gap={12}>
      {order.items.map((item) => (
        <YStack key={item.itemId} gap={3}>
          <Text fontSize={15} lineHeight={20} fontWeight="600" style={{ overflowWrap: 'anywhere' }}>
            {item.itemName}
          </Text>
          <XStack alignItems="baseline" justifyContent="space-between" gap={8} flexWrap="wrap">
            <Text fontSize={13} lineHeight={18} muted>
              {item.qty} × {formatPrice(item.unitPrice, locale)}
            </Text>
            <Text fontSize={14} lineHeight={20} fontWeight="600">
              {formatPrice(item.lineTotal, locale)}
            </Text>
          </XStack>
        </YStack>
      ))}
      <YStack gap={4} padding={10} borderRadius="$radius.md" backgroundColor="$subtle">
        <XStack justifyContent="space-between" alignItems="baseline" gap={8} flexWrap="wrap">
          <Text fontSize={14} fontWeight="600">
            {t('Tổng cộng')}
          </Text>
          <Text fontSize={18} lineHeight={24} fontWeight="700" color="$actionTextThemed">
            {formatPrice(order.total, locale)}
          </Text>
        </XStack>
        <Text fontSize={12} lineHeight={17} muted>
          {message(guestOrderSettlementLabels[order.settlement])}
        </Text>
      </YStack>
      {order.cancelReason && (
        <Text fontSize={13} lineHeight={18} color="$actionDangerTextThemed">
          {order.cancelReason === 'Khách hủy yêu cầu' ? t('Khách hủy yêu cầu') : order.cancelReason}
        </Text>
      )}
      {order.note && (
        <YStack gap={3}>
          <Text fontSize={12} lineHeight={17} muted>
            {t('Ghi chú cho nhân viên')}
          </Text>
          <Text fontSize={14} lineHeight={20} style={{ overflowWrap: 'anywhere' }}>
            {order.note}
          </Text>
        </YStack>
      )}
    </YStack>
  );
}
