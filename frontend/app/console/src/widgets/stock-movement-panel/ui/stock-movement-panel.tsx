import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LoadFailedState, ToastNotice, Text, YStack } from '@di/ui';
import { SelectField, usePagination, surfaceStyles as surface, Pagination } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney } from '@repo/shared/lib';
import {
  catalogItemCollectionQueryOptions,
  stockMovementCollectionQueryOptions,
  type MovementSource,
} from '@repo/entities/inventory';
import { useConsoleText } from '@/shared/i18n';
import { ListEmptyState } from '@/shared/ui';
import { formatDateTime } from '@/shared/lib';

const sourceLabels: Readonly<Record<MovementSource, string>> = {
  DOCUMENT: 'Phiếu kho',
  DOCUMENT_VOID: 'Hủy phiếu kho',
  SERVICE_ORDER: 'Đơn dịch vụ',
  SERVICE_ORDER_REVERSAL: 'Hoàn đơn dịch vụ',
};
/** Sources that move stock without a cost: service orders sell FRONT goods at their sale price, not a stock cost. */
const uncosted: ReadonlySet<MovementSource> = new Set(['SERVICE_ORDER', 'SERVICE_ORDER_REVERSAL']);

/** Read-only stock ledger: every change of an item's stock with its source, timed in the hotel time zone. */
export function StockMovementPanel({
  timeZone,
  ...props
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
}) {
  const { t, intl } = useConsoleText();
  const [itemId, setItemId] = useState('');
  const items = useQuery(catalogItemCollectionQueryOptions(props, { type: 'GOODS' }));
  const query = useQuery(stockMovementCollectionQueryOptions(props, itemId ? { itemId } : {}));
  const itemById = useMemo(() => new Map((items.data ?? []).map((item) => [item.id, item])), [items.data]);
  const rows = useMemo(
    () => [...(query.data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [query.data],
  );
  const paging = usePagination(rows);
  const time = (value: string) => formatDateTime(value, intl, timeZone);
  return (
    <YStack gap={20} minWidth={0}>
      <section className={surface.list} aria-label={t('Nhật ký kho')}>
        <div data-console-toolbar="true" className={surface.toolbarRow}>
          <div className={surface.filter}>
            <SelectField
              appearance="popover"
              accessibilityLabel={t('Mặt hàng')}
              value={itemId}
              onValueChange={setItemId}
              options={[
                { value: '', label: t('Mọi mặt hàng') },
                ...(items.data ?? []).map((item) => ({ value: item.id, label: item.name })),
              ]}
            />
          </div>
        </div>
        {query.isPending && (
          <div className={surface.state}>
            <Text muted>{t('Đang tải nhật ký kho…')}</Text>
          </div>
        )}
        {query.isError && (
          <>
            <ToastNotice action={{ label: t('Thử lại'), onPress: () => void query.refetch() }} eventKey={query.error}>
              {t('Không tải được nhật ký kho.')}
            </ToastNotice>
            <LoadFailedState message={t('Chưa tải được nhật ký kho.')} onRetry={() => void query.refetch()} />
          </>
        )}
        {query.isSuccess && (
          <>
            <div className={surface.tableFlat}>
              <DataTable
                fit
                appearance="flat"
                label={t('Nhật ký kho')}
                filtered={!!itemId}
                emptyState={
                  <ListEmptyState
                    title={t('Chưa có biến động kho')}
                    message={t('Ghi lại mọi lần hàng nhập vào, xuất ra hoặc điều chỉnh.')}
                    note={t(
                      'Biến động xuất hiện khi nhập, xuất hoặc cập nhật tồn bằng phiếu kho, hoặc khi đơn dịch vụ dùng hàng.',
                    )}
                  />
                }
                rows={paging.rows}
                rowKey={(movement) => movement.id}
                columns={[
                  {
                    key: 'time',
                    title: t('Thời gian'),
                    width: 160,
                    render: (movement) => <Text fontSize={14}>{time(movement.createdAt)}</Text>,
                  },
                  {
                    key: 'item',
                    title: t('Mặt hàng'),
                    // R7-console-08: a long item name wraps to a second line before it is cut.
                    width: 240,
                    render: (movement) => (
                      <Text fontSize={14} numberOfLines={2}>
                        {itemById.get(movement.itemId)?.name ?? '—'}
                      </Text>
                    ),
                  },
                  {
                    key: 'source',
                    title: t('Nguồn'),
                    width: 160,
                    render: (movement) => <Text fontSize={14}>{t(sourceLabels[movement.source])}</Text>,
                  },
                  {
                    key: 'delta',
                    title: t('Thay đổi'),
                    width: 100,
                    align: 'right',
                    render: (movement) => (
                      <Text fontSize={14} fontWeight="600">
                        {movement.qtyDelta > 0 ? `+${movement.qtyDelta}` : movement.qtyDelta}
                      </Text>
                    ),
                  },
                  {
                    key: 'stock',
                    title: t('Tồn trước → sau'),
                    width: 150,
                    align: 'right',
                    render: (movement) => (
                      <Text fontSize={14}>{`${movement.stockBefore} → ${movement.stockAfter}`}</Text>
                    ),
                  },
                  {
                    key: 'cost',
                    title: t('Đơn giá'),
                    width: 130,
                    align: 'right',
                    // Service orders move stock without costing it (backend ServiceOrderDesk records 0): no price.
                    render: (movement) => (
                      <Text fontSize={14} muted={uncosted.has(movement.source)}>
                        {uncosted.has(movement.source) ? '—' : formatMoney(movement.unitCost, intl)}
                      </Text>
                    ),
                  },
                  {
                    key: 'note',
                    title: t('Ghi chú'),
                    width: 200,
                    render: (movement) => (
                      <Text fontSize={14} numberOfLines={1}>
                        {movement.note ?? '—'}
                      </Text>
                    ),
                  },
                ]}
              />
            </div>
            <div data-console-toolbar="true" className={surface.footer}>
              <span>{t('{0} lượt thay đổi', rows.length)}</span>
              <Pagination
                page={paging.page}
                total={paging.total}
                size={paging.size}
                onPage={paging.setPage}
                label={t('Phân trang nhật ký kho')}
              />
            </div>
          </>
        )}
      </section>
    </YStack>
  );
}
