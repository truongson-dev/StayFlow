import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, LoadFailedState, Plus, StatusPill, Text, ToastNotice, XStack, YStack } from '@di/ui';
import { CardActionsMenu } from '@di/ui/desktop.web';
import { catalogItemCollectionQueryOptions } from '@repo/entities/inventory';
import {
  canCancelOrder,
  canEditOrder,
  hasPendingCash,
  nextOrderStatuses,
  pendingGuestCashQueryOptions,
  reservationServiceOrdersQueryOptions,
  type ServiceOrder,
  type ServiceOrderStatus,
} from '@repo/entities/service-order';
import { updateServiceOrderMutationOptions } from '@repo/features/update-service-order';
import { type CreateServiceOrderDependencies } from '@repo/features/create-service-order';
import { staffCollectionQueryOptions } from '@repo/entities/staff';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, newIdempotencyKey, requestError, useActiveScope } from '@/shared/lib';
import { ReservationServiceActivity } from './reservation-service-activity';
import { ReservationServiceCash } from './reservation-service-cash';
import { ReservationServiceForm } from './reservation-service-form';
import { ReservationServiceHistory, ReservationServiceReceipt } from './reservation-service-history';

export type ReservationServicesDependencies = CreateServiceOrderDependencies;
export interface ReservationServicesPanelProps {
  deps: ReservationServicesDependencies;
  reservationId: string;
  bookingId?: string | null;
  timeZone: string;
  can: (permission: string) => boolean;
  onOpenInventory?: () => void;
}

const labels: Record<ServiceOrderStatus, string> = {
  NEW: 'Mới',
  PREPARING: 'Đang chuẩn bị',
  SERVED: 'Đã phục vụ',
  CANCELLED: 'Đã hủy',
};
const tones = { NEW: 'warning', PREPARING: 'info', SERVED: 'success', CANCELLED: 'neutral' } as const;

/** Service history belongs to the stay; booking-wide legacy orders remain visible as group orders. */
export function ReservationServicesPanel(props: ReservationServicesPanelProps) {
  return (
    <ScopedReservationServicesPanel
      key={`${props.deps.sessionScope}:${props.deps.accommodationId}:${props.reservationId}`}
      {...props}
    />
  );
}

function ScopedReservationServicesPanel({
  deps: provided,
  reservationId,
  bookingId,
  timeZone,
  can,
  onOpenInventory,
}: ReservationServicesPanelProps) {
  const { t, intl, message } = useConsoleText();
  const deps = { ...provided, getScope: useActiveScope(provided.getScope) };
  const readable = can('inventory.service_order.read');
  const editable = can('inventory.service_order.update');
  const catalogReadable = can('inventory.item.read');
  const query = useQuery({
    ...reservationServiceOrdersQueryOptions(deps, reservationId, bookingId ?? undefined),
    enabled: readable,
    refetchInterval: 15000,
  });
  const pendingCash = useQuery({
    ...pendingGuestCashQueryOptions(deps, bookingId ? { bookingId } : { reservationId }),
    enabled: readable && !!query.data?.some(hasPendingCash),
    refetchInterval: 15000,
  });
  const staff = useQuery({
    ...staffCollectionQueryOptions(deps),
    enabled: readable && can('staff.account.read') && !!query.data?.some((order) => order.cash),
  });
  const collectorName = (order: ServiceOrder) =>
    pendingCash.data?.find((item) => item.orderId === order.id)?.staffName ??
    (can('staff.account.read') && !staff.isError
      ? staff.data?.find((person) => person.id === order.cash?.collectedBy)?.name
      : undefined);
  const catalog = useQuery({ ...catalogItemCollectionQueryOptions(deps), enabled: readable && catalogReadable });
  const progress = useMutation(updateServiceOrderMutationOptions(deps));
  const [form, setForm] = useState<{ kind: 'create' } | { kind: 'edit' | 'cancel'; order: ServiceOrder }>();
  const [history, setHistory] = useState<ServiceOrder>();
  const [activity, setActivity] = useState<ServiceOrder>();
  const [receipt, setReceipt] = useState<ServiceOrder>();
  // The same status intent reuses its key after a lost response. Changing the intent starts another key.
  const [intent, setIntent] = useState<{ orderId: string; status: 'PREPARING' | 'SERVED'; key: string }>();
  const move = (order: ServiceOrder, status: 'PREPARING' | 'SERVED') => {
    if (progress.isPending) return;
    const next =
      intent?.orderId === order.id && intent.status === status
        ? intent
        : { orderId: order.id, status, key: newIdempotencyKey() };
    setIntent(next);
    progress.mutate({ kind: 'status', id: order.id, status, idempotencyKey: next.key });
  };
  const actions = (order: ServiceOrder) => [
    ...(order.taskId || order.cash
      ? [{ label: t('Lịch sử phục vụ và thu tiền'), onSelect: () => setActivity(order) }]
      : []),
    { label: t('Lịch sử xử lý hàng'), onSelect: () => setHistory(order) },
    ...(editable
      ? nextOrderStatuses(order).map((status) => ({
          label: status === 'PREPARING' ? t('Bắt đầu chuẩn bị') : t('Đã phục vụ'),
          onSelect: () => move(order, status),
        }))
      : []),
    ...(editable && canEditOrder(order) && catalogReadable
      ? [{ label: t('Sửa đơn'), onSelect: () => setForm({ kind: 'edit', order }) }]
      : []),
    ...(editable && hasPendingCash(order)
      ? [{ label: t('Nhận tiền từ buồng phòng'), onSelect: () => setReceipt(order) }]
      : []),
    ...(editable && canCancelOrder(order)
      ? [
          {
            label: t('Hủy đơn'),
            destructive: true,
            separatorBefore: true,
            onSelect: () => setForm({ kind: 'cancel', order }),
          },
        ]
      : []),
  ];
  if (!readable)
    return (
      <YStack gap={12} padding={20}>
        <Text fontWeight="600">{t('Dịch vụ trong lưu trú')}</Text>
        <Text muted>
          {t(
            'Bạn chưa có quyền xem đơn dịch vụ. Liên hệ người quản lý để kiểm tra các đơn đang chờ trước khi trả phòng.',
          )}
        </Text>
      </YStack>
    );
  return (
    <YStack gap={16} minWidth={0}>
      <XStack gap={12} alignItems="center" justifyContent="space-between" flexWrap="wrap">
        <YStack gap={4} flex={1} minWidth={180}>
          <Text fontSize={16} fontWeight="600">
            {t('Dịch vụ trong lưu trú')}
          </Text>
          <Text fontSize={13} muted>
            {t('Theo dõi từng đơn và khoản tính vào tài khoản lưu trú.')}
          </Text>
        </YStack>
        {!query.isError && can('inventory.service_order.create') && catalogReadable && (
          <Button compactAction intent="ghost" onPress={() => setForm({ kind: 'create' })}>
            <Plus size={16} color="$actionTextThemed" />
            {t('Thêm dịch vụ')}
          </Button>
        )}
      </XStack>
      {!catalogReadable && can('inventory.service_order.create') && (
        <Text fontSize={13} muted>
          {t('Cần quyền xem danh mục để thêm hoặc sửa mặt hàng.')}
        </Text>
      )}
      {query.isPending && <Text muted>{t('Đang tải đơn dịch vụ…')}</Text>}
      {query.isError && (
        <>
          <ToastNotice tone="error" eventKey={query.error}>
            {message(requestError(query.error))}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được đơn dịch vụ.')} onRetry={() => void query.refetch()} />
        </>
      )}
      {progress.error && (
        <ToastNotice tone="error" eventKey={progress.error}>
          {message(requestError(progress.error))}
        </ToastNotice>
      )}
      {query.isSuccess && query.data.length === 0 && (
        <YStack padding={24} borderWidth={1} borderColor="$borderColor" borderRadius={16} gap={6}>
          <Text fontWeight="600">{t('Chưa có dịch vụ trong lưu trú này')}</Text>
          <Text muted fontSize={13}>
            {t('Các đơn mới sẽ xuất hiện tại đây sau khi được tạo.')}
          </Text>
        </YStack>
      )}
      {!query.isError &&
        query.data?.map((order) => (
          <YStack
            key={order.id}
            gap={14}
            padding={18}
            borderWidth={1}
            borderColor="$borderColor"
            borderRadius={16}
            backgroundColor="$background"
          >
            <XStack gap={10} alignItems="center" justifyContent="space-between">
              <YStack gap={4} flex={1} minWidth={0}>
                <Text fontWeight="600">{order.code}</Text>
                <Text fontSize={12} muted>
                  {formatDateTime(order.createdAt, intl, timeZone)}
                </Text>
              </YStack>
              <StatusPill compact tone={tones[order.status]}>
                {t(labels[order.status])}
              </StatusPill>
              <CardActionsMenu label={t('Thao tác cho {0}', order.code)} width={220} options={actions(order)} />
            </XStack>
            {order.reservationId === null && order.bookingId !== null && (
              <Text fontSize={12} color="$actionTextThemed">
                {t('Đơn chung của đoàn')}
              </Text>
            )}
            <YStack gap={8}>
              {order.items.map((item) => (
                <XStack key={item.id} gap={12} justifyContent="space-between">
                  <Text flex={1} fontSize={14}>
                    {t('{0} × {1}', item.qty, item.itemName)}
                  </Text>
                  <Text fontSize={14}>{formatMoney(item.lineTotal, intl)}</Text>
                </XStack>
              ))}
            </YStack>
            {order.note && (
              <Text fontSize={13} muted>
                {order.note}
              </Text>
            )}
            <ReservationServiceCash order={order} collectorName={collectorName(order)} timeZone={timeZone} />
            <XStack
              gap={12}
              flexWrap="wrap"
              alignItems="center"
              justifyContent="space-between"
              paddingTop={12}
              borderTopWidth={1}
              borderColor="$borderColor"
            >
              <Text fontSize={12} muted>
                {hasPendingCash(order)
                  ? t('Buồng phòng đang giữ tiền')
                  : order.cash
                    ? t('Đã nộp lễ tân')
                    : t('Tính vào phòng')}
              </Text>
              <Text fontWeight="600">{formatMoney(order.total, intl)}</Text>
            </XStack>
          </YStack>
        ))}
      {pendingCash.isError && query.data?.some(hasPendingCash) && (
        <LoadFailedState message={t('Chưa tải được tên người giữ tiền.')} onRetry={() => void pendingCash.refetch()} />
      )}
      {onOpenInventory && (
        <Button intent="ghost" onPress={onOpenInventory}>
          {t('Mở quản lý dịch vụ')}
        </Button>
      )}
      {!query.isError && form && (
        <ReservationServiceForm
          key={form.kind === 'create' ? 'create' : `${form.kind}:${form.order.id}`}
          deps={deps}
          reservationId={reservationId}
          mode={form.kind}
          order={form.kind === 'create' ? undefined : form.order}
          catalog={catalog.data ?? []}
          catalogState={
            !catalogReadable ? 'unavailable' : catalog.isError ? 'error' : catalog.isPending ? 'loading' : 'ready'
          }
          onRetryCatalog={() => void catalog.refetch()}
          onClose={() => setForm(undefined)}
        />
      )}
      {!query.isError && history && (
        <ReservationServiceHistory
          deps={deps}
          order={history}
          timeZone={timeZone}
          onClose={() => setHistory(undefined)}
        />
      )}
      {!query.isError && activity && (
        <ReservationServiceActivity
          deps={deps}
          order={query.data?.find((order) => order.id === activity.id) ?? activity}
          timeZone={timeZone}
          collectorName={collectorName(activity)}
          can={can}
          onClose={() => setActivity(undefined)}
        />
      )}
      {!query.isError && receipt && (
        <ReservationServiceReceipt
          deps={deps}
          order={query.data?.find((order) => order.id === receipt.id) ?? receipt}
          collectorName={collectorName(receipt)}
          timeZone={timeZone}
          onClose={() => setReceipt(undefined)}
        />
      )}
    </YStack>
  );
}
