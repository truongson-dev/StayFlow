import { useId, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Button,
  Checkbox,
  FieldGroup,
  FormScope,
  type FocusableControl,
  FieldLabel,
  Form,
  FormField,
  FormSection,
  Input,
  Label,
  LoadFailedState,
  Plus,
  Text,
  ToastNotice,
  Trash2,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import { ChoiceField, DesktopOverlay, DesktopOverlayClose, SelectField, useDraftChanges } from '@di/ui/desktop.web';
import type { CatalogItem } from '@repo/entities/inventory';
import { serviceOrderTypeSchema, type ServiceOrder, type ServiceOrderType } from '@repo/entities/service-order';
import {
  createServiceOrderMutationOptions,
  serviceOrderDraft,
  serviceOrderFieldErrors,
  type CreateServiceOrderDependencies,
} from '@repo/features/create-service-order';
import {
  parseStockDisposition,
  removedOrderGoods,
  orderEditFieldErrors,
  stockFieldErrors,
  updateServiceOrderMutationOptions,
  type RemovedOrderGood,
  type StockDispositionDraft,
} from '@repo/features/update-service-order';
import { formatMoney, translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { itemGroupLabels, newIdempotencyKey, requestError } from '@/shared/lib';

export function ReservationServiceForm({
  deps,
  reservationId,
  mode,
  order,
  catalog,
  catalogState,
  onRetryCatalog,
  onClose,
}: {
  deps: CreateServiceOrderDependencies;
  reservationId: string;
  mode: 'create' | 'edit' | 'cancel';
  order?: ServiceOrder;
  catalog: readonly CatalogItem[];
  catalogState: 'loading' | 'error' | 'ready' | 'unavailable';
  onRetryCatalog: () => void;
  onClose: () => void;
}) {
  const { t, intl, message } = useConsoleText();
  const fieldId = useId();
  const create = useMutation(createServiceOrderMutationOptions(deps));
  const update = useMutation(updateServiceOrderMutationOptions(deps));
  const [type, setType] = useState<ServiceOrderType>(order?.type ?? 'FNB');
  const [lines, setLines] = useState(
    () => order?.items.map((item) => ({ itemId: item.itemId, qtyText: String(item.qty) })) ?? [],
  );
  const [adding, setAdding] = useState('');
  const [note, setNote] = useState(order?.note ?? '');
  const [reason, setReason] = useState('');
  const [serveNow, setServeNow] = useState(false);
  const [key, setKey] = useState(newIdempotencyKey);
  const [stock, setStock] = useState<StockDispositionDraft>({});
  const cancelling = mode === 'cancel';
  const creating = mode === 'create';
  const draft = serviceOrderDraft(lines, catalog);
  const removed = order
    ? removedOrderGoods(order, cancelling ? [] : draft.items, catalog)
    : { items: [], unresolved: false };
  const disposition = parseStockDisposition(removed.items, stock, reason);
  const busy = create.isPending || update.isPending;
  // Adding a line needs an item; a press without one says so under the picker instead of being locked.
  const addSelect = useRef<FocusableControl>(null);
  const adder = useForm({ errors: adding ? {} : { adding: t('Chọn mặt hàng cần thêm.') }, order: ['adding'], busy });
  const dirty = useDraftChanges({ type, lines, note, reason, serveNow, stock });
  const form = useForm({
    errors: translateFieldErrors(
      {
        ...(cancelling
          ? {}
          : (creating ? serviceOrderFieldErrors : orderEditFieldErrors)({
              items: draft.items,
              itemsValid: draft.valid,
              note,
            })),
        ...stockFieldErrors({ removed: removed.items, draft: stock, reason, reasonRequired: cancelling }),
      },
      message,
    ),
    order: ['items', 'stock', 'reason', 'note'],
    busy,
  });
  // Goods the catalog cannot resolve, or a catalog not loaded yet, keep the action locked (the body says why).
  const locked = removed.unresolved || (!cancelling && catalogState !== 'ready');
  const edit = (apply: () => void) => {
    create.reset();
    update.reset();
    setKey(newIdempotencyKey());
    apply();
  };
  const submit = () => {
    if (busy || locked) return;
    if (creating)
      create.mutate(
        {
          charge: 'RESERVATION',
          reservationId,
          type,
          items: draft.items,
          note,
          serveNow,
          ...(serveNow ? { idempotencyKey: key } : {}),
        },
        { onSuccess: onClose },
      );
    else if (order && cancelling)
      update.mutate(
        { kind: 'cancel', id: order.id, reason, stockDisposition: disposition ?? undefined },
        { onSuccess: onClose },
      );
    else if (order)
      update.mutate(
        {
          kind: 'update',
          id: order.id,
          input: {
            version: order.version,
            items: draft.items,
            note: note.trim() || null,
            stockDisposition: disposition ?? undefined,
          },
        },
        { onSuccess: onClose },
      );
  };
  const addable = catalog.filter((item) => item.isActive && !lines.some((line) => line.itemId === item.id));
  return (
    <Form form={form} onSubmit={submit}>
      <DesktopOverlay
        mode={cancelling ? 'dialog' : 'drawer'}
        showClose
        isDirty={dirty}
        closeDisabled={busy}
        title={
          creating
            ? t('Thêm dịch vụ')
            : cancelling
              ? t('Hủy đơn {0}?', order?.code ?? '')
              : t('Sửa đơn {0}', order?.code ?? '')
        }
        onClose={onClose}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Đóng')}
            </DesktopOverlayClose>
            <Form.Submit
              component={Button}
              intent={cancelling ? 'danger' : 'primary'}
              disabled={locked}
              busyLabel={t('Đang xử lý…')}
            >
              {cancelling
                ? t('Hủy đơn')
                : creating
                  ? serveNow
                    ? t('Phục vụ và tính vào phòng')
                    : t('Tạo đơn')
                  : t('Lưu')}
            </Form.Submit>
          </>
        }
      >
        {creating && (
          <>
            <Text muted>{t('Dịch vụ được tính vào tài khoản của lưu trú này, kể cả khách không có đặt phòng.')}</Text>
            <ChoiceField
              label={t('Loại dịch vụ')}
              value={type}
              disabled={busy}
              onValueChange={(value) => edit(() => setType(value as ServiceOrderType))}
              options={serviceOrderTypeSchema.options.map((value) => ({
                value,
                label: t(itemGroupLabels[value] ?? value),
              }))}
            />
          </>
        )}
        {cancelling ? (
          <Text>
            {order?.cash
              ? t(
                  'Tiền đã nộp lễ tân được giữ trong tài khoản để đối soát hoặc hoàn cho khách. Việc xử lý hàng được ghi riêng.',
                )
              : t('Khoản tính vào phòng được điều chỉnh khi hủy. Chỉ hàng thực nhận lại mới được nhập kho.')}
          </Text>
        ) : (
          <FieldGroup name="items" label={t('Mặt hàng')}>
            <FormSection title={t('Mặt hàng')}>
              {lines.map((line, index) => (
                <XStack key={line.itemId} gap={12} alignItems="flex-end">
                  <Text flex={1} fontSize={14} paddingBottom={12}>
                    {catalog.find((item) => item.id === line.itemId)?.name ??
                      order?.items.find((item) => item.itemId === line.itemId)?.itemName ??
                      line.itemId}
                  </Text>
                  <YStack width={90} gap={4}>
                    <FieldLabel htmlFor={`${fieldId}-${line.itemId}`}>{t('Số lượng')}</FieldLabel>
                    <Input
                      id={`${fieldId}-${line.itemId}`}
                      aria-label={t('Số lượng dòng {0}', index + 1)}
                      inputMode="numeric"
                      value={line.qtyText}
                      disabled={busy}
                      onChangeText={(qtyText) =>
                        edit(() =>
                          setLines((current) =>
                            current.map((item, at) => (at === index ? { ...item, qtyText } : item)),
                          ),
                        )
                      }
                    />
                  </YStack>
                  <Button
                    intent="ghost"
                    iconOnly
                    aria-label={t('Xóa dòng {0}', index + 1)}
                    disabled={busy}
                    onPress={() => edit(() => setLines((current) => current.filter((_, at) => at !== index)))}
                  >
                    <Trash2 size={16} color="$actionTextThemed" />
                  </Button>
                </XStack>
              ))}
              {!!addable.length && (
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
                          ...addable.map((item) => ({
                            value: item.id,
                            label: `${item.name} · ${formatMoney(item.price, intl)}`,
                          })),
                        ]}
                      />
                    </FieldGroup>
                    <Button
                      intent="outline"
                      disabled={busy}
                      onPress={() =>
                        adder.submit(() =>
                          edit(() => {
                            setLines((current) => [...current, { itemId: adding, qtyText: '1' }]);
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
              {catalogState === 'loading' && <Text muted>{t('Đang tải mặt hàng…')}</Text>}
              {catalogState === 'ready' && !catalog.some((item) => item.isActive) && (
                <Text muted>{t('Chưa có mặt hàng đang bán.')}</Text>
              )}
              {lines.length > 0 && !draft.valid && !form.error('items') && (
                <Text fontSize={12} color="$desktopDangerText">
                  {t('Mỗi mặt hàng cần số lượng từ 1.')}
                </Text>
              )}
              <Text fontWeight="600">{t('Tạm tính {0}', formatMoney(draft.total, intl))}</Text>
            </FormSection>
          </FieldGroup>
        )}
        {catalogState === 'error' && (
          <LoadFailedState message={t('Chưa tải được danh mục mặt hàng.')} onRetry={onRetryCatalog} />
        )}
        {(removed.unresolved || (catalogState === 'unavailable' && order?.status === 'SERVED')) && (
          <Text muted>{t('Cần tải đủ danh mục để xác định hàng đã phục vụ trước khi thay đổi đơn.')}</Text>
        )}
        <StockDispositionFields
          items={removed.items}
          draft={stock}
          busy={busy}
          onChange={(value) => edit(() => setStock(value))}
        />
        {(cancelling || removed.items.length > 0) && (
          <FormField
            label={cancelling ? t('Lý do hủy') : t('Lý do xử lý hàng')}
            name="reason"
            required
            multiline
            disabled={busy}
            initialValue={reason}
            onChange={(value) => edit(() => setReason(value))}
          />
        )}
        {!cancelling && (
          <FormField
            label={t('Ghi chú')}
            name="note"
            multiline
            disabled={busy}
            initialValue={note}
            onChange={(value) => edit(() => setNote(value))}
          />
        )}
        {creating && (
          <XStack gap={8} alignItems="center">
            <Checkbox
              id={`${fieldId}-serve`}
              checked={serveNow}
              disabled={busy}
              onCheckedChange={(value) => edit(() => setServeNow(value === true))}
            />
            <Label
              htmlFor={`${fieldId}-serve`}
              fontSize={13}
              paddingVertical={8}
              cursor={busy ? 'not-allowed' : 'pointer'}
            >
              {t('Phục vụ ngay và tính vào phòng')}
            </Label>
          </XStack>
        )}
        {(create.error || update.error) && (
          <ToastNotice tone="error" eventKey={create.error ?? update.error}>
            {message(requestError(create.error ?? update.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}

/** Pure presentation; stock quantities and conservation are parsed by the shared action feature. */
function StockDispositionFields({
  items,
  draft,
  busy,
  onChange,
}: {
  items: readonly RemovedOrderGood[];
  draft: StockDispositionDraft;
  busy: boolean;
  onChange: (value: StockDispositionDraft) => void;
}) {
  const { t } = useConsoleText();
  if (!items.length) return null;
  return (
    <FieldGroup name="stock" label={t('Hàng đã phục vụ được xử lý thế nào?')}>
      <FormSection title={t('Hàng đã phục vụ được xử lý thế nào?')}>
        <Text fontSize={13} muted>
          {t(
            'Chỉ hàng thực nhận lại, còn sử dụng được mới tăng tồn kho. Hàng đã dùng hoặc hao hụt không nhập lại kho.',
          )}
        </Text>
        {items.map((item) => (
          <YStack key={item.itemId} gap={8}>
            <Text fontWeight="600">
              {item.name} · {t('Số lượng giảm: {0}', item.qty)}
            </Text>
            <XStack gap={12} flexWrap="wrap">
              {(
                [
                  ['returnedQty', 'Thực trả kho'],
                  ['consumedQty', 'Đã dùng / không thu hồi'],
                  ['wastedQty', 'Hao hụt / hỏng'],
                ] as const
              ).map(([key, label]) => (
                <YStack key={key} flexBasis={140} flexGrow={1} gap={4}>
                  <Text fontSize={13}>{t(label)}</Text>
                  <Input
                    aria-label={`${item.name} — ${t(label)}`}
                    value={draft[item.itemId]?.[key] ?? ''}
                    disabled={busy}
                    inputMode="numeric"
                    onChangeText={(value) =>
                      onChange({
                        ...draft,
                        [item.itemId]: {
                          returnedQty: '',
                          consumedQty: '',
                          wastedQty: '',
                          ...draft[item.itemId],
                          [key]: value,
                        },
                      })
                    }
                  />
                </YStack>
              ))}
            </XStack>
          </YStack>
        ))}
        <Text fontSize={12} muted>
          {t('Nhập cả ba số, dùng 0 nếu không có. Tổng phải bằng số lượng giảm.')}
        </Text>
      </FormSection>
    </FieldGroup>
  );
}
