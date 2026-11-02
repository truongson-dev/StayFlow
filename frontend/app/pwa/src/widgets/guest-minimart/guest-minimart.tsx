import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, ShoppingCart, Text, XStack, YStack } from '@di/ui';
import { CartTransfer, type CartTransferFlight } from '@di/ui/cart-transfer.web';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { apiErrorCode } from '@repo/shared/api';
import {
  guestItemCollectionQueryOptions,
  guestMinimartKeys,
  guestOrderPreviewQueryOptions,
  type GuestItem,
  type GuestItemGroup,
  type GuestOrderSettlement,
} from '@repo/entities/guest-minimart';
import { guestCartIssues, mergeGuestSelection, type GuestCart } from '@repo/features/place-guest-order';
import { useElementSize } from '@/shared/platform';
import { describeRequestError, formatPrice, useGuestText } from '@/shared/lib';
import { MinimartCatalog } from './minimart-catalog';
import { MinimartCheckout } from './minimart-checkout';
import { OrderRecovery } from './order-recovery';
import type { GuestMinimartDependencies } from './types';

/** Selection is temporary; only the explicit transfer commits it into the unsent cart. */
export function GuestMinimart({
  dependencies: d,
  cart,
  onCartChange,
  onPending,
  onViewServices,
  active = true,
}: {
  dependencies: GuestMinimartDependencies;
  cart: GuestCart;
  onCartChange(cart: GuestCart): void;
  onPending(pending: boolean): void;
  onViewServices(): void;
  active?: boolean;
}) {
  const { t, locale, message } = useGuestText();
  const submission = d.submission;
  const state = useSyncExternalStore(submission.subscribe, submission.getState, submission.getState);
  const frame = useElementSize();
  const [view, setView] = useState<'shop' | 'cart'>('shop');
  const [selection, setSelection] = useState<GuestCart>({});
  const [filters, setFilters] = useState<{ query: string; group: GuestItemGroup | null; page: number }>({
    query: '',
    group: null,
    page: 0,
  });
  const [form, setForm] = useState<{ settlement: GuestOrderSettlement | null; note: string }>({
    settlement: null,
    note: '',
  });
  const [feedback, setFeedback] = useState<{ id: string; count: number } | null>(null);
  const [dismissedQuoteError, setDismissedQuoteError] = useState<unknown>(null);
  const [flight, setFlight] = useState<CartTransferFlight | null>(null);
  const flightNumber = useRef(0);
  const transferOrigin = useRef<HTMLDivElement>(null);
  const cartTarget = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active) {
      setFeedback(null);
      setFlight(null);
    }
  }, [active]);
  // Each time the shop is shown the order's case is opened, or the open one is kept.
  useEffect(() => {
    if (active) d.process.shown();
  }, [active, d.process]);
  const knownItems = useRef(new Map<string, GuestItem>());
  const items = useQuery(guestItemCollectionQueryOptions(d));
  useEffect(() => {
    for (const item of items.data ?? []) knownItems.current.set(item.id, item);
  }, [items.data]);
  useEffect(() => {
    void submission.restore().catch(() => undefined);
  }, [submission]);
  useEffect(() => {
    onPending(state.pending);
  }, [onPending, state.pending]);
  useEffect(() => {
    if (!state.input || state.pending) return;
    setForm({ settlement: state.input.settlement, note: state.input.note ?? '' });
    onCartChange(Object.fromEntries(state.input.items.map((item) => [item.itemId, item.qty])));
    setView('cart');
  }, [state.input, state.pending, onCartChange]);
  useEffect(() => {
    if (!state.order || state.pending || state.input || state.storageUnavailable) return;
    d.completeCase();
    onCartChange({});
    setSelection({});
    setForm({ settlement: null, note: '' });
    setView('shop');
    submission.acknowledge();
    onViewServices();
  }, [state, submission, d, onCartChange, onViewServices]);
  const cartCount = Object.values(cart).reduce((sum, qty) => sum + Math.max(0, qty), 0);
  const selectedCount = Object.values(selection).reduce((sum, qty) => sum + Math.max(0, qty), 0);
  const selectionIssues = items.data ? guestCartIssues(selection, items.data, cart) : [];
  const selectedPreview = useQuery({
    ...guestOrderPreviewQueryOptions(
      d,
      Object.entries(selection)
        .filter(([, qty]) => qty > 0)
        .map(([itemId, qty]) => ({ itemId, qty })),
    ),
    enabled: view === 'shop' && selectedCount > 0 && selectionIssues.length === 0,
  });
  const selectedError = selectedPreview.error ? describeRequestError(selectedPreview.error) : null;
  useEffect(() => {
    if (apiErrorCode(selectedPreview.error) === 'INVENTORY_ORDER_STOCK_SHORT')
      void d.queryClient.invalidateQueries({ queryKey: guestMinimartKeys.items(d.sessionScope, d.accommodationId) });
  }, [selectedPreview.error, d]);
  const recovery = !state.restored || Boolean(state.input) || state.storageUnavailable;
  const transfer = () => {
    if (!items.data || !selectedCount || selectionIssues.length || recovery) return;
    const next = mergeGuestSelection(cart, selection, items.data);
    onCartChange(next);
    setSelection({});
    d.process.begun();
    const id = String(++flightNumber.current);
    setFeedback({ id, count: selectedCount });
    const from = transferOrigin.current?.getBoundingClientRect();
    const to = cartTarget.current?.getBoundingClientRect();
    if (active && from && to)
      setFlight({
        id,
        from: { x: from.x + from.width / 2, y: from.y + from.height / 2 },
        to: { x: to.x + to.width / 2, y: to.y + to.height / 2 },
      });
  };
  const changeSelection = (next: GuestCart) => {
    setFeedback(null);
    setSelection(next);
  };
  return (
    <div ref={frame.ref} style={{ display: 'flex', flexDirection: 'column', flex: '1 1 0px', minHeight: 0 }}>
      <YStack flex={1} minHeight={0} paddingHorizontal={12} paddingTop={10} paddingBottom={6} gap={10}>
        <YStack flex={1} minHeight={0}>
          {recovery ? (
            <OrderRecovery
              state={state}
              submission={submission}
              catalog={items.data ?? []}
              onViewServices={onViewServices}
            />
          ) : view === 'cart' ? (
            <MinimartCheckout
              dependencies={d}
              catalog={items.data ?? []}
              knownItems={knownItems.current}
              selection={selection}
              cart={cart}
              onCartChange={onCartChange}
              onBack={() => setView('shop')}
              state={state}
              form={form}
              onFormChange={setForm}
              active={active}
            />
          ) : (
            <YStack flex={1} minHeight={0} gap={0}>
              <MinimartCatalog
                items={items}
                cart={cart}
                selection={selection}
                onSelectionChange={changeSelection}
                filters={filters}
                onFiltersChange={setFilters}
                disabled={state.pending}
                active={active}
                tools={
                  <XStack gap={4} alignItems="center">
                    <div ref={cartTarget} data-cart-target style={{ display: 'grid' }}>
                      <Button
                        intent="secondary"
                        iconOnly
                        icon={ShoppingCart}
                        borderRadius={16}
                        style={{ gridArea: '1 / 1' }}
                        aria-label={t('Giỏ hàng ({0})', cartCount)}
                        disabled={state.pending}
                        onPress={() => setView('cart')}
                      />
                      {cartCount > 0 && (
                        <span
                          aria-hidden
                          style={{
                            gridArea: '1 / 1',
                            justifySelf: 'end',
                            alignSelf: 'start',
                            transform: 'translate(15%, -15%)',
                            pointerEvents: 'none',
                          }}
                        >
                          <Badge
                            backgroundColor="$actionDanger"
                            color="$primaryForeground"
                            borderRadius="$radius.circle"
                            minWidth={20}
                            height={20}
                            lineHeight={20}
                            fontSize={11}
                            fontWeight="700"
                            textAlign="center"
                            paddingHorizontal={6}
                            paddingVertical={0}
                            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                            data-testid="cart-count-badge"
                          >
                            {cartCount > 99 ? '99+' : cartCount}
                          </Badge>
                        </span>
                      )}
                    </div>
                  </XStack>
                }
              />
              <YStack flexShrink={0} gap={4}>
                {selectionIssues.length > 0 && (
                  <XStack gap={8} alignItems="center">
                    <Text flex={1} minWidth={0} variant="caption" color="$actionDangerTextThemed">
                      {t('Hàng đã thay đổi. Kiểm tra giỏ và lựa chọn trước khi tiếp tục.')}
                    </Text>
                    <Button intent="ghost" onPress={() => changeSelection({})}>
                      {t('Bỏ lựa chọn')}
                    </Button>
                  </XStack>
                )}
                <div ref={transferOrigin} aria-live="polite" aria-atomic style={{ display: 'flex' }}>
                  <Button
                    flex={1}
                    borderRadius={16}
                    icon={ShoppingCart}
                    disabled={
                      !selectedCount ||
                      selectionIssues.length > 0 ||
                      state.pending ||
                      recovery ||
                      selectedPreview.isFetching ||
                      (!selectedPreview.data && !selectedPreview.isError)
                    }
                    onPress={() => {
                      if (selectedPreview.isError) void selectedPreview.refetch();
                      else transfer();
                    }}
                  >
                    {selectedPreview.isError
                      ? t('Thử lại')
                      : selectedCount && selectedPreview.data && !selectedPreview.isFetching
                        ? t('Thêm vào giỏ · {0}', formatPrice(selectedPreview.data.total, locale))
                        : selectedCount
                          ? t('Đang tính giá…')
                          : feedback
                            ? t('Đã thêm {0} món vào giỏ.', feedback.count)
                            : t('Chọn món')}
                  </Button>
                </div>
              </YStack>
            </YStack>
          )}
        </YStack>
      </YStack>
      <CartTransfer
        flight={active ? flight : null}
        onComplete={(id) => setFlight((current) => (current?.id === id ? null : current))}
      />
      {active && view === 'shop' && selectedPreview.isError && selectedPreview.error !== dismissedQuoteError && (
        <ContentDialog
          title={t('Chưa tính được giá. Vui lòng thử lại.')}
          closeLabel={t('Đóng')}
          closePlacement="header"
          onClose={() => setDismissedQuoteError(selectedPreview.error)}
        >
          <Text role="alert">
            {selectedError ? message(selectedError) : t('Lựa chọn và giỏ hàng vẫn được giữ nguyên.')}
          </Text>
          <Button
            disabled={selectedPreview.isFetching}
            onPress={() => {
              setDismissedQuoteError(selectedPreview.error);
              void selectedPreview.refetch();
            }}
          >
            {t('Thử lại')}
          </Button>
        </ContentDialog>
      )}
    </div>
  );
}
