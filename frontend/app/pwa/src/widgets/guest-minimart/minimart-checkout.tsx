import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  MobileSubHeader,
  Button,
  Card,
  ChevronRight,
  ContentActionCard,
  FieldGroup,
  FormScope,
  Input,
  Label,
  SelectionCard,
  Text,
  ToastNotice,
  Trash2,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { PagedText } from '@di/ui/paged-text.web';
import { ServiceStateIllustration } from '@di/ui/service-state.web';
import { apiErrorCode } from '@repo/shared/api';
import { translateFieldErrors } from '@repo/shared/lib';
import {
  guestItemLimit,
  guestMinimartKeys,
  guestOrderPreviewQueryOptions,
  type GuestItem,
  type GuestOrderSettlement,
} from '@repo/entities/guest-minimart';
import {
  guestCartIssues,
  guestOrderIntentError,
  placeGuestOrderFieldErrors,
  placeGuestOrderFieldOrder,
  type GuestCart,
  type GuestOrderSubmissionState,
} from '@repo/features/place-guest-order';
import { describeRequestError, formatPrice, useGuestText } from '@/shared/lib';
import { useElementSize, useGuestViewport } from '@/shared/platform';
import { settlementLabel } from './labels';
import { QuantityStepper } from './quantity-stepper';
import { MinimartPagination, useMinimartPage } from './minimart-pagination';
import type { GuestMinimartDependencies } from './types';

/** Review the unsent cart with its authoritative current quote; edits remain local until confirmation. */
export function MinimartCheckout({
  dependencies: d,
  catalog,
  knownItems,
  selection,
  cart,
  onCartChange,
  onBack,
  state,
  form,
  onFormChange,
  active = true,
}: {
  dependencies: GuestMinimartDependencies;
  catalog: readonly GuestItem[];
  knownItems: ReadonlyMap<string, GuestItem>;
  selection: GuestCart;
  cart: GuestCart;
  onCartChange(cart: GuestCart): void;
  onBack(): void;
  state: GuestOrderSubmissionState;
  form: { settlement: GuestOrderSettlement | null; note: string };
  onFormChange(form: { settlement: GuestOrderSettlement | null; note: string }): void;
  active?: boolean;
}) {
  const { t, locale, message } = useGuestText();
  const slot = useElementSize();
  const rowsNode = useRef<HTMLDivElement | null>(null);
  const [rowHeight, setRowHeight] = useState(112);
  const viewport = useGuestViewport();
  const [editor, setEditor] = useState<'payment' | 'issues' | string | null>(null);
  const [priceReviewRequired, setPriceReviewRequired] = useState(false);
  const entries = Object.entries(cart).filter(([, qty]) => qty > 0);
  const issues = guestCartIssues(cart, catalog, selection);
  // Confirming checks the cart first, then the payment; a changed cart focuses the notice that opens its review.
  const cartNotice = useRef<ComponentRef<typeof ContentActionCard>>(null);
  const noteInput = useRef<ComponentRef<typeof Input>>(null);
  const confirm = useForm({
    errors: translateFieldErrors(
      placeGuestOrderFieldErrors({
        error: guestOrderIntentError({
          settlement: form.settlement ?? undefined,
          note: form.note,
          items: entries.map(([itemId, qty]) => ({ itemId, qty })),
        }),
        cartChanged: issues.length > 0,
        priceReviewRequired,
      }),
      message,
    ),
    order: placeGuestOrderFieldOrder,
    busy: state.pending,
  });
  const quote = useQuery({
    ...guestOrderPreviewQueryOptions(
      d,
      entries.map(([itemId, qty]) => ({ itemId, qty })),
    ),
    enabled: entries.length > 0 && issues.length === 0,
  });
  const quoteError = quote.error ? describeRequestError(quote.error) : null;
  const error = state.error ? describeRequestError(state.error) : null;
  const capacity = Math.max(1, Math.floor((slot.height + 8) / (rowHeight + 8)));
  const pages = Math.ceil(entries.length / capacity);
  const window = useMinimartPage(pages);
  const visible = entries.slice(window.page * capacity, (window.page + 1) * capacity);
  const reading = editor && !['payment', 'issues'].includes(editor) ? entries.find(([id]) => id === editor) : null;
  const readingItem = reading ? (catalog.find((item) => item.id === reading[0]) ?? knownItems.get(reading[0])) : null;
  const adjustment = quote.data
    ? quote.data.total - quote.data.items.reduce((sum, item) => sum + item.lineTotal, 0)
    : 0;
  useLayoutEffect(() => {
    const rows = Array.from(rowsNode.current?.children ?? []).filter(
      (node): node is HTMLElement => node instanceof HTMLElement,
    );
    const measure = () => {
      const heights = rows.map((node) => node.getBoundingClientRect().height).filter((height) => height > 0);
      if (heights.length) setRowHeight(Math.ceil(Math.max(...heights)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    rows.forEach((row) => observer.observe(row));
    return () => observer.disconnect();
  }, [visible, locale]);
  useEffect(() => {
    if (apiErrorCode(state.error) !== 'INVENTORY_ORDER_PRICE_CHANGED') return;
    setPriceReviewRequired(true);
    void quote.refetch();
  }, [state.error, quote.refetch]);
  useEffect(() => {
    if (apiErrorCode(quote.error) === 'INVENTORY_ORDER_STOCK_SHORT')
      void d.queryClient.invalidateQueries({ queryKey: guestMinimartKeys.items(d.sessionScope, d.accommodationId) });
  }, [quote.error, d]);
  const adjust = (id: string, delta: number) => {
    const current = catalog.find((item) => item.id === id);
    const qty = Math.max(0, (cart[id] ?? 0) + delta);
    if (delta > 0 && (!current || qty + (selection[id] ?? 0) > guestItemLimit(current))) return;
    const next = Object.fromEntries(Object.entries(cart).filter(([key]) => key !== id));
    if (qty) next[id] = qty;
    onCartChange(next);
  };
  const issueText = issues
    .map((issue) =>
      issue.kind === 'limit'
        ? t('Một giỏ hàng có tối đa 100 loại sản phẩm.')
        : issue.kind === 'unavailable'
          ? t(
              '{0} không còn được bán. Hãy xóa món này khỏi giỏ.',
              knownItems.get(issue.itemId ?? '')?.name ?? t('Mặt hàng'),
            )
          : t(
              '{0} chỉ còn {1}; giỏ và lựa chọn đang có {2}.',
              knownItems.get(issue.itemId ?? '')?.name ?? t('Mặt hàng'),
              issue.available ?? 0,
              issue.requested,
            ),
    )
    .join('\n\n');
  return (
    <FormScope form={confirm}>
      <YStack flex={1} minHeight={0} gap={8}>
        <MobileSubHeader
          presentation="guest"
          headingLevel={1}
          title={t('Giỏ hàng')}
          backLabel={t('Quay lại cửa hàng')}
          busy={state.pending}
          onBack={onBack}
          action={
            <YStack backgroundColor="$subtle" paddingHorizontal={10} paddingVertical={4} borderRadius="$radius.button">
              <Text variant="caption" color="$actionTextThemed" fontWeight="600">
                {t('Chưa gửi')}
              </Text>
            </YStack>
          }
        />
        {!entries.length ? (
          <YStack gap={8} alignItems="center">
            <ServiceStateIllustration kind="cart" compact />
            <Text fontWeight="600">{t('Giỏ hàng đang trống')}</Text>
            <Button intent="outline" onPress={onBack}>
              {t('Chọn món')}
            </Button>
          </YStack>
        ) : (
          // The scroller: with the keyboard open or on a short phone the checkout scrolls instead of collapsing.
          <YStack
            data-testid="minimart-checkout-body"
            flex={1}
            minHeight={0}
            gap={8}
            style={{ overflowY: 'auto', overscrollBehavior: 'contain' }}
          >
            {issues.length > 0 && (
              <FieldGroup name="cart" label={t('Xem và điều chỉnh')} control={cartNotice} flexShrink={0}>
                <ContentActionCard
                  ref={cartNotice}
                  accessibilityLabel={t('Xem và điều chỉnh')}
                  testID="minimart-cart-issues"
                  onPress={() => setEditor('issues')}
                >
                  <Text color="$actionDangerTextThemed">
                    {t('Một số món đã thay đổi. Hãy điều chỉnh trước khi đặt hàng.')}
                  </Text>
                </ContentActionCard>
              </FieldGroup>
            )}
            <div
              ref={(node) => {
                rowsNode.current = node;
                slot.ref(node);
              }}
              style={{ display: 'flex', flexDirection: 'column', flex: '1 1 0px', minHeight: rowHeight, gap: 8 }}
            >
              {visible.map(([id, qty]) => {
                const current = catalog.find((item) => item.id === id);
                const item = current ?? knownItems.get(id);
                const amount = quote.data?.items.find((line) => line.itemId === id)?.lineTotal;
                return (
                  <Card key={id} data-testid={`cart-line-${id}`} padding={12} flexShrink={0}>
                    <XStack gap={8} alignItems="center">
                      <YStack flex={1} minWidth={0}>
                        <ContentActionCard
                          appearance="plain"
                          accessibilityLabel={t('Xem đầy đủ {0}', item?.name ?? t('Mặt hàng'))}
                          onPress={() => setEditor(id)}
                        >
                          <YStack flex={1} minWidth={0} gap={2}>
                            <Text fontWeight="700" numberOfLines={2} textAlign="left">
                              {item?.name ?? t('Sản phẩm không còn được bán')}
                            </Text>
                            <Text
                              fontWeight="600"
                              color="$actionTextThemed"
                              textAlign="left"
                              style={{ overflowWrap: 'anywhere' }}
                            >
                              {amount === undefined ? t('Đang tính giá…') : formatPrice(amount, locale)}
                            </Text>
                          </YStack>
                        </ContentActionCard>
                      </YStack>
                      <YStack width={124} flexShrink={0} alignItems="flex-end">
                        {!current ? (
                          <Button
                            iconOnly
                            icon={Trash2}
                            intent="ghost"
                            aria-label={t('Xóa {0}', item?.name ?? t('Mặt hàng'))}
                            disabled={state.pending}
                            onPress={() => onCartChange(Object.fromEntries(entries.filter(([key]) => key !== id)))}
                          />
                        ) : qty >= 1000 ? (
                          <Button
                            intent="secondary"
                            aria-label={t('Số lượng {0}', qty)}
                            disabled={state.pending}
                            onPress={() => setEditor(id)}
                          >
                            {qty}
                          </Button>
                        ) : (
                          <QuantityStepper
                            name={current.name}
                            qty={qty}
                            canAdd={qty + (selection[id] ?? 0) < guestItemLimit(current)}
                            disabled={state.pending}
                            onChange={(delta) => adjust(id, delta)}
                          />
                        )}
                      </YStack>
                    </XStack>
                  </Card>
                );
              })}
            </div>
            <MinimartPagination page={window.page} total={pages} onPrevious={window.previous} onNext={window.next} />
            <YStack flexShrink={0} backgroundColor="$subtle" borderRadius="$radius.surface" padding={8} gap={8}>
              <FieldGroup name="settlement" label={t('Cách thanh toán')} flexShrink={0}>
                <Card padding={8}>
                  <ContentActionCard
                    appearance="plain"
                    accessibilityLabel={t('Cách thanh toán')}
                    disabled={state.pending}
                    onPress={() => setEditor('payment')}
                  >
                    <YStack flex={1} minWidth={0} gap={2}>
                      <XStack alignItems="center" gap={4}>
                        <Text variant="caption" muted flex={1} minWidth={0} numberOfLines={1}>
                          {t('Cách thanh toán')}
                        </Text>
                        <ChevronRight size={14} color="$actionTextThemed" aria-hidden />
                      </XStack>
                      <Text numberOfLines={2} fontWeight="600" color="$actionTextThemed">
                        {form.settlement ? t(settlementLabel(form.settlement)) : t('Chọn cách thanh toán')}
                      </Text>
                    </YStack>
                  </ContentActionCard>
                </Card>
              </FieldGroup>
              <FieldGroup control={noteInput} name="note" label={t('Ghi chú (không bắt buộc)')} flexShrink={0}>
                <YStack gap={4}>
                  <XStack justifyContent="space-between" alignItems="center" gap={8}>
                    <Label htmlFor="minimart-note">{t('Ghi chú (không bắt buộc)')}</Label>
                    <Text variant="caption" muted>
                      {form.note.length}/500
                    </Text>
                  </XStack>
                  <Input
                    ref={noteInput}
                    id="minimart-note"
                    render="textarea"
                    style={{ resize: 'none' }}
                    rows={2}
                    minHeight={64}
                    height="auto"
                    aria-invalid={Boolean(confirm.error('note'))}
                    borderColor={confirm.error('note') ? '$desktopDestructiveAction' : '$borderColor'}
                    maxLength={500}
                    value={form.note}
                    disabled={state.pending}
                    onChangeText={(note) => onFormChange({ ...form, note })}
                    placeholder={t('Ví dụ: Ít đá, giao sau 20 giờ.')}
                  />
                </YStack>
              </FieldGroup>
              <YStack flexShrink={0} gap={2} paddingHorizontal={4}>
                {adjustment !== 0 && (
                  <XStack justifyContent="space-between" gap={8}>
                    <Text variant="caption" muted>
                      {t('Điều chỉnh làm tròn thuế')}
                    </Text>
                    <Text variant="caption" muted>
                      {formatPrice(adjustment, locale)}
                    </Text>
                  </XStack>
                )}
                <XStack justifyContent="space-between" alignItems="center" gap={8}>
                  <Text fontWeight="600" flexShrink={0}>
                    {t('Tổng cộng')}
                  </Text>
                  <Text
                    fontWeight="700"
                    fontSize={22}
                    lineHeight={28}
                    color="$actionTextThemed"
                    textAlign="right"
                    flex={1}
                    minWidth={0}
                    style={{ overflowWrap: 'anywhere' }}
                  >
                    {quote.isFetching || !quote.data ? t('Đang tính giá…') : formatPrice(quote.data.total, locale)}
                  </Text>
                </XStack>
                <Text variant="caption" muted>
                  {t('Giá đã gồm VAT.')}
                </Text>
                {quote.isError && (
                  <XStack gap={8} alignItems="center">
                    <Text flex={1} variant="caption" color="$actionDangerTextThemed">
                      {quoteError ? message(quoteError) : t('Chưa tính được giá. Vui lòng thử lại.')}
                    </Text>
                    <Button intent="ghost" onPress={() => void quote.refetch()}>
                      {t('Thử lại')}
                    </Button>
                  </XStack>
                )}
                {priceReviewRequired && (
                  <Text variant="caption" color="$actionDangerTextThemed">
                    {t('Giá đã thay đổi. Kiểm tra tổng mới trước khi xác nhận.')}
                  </Text>
                )}
              </YStack>
              <Button
                // A cart to correct stays pressable; a quote being refreshed or unavailable cannot be confirmed yet.
                disabled={state.pending || (issues.length === 0 && (quote.isFetching || quote.isError || !quote.data))}
                onPress={() => {
                  if (priceReviewRequired && issues.length === 0) {
                    setPriceReviewRequired(false);
                    return;
                  }
                  confirm.submit(() => {
                    if (form.settlement && quote.data)
                      void d.submission
                        .submit({
                          settlement: form.settlement,
                          note: form.note,
                          items: entries.map(([itemId, qty]) => ({ itemId, qty })),
                          expectedTotal: quote.data.total,
                        })
                        .catch(() => undefined);
                  });
                }}
              >
                {state.pending ? t('Đang đặt…') : priceReviewRequired ? t('Đã xem giá mới') : t('Xác nhận mua')}
              </Button>
            </YStack>
          </YStack>
        )}
        {active && state.error && (
          <ToastNotice eventKey={state.error}>
            {error ? message(error) : t('Chưa đặt được đơn. Vui lòng thử lại.')}
          </ToastNotice>
        )}
        {active && editor === 'payment' && (
          <ContentDialog
            title={t('Cách thanh toán')}
            closeLabel={t('Đóng')}
            closePlacement="header"
            onClose={() => setEditor(null)}
          >
            <YStack gap={12}>
              {(['CASH', 'ROOM'] as const).map((value) => (
                <SelectionCard
                  key={value}
                  label={t(settlementLabel(value))}
                  selected={form.settlement === value}
                  disabled={state.pending}
                  onSelect={() => {
                    onFormChange({ ...form, settlement: value });
                    setEditor(null);
                  }}
                />
              ))}
            </YStack>
          </ContentDialog>
        )}
        {active && editor === 'issues' && (
          <ContentDialog
            title={t('Giỏ hàng cần điều chỉnh')}
            closeLabel={t('Đóng')}
            closePlacement="header"
            onClose={() => setEditor(null)}
          >
            <YStack height={Math.max(96, Math.min(280, (viewport.height || 568) - 240))}>
              <PagedText text={issueText} previousLabel={t('Trang trước')} nextLabel={t('Trang sau')} />
            </YStack>
          </ContentDialog>
        )}
        {active && reading && (
          <ContentDialog
            title={t('Thông tin sản phẩm')}
            closeLabel={t('Đóng')}
            closePlacement="header"
            onClose={() => setEditor(null)}
          >
            <YStack height={Math.max(96, Math.min(280, (viewport.height || 568) - 300))}>
              <PagedText
                text={[
                  readingItem?.name ?? t('Sản phẩm không còn được bán'),
                  readingItem ? `${formatPrice(readingItem.price, locale)} / ${readingItem.unit}` : '',
                  t('Số lượng {0}', reading[1]),
                ]
                  .filter(Boolean)
                  .join('\n\n')}
                previousLabel={t('Trang trước')}
                nextLabel={t('Trang sau')}
              />
            </YStack>
            <QuantityStepper
              name={readingItem?.name ?? t('Mặt hàng')}
              qty={reading[1]}
              canAdd={Boolean(
                catalog.some((item) => item.id === reading[0]) &&
                readingItem &&
                reading[1] + (selection[reading[0]] ?? 0) < guestItemLimit(readingItem),
              )}
              disabled={state.pending}
              onChange={(delta) => adjust(reading[0], delta)}
            />
          </ContentDialog>
        )}
      </YStack>
    </FormScope>
  );
}
