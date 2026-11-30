import { Button, Card, CalendarClock, QrCode, Text, XStack, YStack } from '@di/ui';
import { useGuestText } from '@/shared/lib';

/**
 * R6-web-22: the QR or session belongs to a stay that has ended (checked out, closed or past its departure). It is not
 * an invalid code, so the guest is thanked and told how to continue: a guest still in the hotel asks reception for the
 * QR of their current stay.
 */
export function StayEndedView({ onScanAnother, compact = false }: { onScanAnother: () => void; compact?: boolean }) {
  const { t } = useGuestText();
  return (
    <YStack flex={1} minHeight={0} gap="$md">
      <XStack gap="$sm" alignItems="center" flexShrink={0}>
        <YStack padding="$sm" backgroundColor="$subtle" borderRadius="$radius.circle">
          <CalendarClock size={28} color="$actionTextThemed" />
        </YStack>
        <Text flex={1} minWidth={0} role="heading" aria-level={1} variant="hero">
          {t('Kỳ lưu trú đã kết thúc')}
        </Text>
      </XStack>
      <YStack flex={1} minHeight={0} justifyContent="center">
        <Card backgroundColor="$subtle">
          <Card.Content gap={compact ? 12 : 16} padding={compact ? 16 : 24} alignItems="stretch">
            <YStack gap="$sm">
              <Text>{t('Cảm ơn bạn đã lưu trú cùng chúng tôi. Mã QR này không còn sử dụng được.')}</Text>
              <Text muted variant="caption">
                {t('Nếu bạn vẫn đang ở khách sạn, vui lòng liên hệ lễ tân để nhận mã QR của kỳ lưu trú hiện tại.')}
              </Text>
            </YStack>
          </Card.Content>
        </Card>
      </YStack>
      <Button icon={QrCode} onPress={onScanAnother}>
        {t('Quét mã QR khác')}
      </Button>
    </YStack>
  );
}
