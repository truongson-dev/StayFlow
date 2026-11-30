import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { ConsoleSearchFilters as SearchFilters } from '@/shared/ui';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Checkbox,
  FormField,
  Input,
  StatusPill,
  Text,
  XStack,
  YStack,
  Bell,
  Package,
  Plus,
  Search,
  Form,
  Field,
  useForm,
} from '@di/ui';
import {
  DesktopOverlayClose,
  useDraftChanges,
  CardActionsMenu,
  ChoiceField,
  DesktopOverlay,
  RadioCardGroup,
  SelectField,
  usePagination,
  surfaceStyles as surface,
  Pagination,
} from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney, parseMoney, translateFieldErrors } from '@repo/shared/lib';
import {
  catalogItemCollectionQueryOptions,
  isActiveLowStockItem,
  itemGroupSchema,
  itemTypeSchema,
  type CatalogItem,
  type ItemGroup,
  type ItemType,
} from '@repo/entities/inventory';
import {
  inventoryItemFieldErrors,
  inventoryItemFieldOrder,
  manageInventoryItemMutationOptions,
} from '@repo/features/manage-inventory-item';
import { itemGroupLabels, itemTypeLabels, requestError, useActiveScope } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { ListEmptyState } from '@/shared/ui';

type Dependencies = Parameters<typeof manageInventoryItemMutationOptions>[0];
const parseCount = (text: string) => (/^\d{1,9}$/.test(text.trim()) ? Number(text.trim()) : null);
/** Narrowest a type card may get; the cards stack into one column when the drawer cannot fit two of them. */
const TYPE_CARD_MIN_WIDTH = 180;
/** What each type means for stock, so the one-time choice at creation is made knowing it. */
const itemTypeCopy = {
  GOODS: { icon: Package, description: 'Có tồn kho, bán là trừ kho.', example: 'VD: nước suối, phô mai' },
  SERVICE: { icon: Bell, description: 'Không tính tồn kho.', example: 'VD: giặt ủi, đưa đón' },
} as const satisfies Record<ItemType, { icon: typeof Package; description: string; example: string }>;

/** Sellable goods and services with stock and the low-stock threshold. */
export function InventoryItemPanel({
  canManage,
  attentionLowStock = false,
  onClearAttention,
  ...props
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
  canManage: boolean;
  attentionLowStock?: boolean;
  onClearAttention?: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const getScope = useActiveScope(props.getScope);
  const deps: Dependencies = { ...props, getScope, queryClient };
  const [type, setType] = useState<ItemType | ''>('');
  const [group, setGroup] = useState<ItemGroup | ''>('');
  const [lowOnly, setLowOnly] = useState(attentionLowStock);
  const [search, setSearch] = useState('');
  const query = useQuery(
    catalogItemCollectionQueryOptions(deps, {
      ...(type ? { type } : {}),
      ...(group ? { group } : {}),
      ...(lowOnly ? { low: true } : {}),
    }),
  );
  const manage = useMutation(manageInventoryItemMutationOptions(deps));
  const [editing, setEditing] = useState<CatalogItem | null>();
  const needle = search.trim().toLocaleLowerCase('vi');
  const rows = useMemo(
    () =>
      (query.data ?? [])
        .filter((item) => !attentionLowStock || isActiveLowStockItem(item))
        .filter((item) => `${item.code} ${item.name}`.toLocaleLowerCase('vi').includes(needle))
        .sort(
          (a, b) =>
            Number(b.isActive) - Number(a.isActive) ||
            Number(b.low) - Number(a.low) ||
            a.name.localeCompare(b.name, 'vi'),
        ),
    [query.data, needle, attentionLowStock],
  );
  const paging = usePagination(rows);
  const filtered = !!(needle || type || group || lowOnly);
  // The empty state offers the same button, so the toolbar one steps aside while the catalog has no item at all.
  const first = query.isSuccess && rows.length === 0 && !filtered;
  return (
    <YStack gap={20} minWidth={0}>
      <section className={surface.list} aria-label={t('Hàng hóa và dịch vụ')}>
        <div data-console-toolbar="true" className={surface.toolbarRow}>
          <div className={surface.searchGroup}>
            <label className={`${surface.search} ${surface.searchGrow}`}>
              <Search size={18} color="$muted" />
              <Input
                appearance="embedded"
                aria-label={t('Tìm theo mã, tên')}
                placeholder={t('Tìm theo mã, tên')}
                value={search}
                onChangeText={setSearch}
              />
            </label>
            <SearchFilters label={t('Lọc')} closeLabel={t('Đóng')}>
              <div className={surface.filter}>
                <SelectField
                  appearance="popover"
                  accessibilityLabel={t('Loại')}
                  value={type}
                  onValueChange={(value) => setType(value as ItemType | '')}
                  options={[
                    { value: '', label: t('Mọi loại') },
                    ...itemTypeSchema.options.map((value) => ({ value, label: t(itemTypeLabels[value] ?? value) })),
                  ]}
                />
              </div>
              <div className={surface.filter}>
                <SelectField
                  appearance="popover"
                  accessibilityLabel={t('Nhóm')}
                  value={group}
                  onValueChange={(value) => setGroup(value as ItemGroup | '')}
                  options={[
                    { value: '', label: t('Mọi nhóm') },
                    ...itemGroupSchema.options.map((value) => ({ value, label: t(itemGroupLabels[value] ?? value) })),
                  ]}
                />
              </div>
              <XStack gap={8} alignItems="center">
                <Checkbox
                  aria-label={t('Chỉ hàng sắp hết')}
                  checked={lowOnly}
                  onCheckedChange={(checked) => {
                    if (attentionLowStock && checked !== true) onClearAttention?.();
                    else setLowOnly(checked === true);
                  }}
                />
                <Text>{t('Chỉ hàng sắp hết')}</Text>
              </XStack>
            </SearchFilters>
          </div>
          {canManage && !first && (
            <div data-console-toolbar="true" className={surface.toolbarActions}>
              <Button onPress={() => setEditing(null)}>
                <Plus size={16} color="$primaryForeground" />
                {t('Thêm mặt hàng')}
              </Button>
            </div>
          )}
        </div>
        {query.isPending && (
          <div className={surface.state}>
            <Text muted>{t('Đang tải mặt hàng…')}</Text>
          </div>
        )}
        {query.isError && (
          <>
            <ToastNotice action={{ label: t('Thử lại'), onPress: () => void query.refetch() }} eventKey={query.error}>
              {t('Không tải được mặt hàng.')}
            </ToastNotice>
            <LoadFailedState message={t('Chưa tải được mặt hàng.')} onRetry={() => void query.refetch()} />
          </>
        )}
        {manage.error && (
          <ToastNotice tone="error" eventKey={manage.error}>
            {message(requestError(manage.error))}
          </ToastNotice>
        )}
        {query.isSuccess && (
          <>
            <div className={surface.tableFlat}>
              <DataTable
                fit
                appearance="flat"
                label={t('Hàng hóa và dịch vụ')}
                filtered={filtered}
                emptyState={
                  <ListEmptyState
                    title={t('Chưa có mặt hàng')}
                    message={t('Theo dõi hàng hóa, dịch vụ và tồn kho.')}
                    step={
                      canManage
                        ? {
                            hint: t('Thêm mặt hàng trước khi tạo phiếu kho.'),
                            label: t('Thêm mặt hàng'),
                            onPress: () => setEditing(null),
                          }
                        : undefined
                    }
                  />
                }
                rows={paging.rows}
                rowKey={(item) => item.id}
                columns={[
                  {
                    key: 'code',
                    title: t('Mã'),
                    width: 110,
                    render: (item) => (
                      <Text fontSize={14} fontWeight="600">
                        {item.code}
                      </Text>
                    ),
                  },
                  {
                    key: 'name',
                    title: t('Tên'),
                    width: 220,
                    render: (item) => (
                      <Text fontSize={14} numberOfLines={1}>
                        {item.name}
                      </Text>
                    ),
                  },
                  {
                    key: 'group',
                    title: t('Nhóm'),
                    width: 130,
                    render: (item) => <Text fontSize={14}>{t(itemGroupLabels[item.group] ?? item.group)}</Text>,
                  },
                  {
                    key: 'price',
                    title: t('Giá bán'),
                    width: 130,
                    align: 'right',
                    render: (item) => <Text fontSize={14}>{formatMoney(item.price, intl)}</Text>,
                  },
                  {
                    key: 'stock',
                    title: t('Tồn kho'),
                    width: 150,
                    align: 'right',
                    render: (item) =>
                      item.type === 'GOODS' ? (
                        <Text fontSize={14} fontWeight={item.low ? '700' : undefined}>
                          {t('{0} {1}', item.stock, item.unit)}
                        </Text>
                      ) : (
                        <Text fontSize={14}>—</Text>
                      ),
                  },
                  {
                    key: 'status',
                    title: t('Trạng thái'),
                    width: 150,
                    render: (item) =>
                      !item.isActive ? (
                        <StatusPill compact tone="neutral">
                          {t('Ngừng bán')}
                        </StatusPill>
                      ) : item.low ? (
                        <StatusPill compact tone="warning">
                          {t('Sắp hết hàng')}
                        </StatusPill>
                      ) : (
                        <StatusPill compact tone="success">
                          {t('Đang bán')}
                        </StatusPill>
                      ),
                  },
                  {
                    key: 'actions',
                    title: t('Thao tác'),
                    width: 90,
                    align: 'right',
                    render: (item) =>
                      canManage ? (
                        <span className={surface.rowMenu}>
                          <CardActionsMenu
                            label={t('Thao tác cho {0}', item.name)}
                            width={200}
                            options={[
                              { label: t('Sửa thông tin'), onSelect: () => setEditing(item) },
                              {
                                label: item.isActive ? t('Ngừng bán') : t('Bán lại'),
                                destructive: item.isActive,
                                separatorBefore: true,
                                onSelect: () => {
                                  if (manage.isPending) return;
                                  manage.reset();
                                  manage.mutate({ kind: 'update', id: item.id, input: { isActive: !item.isActive } });
                                },
                              },
                            ]}
                          />
                        </span>
                      ) : null,
                  },
                ]}
              />
            </div>
            <div data-console-toolbar="true" className={surface.footer}>
              <span>{t('{0} mặt hàng', rows.length)}</span>
              <Pagination
                page={paging.page}
                total={paging.total}
                size={paging.size}
                onPage={paging.setPage}
                label={t('Phân trang mặt hàng')}
              />
            </div>
          </>
        )}
      </section>
      {editing !== undefined && (
        <ItemEditor key={editing?.id ?? 'new'} deps={deps} item={editing} onClose={() => setEditing(undefined)} />
      )}
    </YStack>
  );
}

function ItemEditor({ deps, item, onClose }: { deps: Dependencies; item: CatalogItem | null; onClose: () => void }) {
  const { t, message, intl } = useConsoleText();
  const manage = useMutation(manageInventoryItemMutationOptions(deps));
  const [name, setName] = useState(item?.name ?? '');
  const [type, setType] = useState<ItemType>(item?.type ?? 'GOODS');
  const [group, setGroup] = useState<ItemGroup>(item?.group ?? 'FNB');
  const [unit, setUnit] = useState(item?.unit ?? '');
  const [priceText, setPriceText] = useState(item ? String(item.price) : '');
  const [hasVat, setHasVat] = useState(item?.hasVat ?? true);
  const [thresholdText, setThresholdText] = useState(item ? String(item.lowThreshold) : '0');
  const price = parseMoney(priceText);
  const lowThreshold = parseCount(thresholdText);
  const busy = manage.isPending;
  const change = (apply: () => void) => {
    manage.reset();
    apply();
  };
  const form = useForm({
    errors: translateFieldErrors(
      inventoryItemFieldErrors({ name, type, group, unit, priceText, price, hasVat, lowThreshold }),
      message,
    ),
    order: inventoryItemFieldOrder,
    busy,
  });
  const submit = () => {
    if (price === null) return;
    const common = {
      name,
      group,
      ...(unit.trim() ? { unit } : {}),
      price,
      hasVat,
      ...(type === 'GOODS' && lowThreshold !== null ? { lowThreshold } : {}),
    };
    manage.mutate(
      item ? { kind: 'update', id: item.id, input: common } : { kind: 'create', input: { ...common, type } },
      { onSuccess: onClose },
    );
  };
  const dirty = useDraftChanges({ name, type, group, unit, priceText, hasVat, thresholdText });
  return (
    <Form form={form} onSubmit={submit}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={item ? t('Sửa mặt hàng {0}', item.code) : t('Thêm mặt hàng')}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} busyLabel={t('Đang xử lý…')}>
              {t('Lưu')}
            </Form.Submit>
          </>
        }
      >
        <FormField
          appearance="comfortable"
          required
          disabled={busy}
          label={t('Tên')}
          name="name"
          initialValue={name}
          onChange={(value) => change(() => setName(value))}
        />
        {!item && (
          <Field label={t('Loại')} hint={t('Lưu xong không đổi được loại.')}>
            <RadioCardGroup
              label={t('Loại')}
              value={type}
              disabled={busy}
              minCardWidth={TYPE_CARD_MIN_WIDTH}
              options={itemTypeSchema.options.map((value) => ({
                value,
                title: t(itemTypeLabels[value] ?? value),
                description: t(itemTypeCopy[value].description),
                detail: t(itemTypeCopy[value].example),
                icon: itemTypeCopy[value].icon,
              }))}
              onValueChange={(value) => {
                const next = itemTypeSchema.safeParse(value);
                if (next.success) change(() => setType(next.data));
              }}
            />
          </Field>
        )}
        <ChoiceField
          label={t('Nhóm')}
          value={group}
          disabled={busy}
          onValueChange={(value) => change(() => setGroup(value as ItemGroup))}
          options={itemGroupSchema.options.map((value) => ({ value, label: t(itemGroupLabels[value] ?? value) }))}
        />
        <FormField
          appearance="comfortable"
          required={type === 'GOODS'}
          disabled={busy}
          label={t('Đơn vị tính')}
          name="unit"
          placeholder={t(type === 'GOODS' ? 'Ví dụ: chai, gói, cái' : 'Mặc định: lần')}
          initialValue={unit}
          onChange={(value) => change(() => setUnit(value))}
        />
        <FormField
          appearance="comfortable"
          required
          disabled={busy}
          label={t('Giá bán (VND)')}
          name="price"
          initialValue={priceText}
          onChange={(value) => change(() => setPriceText(value))}
          hint={price !== null ? formatMoney(price, intl) : undefined}
        />
        <XStack gap={12} alignItems="center">
          <Checkbox
            aria-label={t('Có thuế VAT')}
            checked={hasVat}
            disabled={busy}
            onCheckedChange={(checked) => change(() => setHasVat(checked === true))}
          />
          <Text>{t('Có thuế VAT')}</Text>
        </XStack>
        {type === 'GOODS' && (
          <FormField
            appearance="comfortable"
            disabled={busy}
            label={t('Ngưỡng cảnh báo sắp hết')}
            name="lowThreshold"
            initialValue={thresholdText}
            onChange={(value) => change(() => setThresholdText(value))}
          />
        )}
        {manage.error && (
          <ToastNotice tone="error" eventKey={manage.error}>
            {message(requestError(manage.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
