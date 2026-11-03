import { useQuery } from '@tanstack/react-query';
import { Button, Text, YStack } from '@di/ui';
import { reservationCheckoutPreviewQueryOptions } from '@repo/entities/reservation';
import { useConsoleText } from '@/shared/i18n';
import type { ReservationFolioDependencies } from './reservation-folio-dialog';

/** This read-only snapshot distinguishes the stored stay price from an explicitly reviewed departure. */
export function FolioCheckoutNotice({
  dependencies,
  reservationId,
  onOpenCheckout,
}: {
  dependencies: ReservationFolioDependencies;
  reservationId: string;
  onOpenCheckout?: () => void;
}) {
  const { t } = useConsoleText();
  const query = useQuery(
    reservationCheckoutPreviewQueryOptions(
      dependencies.client,
      dependencies.sessionScope,
      dependencies.accommodationId,
      reservationId,
    ),
  );
  const confirmed = !query.isError && !!query.data?.reviewedAt && !query.data.policyCode;
  return (
    <YStack gap={4} padding={12} borderRadius={8} backgroundColor="$subtle">
      <Text fontSize={13}>
        {t(
          confirmed
            ? 'Chi phí trả phòng đã xác nhận.'
            : 'Hãy xác nhận chi phí trả phòng trước khi thu khoản cuối. Giá có thể thay đổi khi khách trả sớm hoặc trả muộn.',
        )}
      </Text>
      {onOpenCheckout && (
        <Button intent="link" alignSelf="flex-start" onPress={onOpenCheckout}>
          {t(confirmed ? 'Xem bước trả phòng' : 'Kiểm tra chi phí trả phòng')}
        </Button>
      )}
    </YStack>
  );
}
