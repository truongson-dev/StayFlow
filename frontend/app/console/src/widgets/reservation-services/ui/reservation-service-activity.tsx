import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Button, LoadFailedState, Text, YStack } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { taskActivityFeedQueryOptions, taskActivityLabel } from '@repo/entities/task';
import { staffCollectionQueryOptions } from '@repo/entities/staff';
import { auditListQueryOptions } from '@repo/entities/audit';
import { reservationFolioQueryOptions } from '@repo/entities/folio';
import type { ServiceOrder } from '@repo/entities/service-order';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import type { ReservationServicesDependencies } from './reservation-services-panel';
import { ReservationServiceCash } from './reservation-service-cash';

export function ReservationServiceActivity({
  deps,
  order,
  timeZone,
  collectorName,
  can,
  onClose,
}: {
  deps: ReservationServicesDependencies;
  order: ServiceOrder;
  timeZone: string;
  collectorName?: string | null;
  can: (permission: string) => boolean;
  onClose: () => void;
}) {
  const { t, intl, message } = useConsoleText();
  const task = useInfiniteQuery({
    ...taskActivityFeedQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, order.taskId ?? ''),
    enabled: !!order.taskId && can('task.task.read'),
  });
  const staff = useQuery({ ...staffCollectionQueryOptions(deps), enabled: can('staff.account.read') });
  const names = new Map(
    can('staff.account.read') && !staff.isError ? staff.data?.map((person) => [person.id, person.name]) : [],
  );
  const staffName = (id: string) => names.get(id) ?? t('Nhân viên {0}', id);
  const account = useQuery({
    ...reservationFolioQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, order.reservationId ?? ''),
    enabled: !!order.reservationId && !!order.cash?.paymentId && can('billing.folio.read'),
  });
  const payment =
    can('billing.folio.read') && !account.isError
      ? account.data?.folios.flatMap(({ folio }) => folio.payments).find((item) => item.id === order.cash?.paymentId)
      : undefined;
  // Read the receipt at its stored timestamp; archived stays can span more than Audit’s one-year query limit.
  const receivedAt = order.cash?.receivedAt ?? order.createdAt;
  const receipt = useInfiniteQuery({
    ...auditListQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, {
      from: receivedAt,
      to: new Date(Date.parse(receivedAt) + 1).toISOString(),
      actions: ['service.cash_received'],
      entityType: 'service_order',
      entityId: order.id,
    }),
    enabled: !!order.cash?.receivedAt && can('audit.event.read'),
  });
  const receiver =
    can('audit.event.read') && !receipt.isError
      ? receipt.data?.pages.flatMap((page) => page.items).find((event) => event.targetId === order.id)
      : undefined;
  const receiverName =
    receiver?.actorName ??
    (payment?.receivedBy.type === 'STAFF'
      ? staffName(payment.receivedBy.id)
      : payment
        ? t('Chủ cơ sở {0}', payment.receivedBy.id)
        : receiver?.actorId);
  const entries = can('task.task.read') && !task.isError ? (task.data?.pages.flatMap((page) => page.items) ?? []) : [];
  return (
    <DesktopOverlay showClose title={t('Lịch sử phục vụ và thu tiền · {0}', order.code)} onClose={onClose}>
      <ReservationServiceCash
        order={order}
        collectorName={collectorName ?? (order.cash ? names.get(order.cash.collectedBy) : null)}
        timeZone={timeZone}
      />
      {order.cash?.receivedAt && (
        <YStack gap={4}>
          <Text fontWeight="600">{t('Người xác nhận nhận tiền')}</Text>
          <Text>{receiverName ?? t('Chưa xác định được người xác nhận từ lịch sử thanh toán.')}</Text>
          {(receipt.isLoading || account.isLoading) && <Text muted>{t('Đang tải…')}</Text>}
          {(receipt.isError || account.isError) && (
            <LoadFailedState
              message={t('Chưa tải được lịch sử nhận tiền.')}
              onRetry={() => {
                if (can('audit.event.read')) void receipt.refetch();
                if (can('billing.folio.read') && order.reservationId) void account.refetch();
              }}
            />
          )}
          {!can('audit.event.read') && !can('billing.folio.read') && (
            <Text muted>{t('Cần quyền xem thanh toán hoặc nhật ký để xem người xác nhận nhận tiền.')}</Text>
          )}
        </YStack>
      )}
      {order.cash && !order.cash.receivedAt && (
        <Text muted>
          {t(
            'Khoản chưa nhận vẫn thuộc người thu ban đầu khi đổi ca; hoàn thành kiểm phòng không chuyển trách nhiệm giữ tiền.',
          )}
        </Text>
      )}
      {order.taskId && (
        <YStack gap={12}>
          <Text fontWeight="600">{t('Lịch sử thực hiện dịch vụ')}</Text>
          {!can('task.task.read') ? (
            <Text muted>{t('Cần quyền xem công việc để xem người nhận và thực hiện dịch vụ.')}</Text>
          ) : (
            <>
              {task.isPending && <Text muted>{t('Đang tải…')}</Text>}
              {task.isError && (
                <LoadFailedState message={t('Chưa tải được lịch sử xử lý.')} onRetry={() => void task.refetch()} />
              )}
              {entries.map((entry) => (
                <YStack key={entry.id} gap={4}>
                  <Text fontWeight="600">{message(taskActivityLabel(entry))}</Text>
                  {entry.actorStaffId && <Text>{t('Người thực hiện: {0}', staffName(entry.actorStaffId))}</Text>}
                  {entry.details.toStaffId && <Text>{t('Giao cho: {0}', staffName(entry.details.toStaffId))}</Text>}
                  {entry.details.fromStaffId && (
                    <Text>{t('Chuyển từ: {0}', staffName(entry.details.fromStaffId))}</Text>
                  )}
                  <Text fontSize={12} muted>
                    {formatDateTime(entry.occurredAt, intl, timeZone)}
                  </Text>
                </YStack>
              ))}
              {task.isSuccess && !entries.length && <Text muted>{t('Chưa có lịch sử xử lý.')}</Text>}
              {task.hasNextPage && (
                <Button intent="outline" disabled={task.isFetchingNextPage} onPress={() => void task.fetchNextPage()}>
                  {t('Xem thêm')}
                </Button>
              )}
            </>
          )}
          {staff.isError && can('staff.account.read') && (
            <LoadFailedState message={t('Chưa tải được tên nhân viên.')} onRetry={() => void staff.refetch()} />
          )}
        </YStack>
      )}
    </DesktopOverlay>
  );
}
