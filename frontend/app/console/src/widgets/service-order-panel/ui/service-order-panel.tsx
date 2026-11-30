import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  FieldGroup,
  FormScope,
  type FocusableControl,
  Form,
  FormField,
  FieldLabel,
  FormSection,
  Input,
  StatusPill,
  Text,
  XStack,
  YStack,
  Plus,
  Trash2,
  useForm,
} from '@di/ui';
import {
  DesktopOverlayClose,
  useDraftChanges,
  CardActionsMenu,
  ChoiceField,
  DesktopOverlay,
  SelectField,
  usePagination,
  surfaceStyles as surface,
  Pagination,
} from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney, translateFieldErrors } from '@repo/shared/lib';
import { catalogItemCollectionQueryOptions, type CatalogItem } from '@repo/entities/inventory';
import {
  canCancelOrder,
  canEditOrder,
  hasPendingCash,
  isGuestOrder,
  isWalkInOrder,
  orderAmount,
  nextOrderStatuses,
  orderPaymentMethodSchema,
  serviceOrderCollectionQueryOptions,
  serviceOrderCustomer,
  type OrderPaymentMethod,
  type ServiceOrder,
  type ServiceOrderStatus,
} from '@repo/entities/service-order';
import {
  updateServiceOrderMutationOptions,
  removedOrderGoods,
  parseStockDisposition,
  stockFieldErrors,
  orderEditFieldErrors,
  type StockDispositionDraft,
} from '@repo/features/update-service-order';
import { OrderStockDispositionFields } from './order-stock-disposition-fields';
import { ServiceOrderCreator } from './service-order-creator';
import { OrderStockHistory } from './order-stock-history';
import { itemGroupLabels, newIdempotencyKey, paymentMethodLabels, requestError, useActiveScope } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { ListEmptyState } from '@/shared/ui';

type Dependencies = Parameters<typeof updateServiceOrderMutationOptions>[0];
const statusLabels: Readonly<Record<ServiceOrderStatus, string>> = {
  NEW: 'Mới',
  PREPARING: 'Đang chuẩn bị',
  SERVED: 'Đã phục vụ',
  CANCELLED: 'Đã hủy',
};
/** A guest order follows its delivery task; its cash, when the housekeeper collected some, ends at the front desk. */
const guestCashLabel = (order: ServiceOrder) =>
  order.cash === null ? null : hasPendingCash(order) ? 'Buồng phòng đang giữ tiền' : 'Đã nộp lễ tân';
const statusTone = (status: ServiceOrderStatus) =>
  status === 'SERVED' ? 'success' : status === 'CANCELLED' ? 'neutral' : status === 'PREPARING' ? 'info' : 'warning';

/**
 * Service orders: placing one (charged to an in-house booking or paid by a walk-in guest), progress, item edits
 * and cancellation. Serving a walk-in order takes its payment, so it asks for the method and sends one idempotency
 * key per dialog.
 */
export function ServiceOrderPanel({
  canCreate,
  canChargeBooking,
  canChargeReservation = false,
  canUpdate,
  ...props
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
  canCreate: boolean;
  canChargeBooking: boolean;
  canChargeReservation?: boolean;
  canUpdate: boolean;
}) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const getScope = useActiveScope(props.getScope);
  const deps: Dependencies = { ...props, getScope, queryClient };
  const [status, setStatus] = useState<ServiceOrderStatus | ''>('');
  const query = useQuery(serviceOrderCollectionQueryOptions(deps, status ? { status } : {}));
  const items = useQuery({ ...catalogItemCollectionQueryOptions(deps), enabled: canUpdate || canCreate });
  const catalog = useMemo(() => (items.data ?? []).filter((item) => item.isActive), [items.data]);
  const [creating, setCreating] = useState(false);
  const progress = useMutation(updateServiceOrderMutationOptions(deps));
  const rows = useMemo(
    () => [...(query.data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [query.data],
  );
  const paging = usePagination(rows);
  const filtered = !!status;
  // The empty state offers the same button, so the toolbar one steps aside while there is no order at all.
  const first = query.isSuccess && rows.length === 0 && !filtered;
  const [serving, setServing] = useState<ServiceOrder>();
  const [editing, setEditing] = useState<ServiceOrder>();
  const [cancelling, setCancelling] = useState<ServiceOrder>();
  const [stockHistory, setStockHistory] = useState<ServiceOrder>();
  const money = (amount: number) => formatMoney(amount, intl);
  const move = (order: ServiceOrder, next: 'PREPARING' | 'SERVED') => {
    if (next === 'SERVED' && isWalkInOrder(order)) {
      setServing(order);
      return;
    }
    if (progress.isPending) return;
    progress.reset();
    progress.mutate({ kind: 'status', id: order.id, status: next });
  };
  const actions = (order: ServiceOrder) =>
    canUpdate
      ? [
          { label: t('Lịch sử xử lý hàng'), onSelect: () => setStockHistory(order) },
          ...nextOrderStatuses(order).map((next) => ({
            label: next === 'PREPARING' ? t('Bắt đầu chuẩn bị') : t('Đã phục vụ'),
            onSelect: () => move(order, next),
          })),
          ...(canEditOrder(order) ? [{ label: t('Sửa đơn'), onSelect: () => setEditing(order) }] : []),
          ...(canCancelOrder(order)
            ? [{ label: t('Hủy đơn'), destructive: true, separatorBefore: true, onSelect: () => setCancelling(order) }]
            : []),
        ]
      : [{ label: t('Lịch sử xử lý hàng'), onSelect: () => setStockHistory(order) }];
  return (
    <YStack gap={20} minWidth={0}>
      <section className={surface.list} aria-label={t('Đơn dịch vụ')}>
        <div data-console-toolbar="true" className={surface.toolbarRow}>
          <div className={surface.filter}>
            <SelectField
              appearance="popover"
              accessibilityLabel={t('Trạng thái')}
              value={status}
              onValueChange={(value) => setStatus(value as ServiceOrderStatus | '')}
              options={[
                { value: '', label: t('Mọi trạng thái') },
                ...(['NEW', 'PREPARING', 'SERVED', 'CANCELLED'] as const).map((value) => ({
                  value,
                  label: t(statusLabels[value]),
                })),
              ]}
            />
          </div>
          {canCreate && !first && (
            <Button onPress={() => setCreating(true)}>
              <Plus size={16} color="$primaryForeground" />
              {t('Tạo đơn dịch vụ')}
            </Button>
          )}
        </div>
        {query.isPending && (
          <div className={surface.state}>
            <Text muted>{t('Đang tải đơn dịch vụ…')}</Text>
          </div>
        )}
        {query.isError && (
          <>
            <ToastNotice action={{ label: t('Thử lại'), onPress: () => void query.refetch() }} eventKey={query.error}>
              {t('Không tải được đơn dịch vụ.')}
            </ToastNotice>
            <LoadFailedState message={t('Chưa tải được đơn dịch vụ.')} onRetry={() => void query.refetch()} />
          </>
        )}
        {progress.error && (
          <ToastNotice tone="error" eventKey={progress.error}>
            {message(requestError(progress.error))}
          </ToastNotice>
        )}
        {query.isSuccess && (
          <>
            <div className={surface.tableFlat}>
              <DataTable
                fit
                appearance="flat"
                label={t('Đơn dịch vụ')}
                filtered={filtered}
                emptyState={
                  <ListEmptyState
                    title={t('Chưa có đơn dịch vụ')}
                    message={t('Theo dõi đơn hàng và dịch vụ của khách.')}
                    step={
                      canCreate
                        ? {
                            hint: t('Tạo đơn khi khách mua hàng hoặc dùng dịch vụ.'),
                            label: t('Tạo đơn dịch vụ'),
                            onPress: () => setCreating(true),
                          }
                        : undefined
                    }
                  />
                }
                rows={paging.rows}
                rowKey={(order) => order.id}
                columns={[
                  {
                    key: 'code',
                    title: t('Mã'),
                    width: 120,
                    render: (order) => (
                      <Text fontSize={14} fontWeight="600">
                        {order.code}
                      </Text>
                    ),
                  },
                  {
                    key: 'type',
                    title: t('Loại'),
                    width: 120,
                    render: (order) => <Text fontSize={14}>{t(itemGroupLabels[order.type] ?? order.type)}</Text>,
                  },
                  {
                    key: 'customer',
                    title: t('Khách'),
                    // R7-console-08: the booking and channel line wraps to a second line before it is cut.
                    width: 200,
                    render: (order) => {
                      const customer = serviceOrderCustomer(order);
                      const channel = isGuestOrder(order)
                        ? order.settlement === 'CASH'
                          ? t('Khách đặt · Tiền mặt')
                          : t('Khách đặt · Ghi phòng')
                        : isWalkInOrder(order)
                          ? t('Khách vãng lai')
                          : t('Tính vào phòng');
                      const references = [
                        order.roomCode ? t('Phòng {0}', order.roomCode) : null,
                        order.reservationCode,
                        customer.bookingCode,
                      ].filter(
                        (value, index, values): value is string => Boolean(value) && values.indexOf(value) === index,
                      );
                      return (
                        <YStack>
                          <Text fontSize={14} numberOfLines={1}>
                            {customer.name ?? '—'}
                          </Text>
                          <Text fontSize={12} muted numberOfLines={2}>
                            {[...references, channel].join(' · ')}
                          </Text>
                        </YStack>
                      );
                    },
                  },
                  {
                    key: 'items',
                    title: t('Mặt hàng'),
                    width: 240,
                    render: (order) => (
                      <Text fontSize={14} numberOfLines={2}>
                        {order.items.map((item) => t('{0} × {1}', item.itemName, item.qty)).join(', ')}
                      </Text>
                    ),
                  },
                  {
                    key: 'total',
                    title: t('Tổng tiền'),
                    width: 130,
                    align: 'right',
                    render: (order) => <Text fontSize={14}>{money(orderAmount(order))}</Text>,
                  },
                  {
                    key: 'status',
                    title: t('Trạng thái'),
                    width: 150,
                    render: (order) => {
                      const cash = guestCashLabel(order);
                      return (
                        <YStack gap={4} alignItems="flex-start">
                          <StatusPill compact tone={statusTone(order.status)}>
                            {t(statusLabels[order.status])}
                          </StatusPill>
                          {cash && (
                            <Text fontSize={12} muted>
                              {t(cash)}
                            </Text>
                          )}
                        </YStack>
                      );
                    },
                  },
                  {
                    key: 'actions',
                    title: t('Thao tác'),
                    width: 90,
                    align: 'right',
                    render: (order) => {
                      const options = actions(order);
                      return options.length ? (
                        <span className={surface.rowMenu}>
                          <CardActionsMenu label={t('Thao tác cho {0}', order.code)} width={200} options={options} />
                        </span>
                      ) : null;
                    },
                  },
                ]}
              />
            </div>
            <div data-console-toolbar="true" className={surface.footer}>
              <span>{t('{0} đơn', rows.length)}</span>
              <Pagination
                page={paging.page}
                total={paging.total}
                size={paging.size}
                onPage={paging.setPage}
                label={t('Phân trang đơn dịch vụ')}
              />
            </div>
          </>
        )}
      </section>
      {creating && (
        <ServiceOrderCreator
          deps={deps}
          catalog={catalog}
          catalogState={items.isError ? 'error' : items.isPending ? 'loading' : 'ready'}
          canChargeBooking={canChargeBooking}
          canChargeReservation={canChargeReservation}
          onClose={() => setCreating(false)}
        />
      )}
      {stockHistory && (
        <OrderStockHistory deps={deps} order={stockHistory} onClose={() => setStockHistory(undefined)} />
      )}
      {serving && <ServeWalkInDialog deps={deps} order={serving} onClose={() => setServing(undefined)} />}
      {editing && (
        <OrderEditor
          key={editing.id}
          deps={deps}
          order={editing}
          catalog={items.data ?? []}
          retryCatalog={() => void items.refetch()}
          onClose={() => setEditing(undefined)}
        />
      )}
      {cancelling && (
        <CancelOrderDialog
          deps={deps}
          order={cancelling}
          catalog={items.data ?? []}
          retryCatalog={() => void items.refetch()}
          onClose={() => setCancelling(undefined)}
        />
      )}
    </YStack>
  );
}

function ServeWalkInDialog({ deps, order, onClose }: { deps: Dependencies; order: ServiceOrder; onClose: () => void }) {
  const { t, message, intl } = useConsoleText();
  const serve = useMutation(updateServiceOrderMutationOptions(deps));
  const [idempotencyKey] = useState(newIdempotencyKey);
  const [paymentMethod, setPaymentMethod] = useState<OrderPaymentMethod>('CASH');
  const busy = serve.isPending;
  const dirty = useDraftChanges(paymentMethod);
  return (
    <DesktopOverlay
      isDirty={dirty}
      closeDisabled={busy}
      mode="dialog"
      title={t('Phục vụ và thu tiền đơn {0}', order.code)}
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <>
          <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
            {t('Đóng')}
          </DesktopOverlayClose>
          <Button
            disabled={busy}
            onPress={() =>
              serve.mutate(
                { kind: 'status', id: order.id, status: 'SERVED', paymentMethod, idempotencyKey },
                { onSuccess: onClose },
              )
            }
          >
            {busy ? t('Đang xử lý…') : t('Thu {0}', formatMoney(order.guestTotal, intl))}
          </Button>
        </>
      }
    >
      <Text>{t('Khách vãng lai thanh toán ngay khi được phục vụ; khoản thu được ghi vào sổ quỹ.')}</Text>
      <ChoiceField
        label={t('Phương thức')}
        value={paymentMethod}
        disabled={busy}
        onValueChange={(value) => {
          serve.reset();
          setPaymentMethod(value as OrderPaymentMethod);
        }}
        options={orderPaymentMethodSchema.options.map((value) => ({
          value,
          label: t(paymentMethodLabels[value] ?? value),
        }))}
      />
      {serve.error && (
        <ToastNotice tone="error" eventKey={serve.error}>
          {message(requestError(serve.error))}
        </ToastNotice>
      )}
    </DesktopOverlay>
  );
}

function OrderEditor({
  deps,
  order,
  catalog,
  retryCatalog,
  onClose,
}: {
  deps: Dependencies;
  order: ServiceOrder;
  catalog: readonly CatalogItem[];
  retryCatalog: () => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const quantityFieldId = useId();
  const update = useMutation(updateServiceOrderMutationOptions(deps));
  const [lines, setLines] = useState(() =>
    order.items.map((item) => ({ itemId: item.itemId, name: item.itemName, qtyText: String(item.qty) })),
  );
  const [adding, setAdding] = useState('');
  const [note, setNote] = useState(order.note ?? '');
  const [stockDraft, setStockDraft] = useState<StockDispositionDraft>({});
  const [stockReason, setStockReason] = useState('');
  const [leaving, setLeaving] = useState(false);
  const parsed = lines.map((line) => ({
    itemId: line.itemId,
    qty: /^\d{1,6}$/.test(line.qtyText.trim()) ? Number(line.qtyText.trim()) : 0,
  }));
  const removed = removedOrderGoods(order, parsed, catalog);
  const stockDisposition = parseStockDisposition(removed.items, stockDraft, stockReason);
  const busy = update.isPending;
  // Adding a line needs an item; a press without one says so under the picker instead of being locked.
  const addSelect = useRef<FocusableControl>(null);
  const adder = useForm({ errors: adding ? {} : { adding: t('Chọn mặt hàng cần thêm.') }, order: ['adding'], busy });
  const form = useForm({
    errors: translateFieldErrors(
      {
        ...orderEditFieldErrors({ items: parsed, note }),
        ...stockFieldErrors({ removed: removed.items, draft: stockDraft, reason: stockReason, reasonRequired: false }),
      },
      message,
    ),
    order: ['items', 'note', 'stock', 'reason'],
    busy,
  });
  const dirty =
    note !== (order.note ?? '') ||
    stockReason !== '' ||
    Object.keys(stockDraft).length > 0 ||
    JSON.stringify(parsed) !== JSON.stringify(order.items.map(({ itemId, qty }) => ({ itemId, qty })));
  const close = () => {
    if (!busy) {
      if (dirty) setLeaving(true);
      else onClose();
    }
  };
  const edit = (apply: () => void) => {
    update.reset();
    apply();
  };
  const addable = catalog.filter((item) => item.isActive && !lines.some((line) => line.itemId === item.id));
  const save = () =>
    update.mutate(
      {
        kind: 'update',
        id: order.id,
        input: {
          version: order.version,
          note: note.trim() || null,
          items: parsed,
          stockDisposition: stockDisposition ?? undefined,
        },
      },
      { onSuccess: onClose },
    );
  return (
    <Form form={form} onSubmit={save}>
      <DesktopOverlay
        showClose
        title={t('Sửa đơn {0}', order.code)}
        onClose={close}
        footer={
          <>
            <Button intent="outline" disabled={busy} onPress={close}>
              {t('Hủy')}
            </Button>
            <Form.Submit component={Button} disabled={removed.unresolved} busyLabel={t('Đang xử lý…')}>
              {t('Lưu')}
            </Form.Submit>
          </>
        }
      >
        <FieldGroup name="items" label={t('Mặt hàng')}>
          <FormSection title={t('Mặt hàng')}>
            {lines.map((line, index) => (
              <XStack key={line.itemId} gap={8} alignItems="flex-end">
                <Text flex={1} fontSize={14} numberOfLines={1} paddingBottom={12}>
                  {line.name}
                </Text>
                <YStack width={96} gap={6}>
                  <FieldLabel
                    htmlFor={`${quantityFieldId}-${line.itemId}-qty`}
                    aria-label={t('Số lượng dòng {0}', index + 1)}
                  >
                    {t('Số lượng')}
                  </FieldLabel>
                  <Input
                    id={`${quantityFieldId}-${line.itemId}-qty`}
                    aria-label={t('Số lượng dòng {0}', index + 1)}
                    value={line.qtyText}
                    disabled={busy}
                    onChangeText={(qtyText) =>
                      edit(() =>
                        setLines((current) => current.map((item, at) => (at === index ? { ...item, qtyText } : item))),
                      )
                    }
                  />
                </YStack>
                <Button
                  intent="ghost"
                  iconOnly
                  aria-label={t('Xóa dòng {0}', index + 1)}
                  disabled={busy || lines.length === 1}
                  onPress={() => edit(() => setLines((current) => current.filter((_, at) => at !== index)))}
                >
                  <Trash2 size={16} color="$actionTextThemed" />
                </Button>
              </XStack>
            ))}
            {addable.length > 0 && (
              <FormScope form={adder}>
                <XStack gap={8} alignItems="center">
                  <FieldGroup name="adding" label={t('Thêm mặt hàng')} control={addSelect} flex={1} minWidth={0}>
                    <SelectField
                      ref={addSelect}
                      appearance="popover"
                      accessibilityLabel={t('Thêm mặt hàng')}
                      value={adding}
                      disabled={busy}
                      onValueChange={setAdding}
                      options={[
                        { value: '', label: t('Chọn mặt hàng') },
                        ...addable.map((item) => ({ value: item.id, label: item.name })),
                      ]}
                    />
                  </FieldGroup>
                  <Button
                    intent="outline"
                    disabled={busy}
                    onPress={() =>
                      adder.submit(() =>
                        edit(() => {
                          const item = catalog.find((entry) => entry.id === adding);
                          if (item)
                            setLines((current) => [...current, { itemId: item.id, name: item.name, qtyText: '1' }]);
                          setAdding('');
                          adder.reset();
                        }),
                      )
                    }
                  >
                    <Plus size={16} color="$actionTextThemed" />
                    {t('Thêm')}
                  </Button>
                </XStack>
              </FormScope>
            )}
            {!parsed.every((line) => line.qty >= 1) && !form.error('items') && (
              <Text fontSize={12} color="$desktopDangerText">
                {t('Mỗi mặt hàng cần số lượng từ 1.')}
              </Text>
            )}
          </FormSection>
        </FieldGroup>
        <FormField
          appearance="comfortable"
          multiline
          disabled={busy}
          label={t('Ghi chú')}
          name="note"
          initialValue={note}
          onChange={(value) => edit(() => setNote(value))}
        />
        <OrderStockDispositionFields
          items={removed.items}
          draft={stockDraft}
          onChange={setStockDraft}
          reason={stockReason}
          onReason={setStockReason}
          busy={busy}
        />
        {removed.unresolved && (
          <YStack gap={8}>
            <Text>{t('Chưa xác định được loại hàng đã phục vụ. Tải lại danh mục trước khi tiếp tục.')}</Text>
            <Button intent="outline" disabled={busy} onPress={retryCatalog}>
              {t('Thử lại')}
            </Button>
          </YStack>
        )}
        {update.error && (
          <ToastNotice tone="error" eventKey={update.error}>
            {message(requestError(update.error))}
          </ToastNotice>
        )}
        {leaving && <DiscardOrderChanges busy={busy} onKeep={() => setLeaving(false)} onDiscard={onClose} />}
      </DesktopOverlay>
    </Form>
  );
}

function CancelOrderDialog({
  deps,
  order,
  catalog,
  retryCatalog,
  onClose,
}: {
  deps: Dependencies;
  order: ServiceOrder;
  catalog: readonly CatalogItem[];
  retryCatalog: () => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const cancel = useMutation(updateServiceOrderMutationOptions(deps));
  const [reason, setReason] = useState('');
  const [stockDraft, setStockDraft] = useState<StockDispositionDraft>({});
  const [leaving, setLeaving] = useState(false);
  const removed = removedOrderGoods(order, [], catalog);
  const stockDisposition = parseStockDisposition(removed.items, stockDraft, reason);
  const busy = cancel.isPending;
  const form = useForm({
    errors: translateFieldErrors(
      stockFieldErrors({ removed: removed.items, draft: stockDraft, reason, reasonRequired: true }),
      message,
    ),
    order: ['stock', 'reason'],
    busy,
  });
  const close = () => {
    if (!busy) {
      if (reason || Object.keys(stockDraft).length) setLeaving(true);
      else onClose();
    }
  };
  return (
    <Form
      form={form}
      onSubmit={() =>
        cancel.mutate(
          { kind: 'cancel', id: order.id, reason, stockDisposition: stockDisposition ?? undefined },
          { onSuccess: onClose },
        )
      }
    >
      <DesktopOverlay
        mode="dialog"
        title={t('Hủy đơn {0}?', order.code)}
        onClose={close}
        footer={
          <>
            <Button intent="outline" disabled={busy} onPress={close}>
              {t('Đóng')}
            </Button>
            <Form.Submit component={Button} intent="danger" disabled={removed.unresolved} busyLabel={t('Đang xử lý…')}>
              {t('Hủy đơn')}
            </Form.Submit>
          </>
        }
      >
        <Text>
          {order.status !== 'SERVED'
            ? isGuestOrder(order)
              ? t('Công việc giao hàng được rút lại và hàng giữ cho đơn được hoàn kho.')
              : t('Đơn sẽ không được phục vụ nữa.')
            : order.cash
              ? t(
                  'Khoản tính vào phòng về 0; tiền mặt đã nộp lễ tân còn trên hóa đơn phòng để hoàn cho khách. Hàng thực trả kho được ghi riêng.',
                )
              : t('Khoản đã thu hoặc đã tính vào phòng được hoàn lại. Chỉ số hàng thực trả mới được nhập lại kho.')}
        </Text>
        <OrderStockDispositionFields items={removed.items} draft={stockDraft} onChange={setStockDraft} busy={busy} />
        {removed.unresolved && (
          <YStack gap={8}>
            <Text>{t('Chưa xác định được loại hàng đã phục vụ. Tải lại danh mục trước khi tiếp tục.')}</Text>
            <Button intent="outline" disabled={busy} onPress={retryCatalog}>
              {t('Thử lại')}
            </Button>
          </YStack>
        )}
        <FormField
          appearance="comfortable"
          required
          multiline
          disabled={busy}
          label={t('Lý do hủy')}
          name="reason"
          onChange={(value) => {
            cancel.reset();
            setReason(value);
          }}
        />
        {cancel.error && (
          <ToastNotice tone="error" eventKey={cancel.error}>
            {message(requestError(cancel.error))}
          </ToastNotice>
        )}
        {leaving && <DiscardOrderChanges busy={busy} onKeep={() => setLeaving(false)} onDiscard={onClose} />}
      </DesktopOverlay>
    </Form>
  );
}

function DiscardOrderChanges({
  busy,
  onKeep,
  onDiscard,
}: {
  busy: boolean;
  onKeep: () => void;
  onDiscard: () => void;
}) {
  const { t } = useConsoleText();
  return (
    <DesktopOverlay
      mode="dialog"
      title={t('Bỏ thông tin chưa lưu và đóng?')}
      onClose={onKeep}
      footer={
        <>
          <Button intent="outline" onPress={onKeep}>
            {t('Tiếp tục chỉnh sửa')}
          </Button>
          <Button intent="danger" disabled={busy} onPress={onDiscard}>
            {t('Bỏ bản nháp')}
          </Button>
        </>
      }
    >
      <Text>{t('Thông tin đã nhập trong biểu mẫu sẽ không được lưu.')}</Text>
    </DesktopOverlay>
  );
}
