import { useId, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Checkbox,
  FieldGroup,
  FormScope,
  type FocusableControl,
  Form,
  FormField,
  FieldLabel,
  FormSection,
  Input,
  Label,
  Text,
  XStack,
  YStack,
  Plus,
  Trash2,
  useForm,
} from '@di/ui';
import { DesktopOverlayClose, useDraftChanges, ChoiceField, DesktopOverlay, SelectField } from '@di/ui/desktop.web';
import { formatMoney, translateFieldErrors } from '@repo/shared/lib';
import { bookingListQueryOptions, bookingQueryOptions } from '@repo/entities/booking';
import { managedReservationCollectionQueryOptions, managedReservationGuestLabel } from '@repo/entities/reservation';
import type { CatalogItem } from '@repo/entities/inventory';
import {
  orderPaymentMethodSchema,
  serviceOrderPreviewQueryOptions,
  serviceOrderTypeSchema,
  type OrderPaymentMethod,
  type ServiceOrderType,
} from '@repo/entities/service-order';
import {
  createServiceOrderMutationOptions,
  serviceOrderDraft,
  serviceOrderFieldErrors,
  type CreateServiceOrderDependencies,
} from '@repo/features/create-service-order';
import { itemGroupLabels, newIdempotencyKey, paymentMethodLabels, requestError } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';

type Charge = 'RESERVATION' | 'BOOKING' | 'WALK_IN';

/**
 * New service order: a real in-house reservation selects its folio; legacy booking selection and paid POS remain distinct.
 * Serving at once moves stock and charges or takes the payment, so one idempotency key covers the retries of one
 * unchanged form and any edit starts a new one.
 */
export function ServiceOrderCreator({
  deps,
  catalog,
  catalogState,
  canChargeBooking,
  canChargeReservation = false,
  onClose,
}: {
  deps: CreateServiceOrderDependencies;
  /** Active catalog items of the hotel. */
  catalog: readonly CatalogItem[];
  catalogState: 'loading' | 'error' | 'ready';
  /** Listing in-house bookings needs `booking.booking.read`; without it only walk-in orders are placed. */
  canChargeBooking: boolean;
  canChargeReservation?: boolean;
  onClose: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const quantityFieldId = useId();
  const create = useMutation(createServiceOrderMutationOptions(deps));
  const [charge, setCharge] = useState<Charge>(
    canChargeReservation ? 'RESERVATION' : canChargeBooking ? 'BOOKING' : 'WALK_IN',
  );
  const inHouse = useQuery({
    ...bookingListQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, {
      status: 'CHECKED_IN',
      size: 100,
    }),
    enabled: canChargeBooking && charge === 'BOOKING',
  });
  const reservations = useQuery({
    ...managedReservationCollectionQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, {
      inHouse: true,
    }),
    enabled: canChargeReservation && charge === 'RESERVATION',
  });
  const [reservationId, setReservationId] = useState('');
  const [bookingId, setBookingId] = useState('');
  const booked = useQuery({
    ...bookingQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, bookingId),
    enabled: charge === 'BOOKING' && !!bookingId,
  });
  // A booking of several rooms charges one of them, so the order reaches that room's bill.
  const severalRooms = charge === 'BOOKING' && !!bookingId && (booked.data?.rooms.length ?? 0) > 1;
  const [bookedRoomId, setBookedRoomId] = useState('');
  const [type, setType] = useState<ServiceOrderType>('FNB');
  const [customerName, setCustomerName] = useState('');
  const [note, setNote] = useState('');
  const [serveNow, setServeNow] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<OrderPaymentMethod>('CASH');
  const [lines, setLines] = useState<{ itemId: string; qtyText: string }[]>([]);
  const [adding, setAdding] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const draft = serviceOrderDraft(lines, catalog);
  // A sale paid on the spot shows what it collects, VAT added; the amount leaves the button while it is recomputed.
  const preview = useQuery({
    ...serviceOrderPreviewQueryOptions(deps, draft.items),
    enabled: charge === 'WALK_IN' && serveNow && draft.valid,
  });
  const busy = create.isPending;
  // Adding a line needs an item; a press without one says so under the picker instead of being locked.
  const addSelect = useRef<FocusableControl>(null);
  const adder = useForm({ errors: adding ? {} : { adding: t('Chọn mặt hàng cần thêm.') }, order: ['adding'], busy });
  const edit = (apply: () => void) => {
    create.reset();
    setIdempotencyKey(newIdempotencyKey());
    apply();
  };
  const name = (itemId: string) => catalog.find((item) => item.id === itemId)?.name ?? itemId;
  const addable = catalog.filter((item) => !lines.some((line) => line.itemId === item.id));
  const form = useForm({
    errors: translateFieldErrors(
      serviceOrderFieldErrors({
        items: draft.items,
        itemsValid: draft.valid,
        customerName,
        note,
        target:
          charge === 'BOOKING'
            ? !bookingId
              ? 'booking'
              : severalRooms && !bookedRoomId
                ? 'reservation'
                : null
            : charge === 'RESERVATION' &&
                reservations.isSuccess &&
                !reservations.data.some((stay) => stay.id === reservationId && stay.status === 'IN_HOUSE')
              ? 'reservation'
              : null,
      }),
      message,
    ),
    order: ['target', 'items', 'customerName', 'note'],
    busy,
  });
  // The in-house stays still loading or failed to load: nothing to choose yet, and the body says why.
  const waiting =
    (charge === 'RESERVATION' && !reservations.isSuccess) || (charge === 'BOOKING' && !!bookingId && !booked.isSuccess);
  const submit = () =>
    create.mutate(
      {
        ...(charge === 'RESERVATION'
          ? { charge, reservationId }
          : severalRooms
            ? { charge: 'RESERVATION' as const, reservationId: bookedRoomId, bookingId }
            : charge === 'BOOKING'
              ? { charge, bookingId }
              : { charge, ...(serveNow ? { paymentMethod } : {}) }),
        type,
        customerName,
        note,
        serveNow,
        ...(serveNow ? { idempotencyKey } : {}),
        items: draft.items,
      },
      { onSuccess: onClose },
    );
  const total = formatMoney(draft.total, intl);
  const dirty = useDraftChanges({
    charge,
    bookingId,
    bookedRoomId,
    reservationId,
    type,
    customerName,
    note,
    serveNow,
    paymentMethod,
    lines,
  });
  return (
    <Form form={form} onSubmit={submit}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={t('Tạo đơn dịch vụ')}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} disabled={waiting} busyLabel={t('Đang xử lý…')}>
              {!serveNow
                ? t('Tạo đơn')
                : charge === 'WALK_IN'
                  ? preview.data
                    ? t('Phục vụ và thu {0}', formatMoney(preview.data.guestTotal, intl))
                    : t('Phục vụ và thu tiền ngay')
                  : t('Phục vụ và tính vào phòng')}
            </Form.Submit>
          </>
        }
      >
        <ChoiceField
          label={t('Tính tiền')}
          required
          value={charge}
          disabled={busy || (!canChargeBooking && !canChargeReservation)}
          onValueChange={(value) => edit(() => setCharge(value as Charge))}
          options={[
            ...(canChargeReservation ? [{ value: 'RESERVATION', label: t('Tính vào phòng đang ở') }] : []),
            ...(canChargeBooking ? [{ value: 'BOOKING', label: t('Đặt phòng đang ở') }] : []),
            { value: 'WALK_IN', label: t('Khách vãng lai trả ngay') },
          ]}
        />
        {charge === 'RESERVATION' && (
          <YStack gap={8}>
            <ChoiceField
              label={t('Lưu trú')}
              name="target"
              required
              value={reservationId}
              disabled={busy || !reservations.isSuccess}
              onValueChange={(value) => edit(() => setReservationId(value))}
              options={[
                {
                  value: '',
                  label: reservations.isPending
                    ? t('Đang tải danh sách khách đang ở…')
                    : reservations.data?.length
                      ? t('Chọn phòng đang ở')
                      : t('Không có khách đang ở'),
                },
                ...(reservations.data ?? []).map((stay) => {
                  const guest = managedReservationGuestLabel(stay).name;
                  return {
                    value: stay.id,
                    label: [t('Phòng {0}', stay.roomCode), stay.code, guest].filter(Boolean).join(' · '),
                  };
                }),
              ]}
            />
            {reservations.isError && (
              <>
                <ToastNotice
                  tone="error"
                  eventKey={reservations.error}
                  action={{ label: t('Thử lại'), onPress: () => void reservations.refetch() }}
                >
                  {message(requestError(reservations.error))}
                </ToastNotice>
                <LoadFailedState
                  message={t('Chưa tải được danh sách khách đang ở.')}
                  onRetry={() => void reservations.refetch()}
                />
              </>
            )}
          </YStack>
        )}
        {charge === 'BOOKING' && (
          <YStack gap={8}>
            <ChoiceField
              label={t('Đặt phòng đang ở')}
              name={severalRooms ? undefined : 'target'}
              required
              value={bookingId}
              disabled={busy || !inHouse.isSuccess}
              onValueChange={(value) =>
                edit(() => {
                  setBookingId(value);
                  setBookedRoomId('');
                })
              }
              options={[
                {
                  value: '',
                  label: inHouse.isPending
                    ? t('Đang tải đặt phòng…')
                    : inHouse.data?.items.length
                      ? t('Chọn đặt phòng')
                      : t('Không có khách đang ở'),
                },
                ...(inHouse.data?.items ?? []).map((booking) => ({
                  value: booking.id,
                  label: booking.bookerName ? `${booking.code} · ${booking.bookerName}` : booking.code,
                })),
              ]}
            />
            {severalRooms && (
              <ChoiceField
                label={t('Phòng tính tiền')}
                name="target"
                required
                value={bookedRoomId}
                disabled={busy}
                onValueChange={(value) => edit(() => setBookedRoomId(value))}
                options={[
                  { value: '', label: t('Chọn phòng đang ở') },
                  ...(booked.data?.rooms ?? []).flatMap((room) =>
                    room.reservationId && room.status === 'IN_HOUSE'
                      ? [{ value: room.reservationId, label: t('Phòng {0}', room.roomCode ?? '—') }]
                      : [],
                  ),
                ]}
              />
            )}
            {booked.isError && (
              <LoadFailedState message={t('Chưa tải được đặt phòng.')} onRetry={() => void booked.refetch()} />
            )}
            {inHouse.isError && (
              <>
                <ToastNotice
                  tone="error"
                  action={{ label: t('Thử lại'), onPress: () => void inHouse.refetch() }}
                  eventKey={inHouse.error}
                >
                  {t('Không tải được danh sách khách đang ở.')}
                </ToastNotice>
                <LoadFailedState
                  message={t('Chưa tải được danh sách khách đang ở.')}
                  onRetry={() => void inHouse.refetch()}
                />
              </>
            )}
          </YStack>
        )}
        <ChoiceField
          label={t('Loại dịch vụ')}
          required
          value={type}
          disabled={busy}
          onValueChange={(value) => edit(() => setType(value as ServiceOrderType))}
          options={serviceOrderTypeSchema.options.map((value) => ({
            value,
            label: t(itemGroupLabels[value] ?? value),
          }))}
        />
        <FormField
          appearance="comfortable"
          disabled={busy}
          label={t('Tên khách (không bắt buộc)')}
          name="customerName"
          initialValue={customerName}
          onChange={(value) => edit(() => setCustomerName(value))}
        />
        <FieldGroup name="items" label={t('Mặt hàng')}>
          <FormSection title={t('Mặt hàng')}>
            {lines.map((line, index) => (
              <XStack key={line.itemId} gap={8} alignItems="flex-end">
                <Text flex={1} fontSize={14} numberOfLines={1} paddingBottom={12}>
                  {name(line.itemId)}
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
                  disabled={busy}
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
            {catalogState === 'error' && (
              <ToastNotice tone="error">{t('Không tải được danh sách mặt hàng.')}</ToastNotice>
            )}
            {catalogState === 'ready' && catalog.length === 0 && <Text muted>{t('Chưa có mặt hàng đang bán.')}</Text>}
            {lines.length > 0 && !draft.valid && !form.error('items') && (
              <Text fontSize={12} color="$desktopDangerText">
                {t('Mỗi mặt hàng cần số lượng từ 1.')}
              </Text>
            )}
            <Text fontSize={14} fontWeight="600">
              {t('Tạm tính {0}', total)}
            </Text>
          </FormSection>
        </FieldGroup>
        <XStack gap={8} alignItems="center">
          <Checkbox
            id="service-order-serve-now"
            checked={serveNow}
            disabled={busy}
            onCheckedChange={(value) => edit(() => setServeNow(value === true))}
          />
          <Label
            htmlFor="service-order-serve-now"
            fontSize={13}
            paddingVertical={8}
            cursor={busy ? 'not-allowed' : 'pointer'}
          >
            {charge === 'WALK_IN' ? t('Phục vụ và thu tiền ngay') : t('Phục vụ ngay và tính vào phòng')}
          </Label>
        </XStack>
        {charge === 'WALK_IN' && serveNow && (
          <ChoiceField
            label={t('Phương thức')}
            required
            hint={t('Khách vãng lai thanh toán ngay khi được phục vụ; khoản thu được ghi vào sổ quỹ.')}
            value={paymentMethod}
            disabled={busy}
            onValueChange={(value) => edit(() => setPaymentMethod(value as OrderPaymentMethod))}
            options={orderPaymentMethodSchema.options.map((value) => ({
              value,
              label: t(paymentMethodLabels[value] ?? value),
            }))}
          />
        )}
        <FormField
          appearance="comfortable"
          multiline
          disabled={busy}
          label={t('Ghi chú')}
          name="note"
          initialValue={note}
          onChange={(value) => edit(() => setNote(value))}
        />
        {create.error && (
          <ToastNotice tone="error" eventKey={create.error}>
            {message(requestError(create.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
