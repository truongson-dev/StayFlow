import { ListLayout } from '@di/ui/list-layout.native';
import { Pagination, usePagination } from '@di/ui/pager.native';
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Card,
  Package,
  Clipboard,
  StatusPill,
  SearchFilterBar,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  XStack,
} from '@di/ui';
import {
  catalogItemCollectionQueryOptions,
  inventoryDocumentCollectionQueryOptions,
  type InventoryDocument,
  type InventoryDependencies,
} from '@repo/entities/inventory';
import { formatBusinessDate } from '@repo/shared/lib';
import { formatMobileMoney, mobileListCardFrame, useMobileIconFrame, useMobileText } from '../../../shared/lib';
import { lowStockItems } from '../../../widgets/home-back-office';
import { MobileEmptyCard } from '../../../widgets/mobile-empty-card';
import { MobileListTabs } from '../../../widgets/mobile-list-tabs';
import { receiptDrafts } from '../lib/inventory-view';

function Section({
  title,
  count,
  icon,
  children,
  dividedHeader = true,
}: {
  title: string;
  count?: number;
  icon: ReactNode;
  children: ReactNode;
  dividedHeader?: boolean;
}) {
  const { darkFrame } = useMobileIconFrame();
  return (
    <Stack gap={dividedHeader ? 4 : 8} paddingTop={12}>
      <XStack
        gap={8}
        alignItems="center"
        paddingBottom={dividedHeader ? 8 : 0}
        borderBottomWidth={dividedHeader ? 0.5 : 0}
        borderColor="$mobileBorderMuted"
      >
        <Stack
          width={28}
          height={28}
          borderRadius="$circle"
          backgroundColor="$mobileIconSurface"
          alignItems="center"
          justifyContent="center"
          flexShrink={0}
          $theme-dark={darkFrame}
        >
          {icon}
        </Stack>
        <Text flexShrink={1} minWidth={0} fontSize={15} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
          {title}
        </Text>
        {count !== undefined && (
          <Stack
            minWidth={32}
            minHeight={28}
            paddingHorizontal={8}
            paddingVertical={4}
            alignItems="center"
            justifyContent="center"
            flexShrink={0}
          >
            {/* Named bold avoids the native font-face map falling back to medium. */}
            <Text
              fontSize={14}
              lineHeight={20}
              fontWeight="bold"
              color="$primary"
              $theme-dark={{ color: '$actionTextThemed' }}
            >
              {count}
            </Text>
          </Stack>
        )}
      </XStack>
      {children}
    </Stack>
  );
}

/**
 * A failed load: the toast carries the detail and a retry, and a section with nothing to show keeps [status] and
 * its retry in place of the content once the toast is dismissed (R7-console-02).
 */
function Failure({
  text,
  status,
  onRetry,
  eventKey,
}: {
  text: string;
  status: string | undefined;
  onRetry: () => void;
  eventKey: unknown;
}) {
  const { t } = useMobileText();
  return (
    <>
      <ToastNotice tone="error" eventKey={eventKey} action={{ label: t('Thử lại'), onPress: onRetry }}>
        {text}
      </ToastNotice>
      {status !== undefined && <LoadFailedState message={status} onRetry={onRetry} />}
    </>
  );
}

/** Read-only low stock and draft receipts. Stock changes and posting belong to PMS/Console. */
export function InventoryPage({
  dependencies,
  canReadDocuments,
}: {
  dependencies: InventoryDependencies;
  canReadDocuments: boolean;
}) {
  const { t, errorText, dateLocale } = useMobileText();
  const { darkFrame: warningIconFrame } = useMobileIconFrame('actionWarningTextThemed');
  const items = useQuery(catalogItemCollectionQueryOptions(dependencies));
  const documents = useQuery({
    ...inventoryDocumentCollectionQueryOptions(dependencies, { type: 'IN', status: 'DRAFT' }),
    enabled: canReadDocuments,
  });
  const names = new Map(items.data?.map((item) => [item.id, item.name]));
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'low' | 'drafts'>('low');
  // Without the documents right there is a single list, so no tabs to switch between.
  const section = canReadDocuments ? tab : 'low';
  const needle = search.trim().toLocaleLowerCase(dateLocale);
  const low = useMemo(
    () =>
      lowStockItems(items.data ?? []).filter((item) =>
        `${item.name} ${item.code}`.toLocaleLowerCase(dateLocale).includes(needle),
      ),
    [items.data, needle, dateLocale],
  );
  const drafts = useMemo(
    () =>
      receiptDrafts(documents.data ?? []).filter((document) =>
        `${document.code} ${document.lines.map((line) => items.data?.find((item) => item.id === line.itemId)?.name ?? '').join(' ')}`
          .toLocaleLowerCase(dateLocale)
          .includes(needle),
      ),
    [documents.data, items.data, needle, dateLocale],
  );
  const lowPaging = usePagination(low, 20);
  const draftPaging = usePagination(drafts, 20);
  const lines = (document: InventoryDocument) =>
    document.lines.map((line) => t('{0} × {1}', names.get(line.itemId) ?? line.itemId, line.qty)).join(', ');
  return (
    <Stack flex={1} minHeight={0}>
      {canReadDocuments && (
        <MobileListTabs
          label={t('Kho hàng')}
          appearance="segmented"
          value={section}
          onChange={(value) => setTab(value as 'low' | 'drafts')}
          items={[
            { value: 'low', label: t('Hàng sắp hết'), count: items.data ? low.length : undefined },
            { value: 'drafts', label: t('Phiếu chờ nhập kho'), count: documents.data ? drafts.length : undefined },
          ]}
        />
      )}
      <ListLayout
        resetKey={`${search}:${section}:${lowPaging.page}:${draftPaging.page}`}
        toolbar={
          <Stack paddingTop={8}>
            <SearchFilterBar
              appearance="quiet"
              value={search}
              onChange={setSearch}
              searchLabel={t('Tìm mặt hàng hoặc phiếu nhập…')}
              clearLabel={t('Xóa tìm kiếm')}
            />
          </Stack>
        }
      >
        {section === 'low' && (
          <Section
            title={t('Hàng sắp hết')}
            count={items.data ? low.length : undefined}
            icon={<Package size={18} color="$actionTextThemed" />}
            dividedHeader={false}
          >
            {items.isPending && <LoadingSkeleton rows={3} />}
            {items.isError && (
              <Failure
                eventKey={items.error}
                text={errorText(items.error)}
                status={items.data ? undefined : t('Chưa tải được hàng sắp hết.')}
                onRetry={() => void items.refetch()}
              />
            )}
            {items.isSuccess && low.length === 0 && (
              <MobileEmptyCard
                icon={<Package size={22} color="$actionTextThemed" />}
                title={search.trim() ? t('Không tìm thấy hàng sắp hết phù hợp.') : t('Không có mặt hàng nào sắp hết.')}
                hint={
                  search.trim()
                    ? t('Thử tên hoặc mã mặt hàng khác, hoặc xóa tìm kiếm để xem hàng sắp hết.')
                    : t('Mặt hàng có tồn kho chạm hoặc dưới ngưỡng cảnh báo sẽ hiển thị tại đây.')
                }
              />
            )}
            {lowPaging.rows.length > 0 && (
              <Stack gap={10}>
                {lowPaging.rows.map((item) => (
                  <Card key={item.id} {...mobileListCardFrame}>
                    <XStack gap={12} alignItems="center" minHeight={64} paddingHorizontal={14} paddingVertical={12}>
                      <Stack
                        width={34}
                        height={34}
                        borderRadius={12}
                        backgroundColor="$operationsWarningSurfaceThemed"
                        alignItems="center"
                        justifyContent="center"
                        flexShrink={0}
                        $theme-dark={warningIconFrame}
                      >
                        <Package size={16} color="$actionWarningTextThemed" />
                      </Stack>
                      <Stack flex={1} minWidth={0} gap={3}>
                        <Text
                          numberOfLines={1}
                          fontSize={14}
                          lineHeight={20}
                          fontWeight="600"
                          color="$mobileTextPrimary"
                        >
                          {item.name}
                        </Text>
                        <Text numberOfLines={1} fontSize={14} lineHeight={20} color="$mobileTextSecondary">
                          {t('{0} · ngưỡng {1}', item.code, item.lowThreshold)}
                        </Text>
                      </Stack>
                      <XStack width="34%" minWidth={88} maxWidth={128} flexShrink={0} gap={4} alignItems="baseline">
                        <Text
                          flex={1}
                          minWidth={0}
                          textAlign="right"
                          fontSize={14}
                          lineHeight={20}
                          fontWeight="700"
                          color="$actionWarningTextThemed"
                        >
                          {item.stock}
                        </Text>
                        <Text
                          width={40}
                          flexShrink={0}
                          fontSize={14}
                          lineHeight={20}
                          fontWeight="600"
                          color="$actionWarningTextThemed"
                        >
                          {item.unit}
                        </Text>
                      </XStack>
                    </XStack>
                  </Card>
                ))}
              </Stack>
            )}
            <Stack paddingBottom={48}>
              <Pagination
                page={lowPaging.page}
                size={lowPaging.size}
                total={lowPaging.total}
                onPage={lowPaging.setPage}
              />
            </Stack>
          </Section>
        )}
        {section === 'drafts' && (
          <Section
            title={t('Phiếu chờ nhập kho')}
            count={documents.data ? drafts.length : undefined}
            icon={<Clipboard size={18} color="$actionTextThemed" />}
          >
            {documents.isPending && <LoadingSkeleton rows={3} />}
            {documents.isError && (
              <Failure
                eventKey={documents.error}
                text={errorText(documents.error)}
                status={documents.data ? undefined : t('Chưa tải được phiếu nhập.')}
                onRetry={() => void documents.refetch()}
              />
            )}
            {documents.isSuccess && drafts.length === 0 && (
              <MobileEmptyCard
                icon={<Clipboard size={22} color="$actionTextThemed" />}
                title={search.trim() ? t('Không tìm thấy phiếu nhập phù hợp.') : t('Không có phiếu nhập nháp nào.')}
                hint={
                  search.trim()
                    ? t('Thử mã phiếu hoặc tên mặt hàng khác, hoặc xóa tìm kiếm để xem phiếu chờ nhập kho.')
                    : t('Phiếu nhập ở trạng thái nháp sẽ hiển thị tại đây khi được tạo.')
                }
              />
            )}
            <Stack gap={10}>
              {draftPaging.rows.map((document) => (
                <Card key={document.id} gap={6} padding={12} {...mobileListCardFrame}>
                  <XStack gap={8} alignItems="center">
                    <Clipboard size={18} color="$mobileTextSecondary" />
                    <Text flex={1} fontSize={14} lineHeight={20} fontWeight="600" color="$mobileTextPrimary">
                      {document.code}
                    </Text>
                    <StatusPill compact tone="neutral">
                      {t('Nháp')}
                    </StatusPill>
                  </XStack>
                  <Text fontSize={14} lineHeight={20} color="$mobileTextSecondary">
                    {lines(document)}
                  </Text>
                  <XStack gap={10} alignItems="baseline" justifyContent="space-between">
                    <Text fontSize={14} color="$mobileTextSecondary">
                      {formatBusinessDate(document.documentDate, dateLocale)}
                    </Text>
                    <Text
                      flexShrink={1}
                      textAlign="right"
                      fontSize={14}
                      lineHeight={19}
                      fontWeight="600"
                      color="$mobileTextPrimary"
                    >
                      {formatMobileMoney(document.total, dateLocale, t)}
                    </Text>
                  </XStack>
                </Card>
              ))}
            </Stack>
            <Stack paddingBottom={48}>
              <Pagination
                page={draftPaging.page}
                size={draftPaging.size}
                total={draftPaging.total}
                onPage={draftPaging.setPage}
              />
            </Stack>
          </Section>
        )}
      </ListLayout>
    </Stack>
  );
}
