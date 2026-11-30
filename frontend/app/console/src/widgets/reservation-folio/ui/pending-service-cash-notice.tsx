import { Button, Text, YStack } from '@di/ui';
import type { FolioAccount } from '@repo/entities/folio';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';

/** Only SERVICE members can hold cash for this account; a shared account may cover several rooms. */
export function PendingServiceCashNotice({
  account,
  roomLabel,
  onOpenServices,
}: {
  account: FolioAccount;
  roomLabel: (id: string) => string;
  onOpenServices?: (id: string) => void;
}) {
  const { t, intl } = useConsoleText();
  const pending = account.folio.pendingCashAmount ?? 0;
  if (pending <= 0) return null;
  const rooms = account.rooms.filter((room) => room.kinds.includes('SERVICE'));
  return (
    <YStack gap={4} padding={12} borderRadius={8} backgroundColor="$subtle">
      <Text fontSize={13}>
        {t(
          'Nhận {0} từ buồng phòng trước khi chuyển công nợ. Không thu lại khoản này từ khách.',
          formatMoney(pending, intl),
        )}
      </Text>
      {onOpenServices &&
        rooms.map(({ reservationId }) => (
          <Button
            key={reservationId}
            intent="link"
            alignSelf="flex-start"
            onPress={() => onOpenServices(reservationId)}
          >
            {rooms.length === 1 ? t('Xem khoản chờ bàn giao') : t('Xem dịch vụ · {0}', roomLabel(reservationId))}
          </Button>
        ))}
    </YStack>
  );
}
