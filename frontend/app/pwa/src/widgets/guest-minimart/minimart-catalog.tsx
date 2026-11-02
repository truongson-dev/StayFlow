import { DataWorkspaceSearch } from '@di/ui/data-workspace.web';
import { SearchFilters } from '@di/ui/desktop.web';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { LoadFailedState, Button, Card, ContentActionCard, Spinner, Text, ToastNotice, XStack, YStack } from '@di/ui';
import { SelectPopover } from '@di/ui/select-popover.web';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { ServiceStateIllustration } from '@di/ui/service-state.web';
import {
  guestItemGroupSchema,
  isGuestItemAvailable,
  type GuestItem,
  type GuestItemGroup,
} from '@repo/entities/guest-minimart';
import { changeGuestSelection, guestCartIssues, type GuestCart } from '@repo/features/place-guest-order';
import { formatPrice, useGuestText } from '@/shared/lib';
import { useElementSize } from '@/shared/platform';
import { groupLabel } from './labels';
import { QuantityStepper } from './quantity-stepper';
import { MinimartPagination } from './minimart-pagination';
import { catalogCardHeight, catalogRows } from './catalog-layout';

const searchable = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLocaleLowerCase();

export function MinimartCatalog({
  items,
  cart,
  selection,
  onSelectionChange,
  filters,
  onFiltersChange,
  disabled = false,
  tools,
  active = true,
}: {
  items: UseQueryResult<GuestItem[]>;
  cart: GuestCart;
  selection: GuestCart;
  onSelectionChange(cart: GuestCart): void;
  filters: { query: string; group: GuestItemGroup | null; page: number };
  onFiltersChange(filters: { query: string; group: GuestItemGroup | null; page: number }): void;
  disabled?: boolean;
  tools: ReactNode;
  active?: boolean;
}) {
  const { t, locale } = useGuestText();
  const { query, group } = filters;
  const [cardHeight, setCardHeight] = useState(108);
  const gridNode = useRef<HTMLDivElement | null>(null);
  const [readingId, setReadingId] = useState<string | null>(null);
  const grid = useElementSize();
  const catalog = items.data ?? [];
  const emptyShop = items.isSuccess && catalog.length === 0;
  const reading = catalog.find((item) => item.id === readingId);
  const groups = guestItemGroupSchema.options.filter((value) => catalog.some((item) => item.group === value));
  const words = searchable(query).split(/\s+/).filter(Boolean);
  const visible = catalog.filter(
    (item) =>
      (!group || item.group === group) && words.every((word) => searchable(`${item.name} ${item.unit}`).includes(word)),
  );
  // Density follows the actual remaining slot, including the cart and app navigation.
  const columns = 2;
  const rows = catalogRows(grid.height, cardHeight);
  const displayCardHeight = catalogCardHeight(grid.height, cardHeight, rows);
  const breathingSpace = displayCardHeight - cardHeight;
  const cardInset = breathingSpace >= 16 ? 12 : breathingSpace >= 8 ? 8 : 4;
  const narrow = grid.width > 0 && grid.width < 330;
  const capacity = columns * rows;
  const pages = Math.ceil(visible.length / capacity);
  const page = Math.min(filters.page, Math.max(0, pages - 1));
  const pageItems = visible.slice(page * capacity, (page + 1) * capacity);
  const maySelect = (item: GuestItem) =>
    guestCartIssues(selection, catalog, cart).length === 0 &&
    guestCartIssues({ ...selection, [item.id]: (selection[item.id] ?? 0) + 1 }, catalog, cart).length === 0;
  const stockText = (item: GuestItem) =>
    item.type === 'GOODS' && item.remaining !== null
      ? isGuestItemAvailable(item)
        ? t('Còn {0}', item.remaining)
        : t('Hết hàng')
      : null;
  useLayoutEffect(() => {
    const element = gridNode.current;
    if (!element) return;
    const cards = Array.from(element.children).filter((node): node is HTMLElement => node instanceof HTMLElement);
    const measure = () => {
      // Measure content, not the stretched surface: viewport shrink must recover the compact six-item grid.
      const heights = cards
        .map((node) => {
          const copy = node.querySelector('[data-minimart-copy]');
          const actions = node.querySelector('[data-minimart-actions]');
          return copy && actions ? copy.getBoundingClientRect().height + actions.getBoundingClientRect().height + 8 : 0;
        })
        .filter((height) => height > 0);
      if (heights.length) setCardHeight(Math.ceil(Math.max(...heights)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    cards.forEach((card) => {
      card
        .querySelectorAll('[data-minimart-copy], [data-minimart-actions]')
        .forEach((content) => observer.observe(content));
    });
    return () => observer.disconnect();
  }, [pageItems, locale]);
  return (
    <YStack flex={1} minHeight={0} gap={4}>
      <XStack gap="$xs" alignItems="center" flexShrink={0} paddingBottom={4}>
        <YStack flex={1} minWidth={0}>
          <DataWorkspaceSearch
            label={t('Tìm món hoặc dịch vụ')}
            placeholder={t('Tìm món hoặc dịch vụ')}
            value={query}
            onChange={(query) => onFiltersChange({ ...filters, query, page: 0 })}
          />
        </YStack>
        {active && groups.length > 0 && (
          <SearchFilters label={t('Nhóm sản phẩm')} closeLabel={t('Đóng')} count={Number(Boolean(group))}>
            <YStack flex={1} minWidth={0}>
              <SelectPopover
                size="comfortable"
                appearance="rounded"
                accessibilityLabel={t('Nhóm sản phẩm')}
                value={group ?? ''}
                options={[
                  { value: '', label: t('Tất cả') },
                  ...groups.map((value) => ({ value, label: t(groupLabel(value)) })),
                ]}
                onValueChange={(value) =>
                  onFiltersChange({ ...filters, group: value ? (value as GuestItemGroup) : null, page: 0 })
                }
              />
            </YStack>
          </SearchFilters>
        )}
        {tools}
      </XStack>
      {query && (
        <Text variant="caption" muted numberOfLines={1}>
          {t('Tìm: {0}', query)}
        </Text>
      )}
      {items.isPending && <Spinner aria-label={t('Đang tải cửa hàng')} />}
      {active && items.isError && (
        <ToastNotice action={{ label: t('Thử lại'), onPress: () => void items.refetch() }} eventKey={items.error}>
          {t('Không tải được cửa hàng.')}
        </ToastNotice>
      )}
      {items.isError && !items.data && (
        <LoadFailedState message={t('Chưa tải được cửa hàng.')} onRetry={() => void items.refetch()} />
      )}
      {items.isSuccess && !visible.length && (
        <Card>
          <Card.Content padding={12}>
            <Text fontWeight="600">
              {t(catalog.length ? 'Không tìm thấy món phù hợp' : 'Cửa hàng chưa có sản phẩm')}
            </Text>
            <Text muted>
              {t(catalog.length ? 'Thử từ khóa hoặc nhóm khác.' : 'Vui lòng quay lại sau hoặc liên hệ lễ tân.')}
            </Text>
          </Card.Content>
        </Card>
      )}
      <div
        ref={(node) => {
          gridNode.current = node;
          grid.ref(node);
        }}
        data-minimart-grid
        role="list"
        aria-label={t('Mặt hàng')}
        style={{
          display: 'grid',
          flex: '1 1 0px',
          minHeight: 0,
          gap: 8,
          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          gridTemplateRows: emptyShop ? 'max-content' : `repeat(${rows}, max-content)`,
          alignContent: emptyShop ? 'center' : 'start',
        }}
      >
        {emptyShop && grid.height >= 144 && (
          <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'center' }}>
            <ServiceStateIllustration kind="shop" compact />
          </div>
        )}
        {pageItems.map((item) => (
          <Card
            key={item.id}
            role="listitem"
            minWidth={0}
            minHeight={cardHeight}
            height={displayCardHeight}
            data-testid={`minimart-item-${item.id}`}
          >
            <Card.Content
              flex={1}
              minHeight={0}
              paddingHorizontal={12}
              paddingVertical={cardInset}
              gap={0}
              justifyContent="space-between"
            >
              <ContentActionCard
                appearance="plain"
                accessibilityLabel={t('Xem đầy đủ {0}', item.name)}
                onPress={() => setReadingId(item.id)}
              >
                <YStack flex={1} minWidth={0} width="100%" alignItems="stretch" data-minimart-copy>
                  <Text
                    textAlign="left"
                    minHeight={36}
                    fontSize={14}
                    lineHeight={18}
                    fontWeight="500"
                    numberOfLines={2}
                  >
                    {item.name}
                  </Text>
                  <XStack
                    gap={narrow ? 0 : 4}
                    flexDirection={narrow ? 'column' : 'row'}
                    alignItems={narrow ? 'flex-start' : 'baseline'}
                    minWidth={0}
                  >
                    <Text textAlign="left" fontSize={16} lineHeight={20} fontWeight="700" flexShrink={0}>
                      {formatPrice(item.price, locale)}
                    </Text>
                    <Text
                      fontSize={11}
                      lineHeight={narrow ? 14 : 16}
                      muted
                      flex={narrow ? undefined : 1}
                      minWidth={0}
                      numberOfLines={1}
                    >
                      / {item.unit}
                    </Text>
                  </XStack>
                </YStack>
              </ContentActionCard>
              <XStack alignItems="center" justifyContent="space-between" gap={4} flexShrink={0} data-minimart-actions>
                {(selection[item.id] ?? 0) >= 1000 ? (
                  <Button
                    intent="secondary"
                    compactAction
                    aria-label={t('Số lượng {0}', selection[item.id])}
                    onPress={() => setReadingId(item.id)}
                  >
                    {selection[item.id]}
                  </Button>
                ) : (
                  <QuantityStepper
                    compact
                    name={item.name}
                    qty={selection[item.id] ?? 0}
                    canAdd={maySelect(item)}
                    disabled={disabled}
                    addLabel={t(isGuestItemAvailable(item) ? 'Chọn' : 'Hết hàng')}
                    onChange={(delta) => onSelectionChange(changeGuestSelection(selection, cart, item, delta))}
                  />
                )}
                {!selection[item.id] && isGuestItemAvailable(item) && stockText(item) && (
                  <Text fontSize={12} lineHeight={16} muted numberOfLines={1} flexShrink={1}>
                    {stockText(item)}
                  </Text>
                )}
              </XStack>
            </Card.Content>
          </Card>
        ))}
      </div>
      <MinimartPagination
        page={page}
        total={pages}
        onPrevious={() => onFiltersChange({ ...filters, page: Math.max(0, page - 1) })}
        onNext={() => onFiltersChange({ ...filters, page: Math.min(pages - 1, page + 1) })}
      />

      {active && reading && (
        <ContentDialog
          title={t('Thông tin sản phẩm')}
          closeLabel={t('Đóng')}
          closePlacement="header"
          onClose={() => setReadingId(null)}
        >
          <YStack gap={16} minWidth={0}>
            <YStack gap={6}>
              <Text variant="caption" muted>
                {t(groupLabel(reading.group))}
              </Text>
              <Text role="heading" aria-level={2} fontSize={24} lineHeight={30} fontWeight="700">
                {reading.name}
              </Text>
            </YStack>
            <YStack gap={4} padding={16} borderRadius="$radius.surface" backgroundColor="$subtle">
              <Text fontSize={28} lineHeight={34} fontWeight="700">
                {formatPrice(reading.price, locale)}
              </Text>
              <Text muted>/ {reading.unit}</Text>
            </YStack>
            <XStack alignItems="center" justifyContent="space-between" gap={12} flexWrap="wrap">
              {stockText(reading) && (
                <Text fontWeight="600" color={isGuestItemAvailable(reading) ? '$muted' : '$mobileDanger'}>
                  {stockText(reading)}
                </Text>
              )}
              <Text variant="caption" muted>
                {t('Trong giỏ: {0}', cart[reading.id] ?? 0)}
              </Text>
            </XStack>
          </YStack>
          <QuantityStepper
            name={reading.name}
            qty={selection[reading.id] ?? 0}
            canAdd={maySelect(reading)}
            disabled={disabled}
            addLabel={t(isGuestItemAvailable(reading) ? 'Chọn' : 'Hết hàng')}
            onChange={(delta) => onSelectionChange(changeGuestSelection(selection, cart, reading, delta))}
          />
        </ContentDialog>
      )}
    </YStack>
  );
}
