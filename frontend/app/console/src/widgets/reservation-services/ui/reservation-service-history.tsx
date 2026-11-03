import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, LoadFailedState, Text, ToastNotice, XStack, YStack } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { hasPendingCash, orderStockAdjustmentsQueryOptions, type ServiceOrder } from '@repo/entities/service-order';
import { receiveGuestCashMutationOptions } from '@repo/features/receive-guest-cash';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, requestError } from '@/shared/lib';
import { ReservationServiceCash } from './reservation-service-cash';
import type { ReservationServicesDependencies } from './reservation-services-panel';

export function ReservationServiceHistory({
  deps,
  order,
  timeZone,
  onClose,
}: {
  deps: ReservationServicesDependencies;
  order: ServiceOrder;
  timeZone: string;
  onClose: () => void;
}) {
  const { t, intl, message } = useConsoleText();
  const history = useQuery(orderStockAdjustmentsQueryOptions(deps, order.id));
  return (
    <DesktopOverlay showClose title={t('Lịch sử xử lý hàng · {0}', order.code)} onClose={onClose}>
      <Text fontSize={13} muted>
        {t('Lịch sử này ghi hàng thực trả, đã dùng và hao hụt; không thay thế lịch sử thanh toán.')}
      </Text>
      {history.isPending && <Text muted>{t('Đang tải…')}</Text>}
      {history.isError && (
        <>
          <ToastNotice tone="error" eventKey={history.error}>
            {message(requestError(history.error))}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được lịch sử xử lý hàng.')} onRetry={() => void history.refetch()} />
        </>
      )}
      {history.isSuccess && !history.data.length && <Text muted>{t('Chưa có lần xử lý hàng nào được ghi nhận.')}</Text>}
      {history.data?.map((entry) => (
        <YStack
          key={`${entry.version}:${entry.itemId}`}
          padding={16}
          gap={8}
          borderWidth={1}
          borderColor="$borderColor"
          borderRadius={12}
        >
          <XStack gap={12} flexWrap="wrap" justifyContent="space-between">
            <Text fontWeight="600">{entry.itemName}</Text>
            <Text fontSize={12} muted>
              {formatDateTime(entry.occurredAt, intl, timeZone)}
            </Text>
          </XStack>
          <XStack gap={16} flexWrap="wrap">
            <Text fontSize={13}>
              {t('Thực trả kho')}: {entry.returnedQty}
            </Text>
            <Text fontSize={13}>
              {t('Đã dùng / không thu hồi')}: {entry.consumedQty}
            </Text>
            <Text fontSize={13}>
              {t('Hao hụt / hỏng')}: {entry.wastedQty}
            </Text>
          </XStack>
          <Text fontSize={13} muted>
            {entry.reason}
          </Text>
        </YStack>
      ))}
    </DesktopOverlay>
  );
}

export function ReservationServiceReceipt({
  deps,
  order,
  collectorName,
  timeZone,
  onClose,
}: {
  deps: ReservationServicesDependencies;
  order: ServiceOrder;
  collectorName?: string | null;
  timeZone: string;
  onClose: () => void;
}) {
  const { t, intl, message } = useConsoleText();
  const receive = useMutation(receiveGuestCashMutationOptions(deps));
  return (
    <DesktopOverlay
      mode="dialog"
      title={t('Nhận tiền từ buồng phòng')}
      closeDisabled={receive.isPending}
      onClose={onClose}
      footer={
        <>
          <Button intent="outline" disabled={receive.isPending} onPress={onClose}>
            {t('Đóng')}
          </Button>
          <Button
            disabled={receive.isPending || !hasPendingCash(order)}
            onPress={() => receive.mutate(order.id, { onSuccess: onClose })}
          >
            {receive.isPending ? t('Đang xử lý…') : t('Xác nhận đã nhận tiền')}
          </Button>
        </>
      }
    >
      <ReservationServiceCash order={order} collectorName={collectorName} timeZone={timeZone} />
      <Text>{t('Chỉ xác nhận khi đã thực nhận tiền. Không dùng thao tác này để bỏ chặn trả phòng.')}</Text>
      <Text>
        {t(
          'Xác nhận thực nhận {0} cho đơn {1}. Khoản thu được ghi một lần vào tài khoản lưu trú và ca thu ngân đang mở.',
          formatMoney(order.cash?.amount ?? 0, intl),
          order.code,
        )}
      </Text>
      {receive.error && (
        <ToastNotice tone="error" eventKey={receive.error}>
          {message(requestError(receive.error))}
        </ToastNotice>
      )}
    </DesktopOverlay>
  );
}
