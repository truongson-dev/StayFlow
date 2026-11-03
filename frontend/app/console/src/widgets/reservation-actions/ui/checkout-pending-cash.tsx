import { useQuery } from '@tanstack/react-query';
import { LoadFailedState, Text, YStack } from '@di/ui';
import {
  hasPendingCash,
  pendingGuestCashQueryOptions,
  reservationServiceOrdersQueryOptions,
  serviceOrderCollectionQueryOptions,
  type ServiceOrderDependencies,
} from '@repo/entities/service-order';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';

/** Money stays with its original collector even when the room inspection belongs to the next shift. */
export function CheckoutPendingCash({
  deps,
  bookingId,
  reservationId,
  timeZone,
}: {
  deps: ServiceOrderDependencies;
  bookingId?: string | null;
  reservationId?: string;
  timeZone: string;
}) {
  const { t, intl } = useConsoleText();
  const stayOrders = useQuery({
    ...reservationServiceOrdersQueryOptions(deps, reservationId ?? '', bookingId ?? undefined),
    refetchInterval: 5000,
    enabled: !!reservationId,
  });
  const bookingOrders = useQuery({
    ...serviceOrderCollectionQueryOptions(deps, { bookingId: bookingId ?? undefined }),
    refetchInterval: 5000,
    enabled: !reservationId && !!bookingId,
  });
  const orders = reservationId ? stayOrders : bookingOrders;
  const cash = useQuery({
    ...pendingGuestCashQueryOptions(deps, bookingId ? { bookingId } : { reservationId }),
    refetchInterval: 5000,
    enabled: !orders.isError && !!orders.data?.some(hasPendingCash),
  });
  const pending = orders.data?.filter(hasPendingCash) ?? [];
  if (orders.isError || (pending.length > 0 && cash.isError))
    return (
      <LoadFailedState
        message={t('Chưa tải được khoản tiền chờ Lễ tân nhận.')}
        onRetry={() => {
          void orders.refetch();
          void cash.refetch();
        }}
      />
    );
  if (orders.isPending || (pending.length > 0 && cash.isPending))
    return <Text muted>{t('Đang tải khoản tiền chờ Lễ tân nhận…')}</Text>;
  if (!pending.length) return null;
  return (
    <YStack gap={12}>
      <Text fontWeight="600">{t('Tiền khách đã trả, Lễ tân chưa nhận')}</Text>
      {pending.map((order) => {
        const collected = order.cash!;
        const holder = cash.data?.find((item) => item.orderId === order.id);
        return (
          <YStack key={order.id} gap={4}>
            <Text fontWeight="600">{t('{0} · {1}', order.code, formatMoney(collected.amount, intl))}</Text>
            <Text>
              {t('Người thu / đang giữ: {0}', holder?.staffName ?? t('Nhân viên {0}', collected.collectedBy))}
            </Text>
            <Text fontSize={12} muted>
              {t('Thu lúc {0}', formatDateTime(collected.collectedAt, intl, timeZone))}
            </Text>
          </YStack>
        );
      })}
      <Text muted>
        {t(
          'Khoản chưa nhận vẫn thuộc người thu ban đầu khi đổi ca; hoàn thành kiểm phòng không chuyển trách nhiệm giữ tiền.',
        )}
      </Text>
      <Text>{t('Mở Dịch vụ trong lưu trú và chỉ xác nhận nhận tiền khi đã thực nhận.')}</Text>
    </YStack>
  );
}
