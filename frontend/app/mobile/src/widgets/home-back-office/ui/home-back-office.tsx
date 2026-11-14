import { useQuery } from '@tanstack/react-query';
import { LoadFailedState, LoadingSkeleton, Stack, Text, XStack } from '@di/ui';
import { currentCashSummaryQueryOptions } from '@repo/entities/cash-book';
import { debtSummaryQueryOptions } from '@repo/entities/debt';
import { catalogItemCollectionQueryOptions } from '@repo/entities/inventory';
import type { HttpClient } from '@repo/shared/api';
import { formatBusinessDate } from '@repo/shared/lib';
import { developmentPreviewEnabled, formatMobileSummaryMoney, useMobileText } from '../../../shared/lib';
import {
  developmentCashSummary,
  developmentDebtSummary,
  developmentLowStockCatalogItems,
} from '../lib/home-back-office-preview';
import { lowStockItems } from '../lib/low-stock';
import { BackOfficeMetricCard } from './back-office-metric-card';
import { DailyCashSummaryCard } from './daily-cash-summary-card';

type Dependencies = { client: HttpClient; sessionScope: string; accommodationId: string };

/** Permission-gated management overview. Finance keeps its own open accounting date. */
export function HomeManagementSummary({
  dependencies,
  owner,
  cashSummary,
  onInventory,
  showPayables = false,
  attentionOnPrimary = false,
  today,
}: {
  dependencies: Dependencies;
  owner: boolean;
  cashSummary?: { canReadCash: boolean; canReadDebts: boolean; onOpen: () => void; onOpenDebts: () => void };
  onInventory?: () => void;
  showPayables?: boolean;
  attentionOnPrimary?: boolean;
  today?: string;
}) {
  const { t, dateLocale } = useMobileText();
  const cash = useQuery({ ...currentCashSummaryQueryOptions(dependencies), enabled: !!cashSummary?.canReadCash });
  const debts = useQuery({ ...debtSummaryQueryOptions(dependencies), enabled: !!cashSummary?.canReadDebts });
  const inventory = useQuery({
    ...catalogItemCollectionQueryOptions(dependencies, { type: 'GOODS', low: true }),
    enabled: !!onInventory,
  });
  const previewReady = developmentPreviewEnabled && !cash.isPending && !debts.isPending && !inventory.isPending;
  const currentDay = today ?? new Date().toISOString().slice(0, 10);
  const liveCash = cash.isPlaceholderData ? undefined : cash.data;
  const cashData = cashSummary?.canReadCash
    ? (liveCash ?? (previewReady ? developmentCashSummary(currentDay) : undefined))
    : undefined;
  const liveDebts = debts.isPlaceholderData ? undefined : debts.data;
  const debtData = cashSummary?.canReadDebts
    ? (liveDebts ?? (previewReady ? developmentDebtSummary(currentDay) : undefined))
    : undefined;
  const liveInventory = inventory.isPlaceholderData ? undefined : inventory.data;
  const inventoryItems =
    liveInventory ?? (previewReady ? developmentLowStockCatalogItems(dependencies.accommodationId) : undefined);
  const money = (amount: number) => formatMobileSummaryMoney(amount, dateLocale, t);
  const low = inventoryItems ? lowStockItems(inventoryItems).length : undefined;
  const hasContent = Boolean(cashData || debtData || (onInventory && low !== undefined));
  const loading =
    !hasContent &&
    ((cashSummary?.canReadCash && cash.isPending) ||
      (cashSummary?.canReadDebts && debts.isPending) ||
      (onInventory && inventory.isPending));
  const failed =
    !hasContent &&
    ((cashSummary?.canReadCash && cash.isError) ||
      (cashSummary?.canReadDebts && debts.isError) ||
      (onInventory && inventory.isError));
  if (!cashSummary && !onInventory) return null;
  const debtCards = [
    ...(debtData && cashSummary
      ? [
          <BackOfficeMetricCard
            key="receivable"
            kind="receivable"
            accessibilityLabel={t('Phải thu (tổng)')}
            value={money(debtData.items.find((item) => item.kind === 'AR')?.totalRemaining ?? 0)}
            label={t('Phải thu')}
            onPress={cashSummary.onOpenDebts}
          />,
          ...(showPayables
            ? [
                <BackOfficeMetricCard
                  key="payable"
                  kind="payable"
                  accessibilityLabel={t('Phải trả (tổng)')}
                  value={money(debtData.items.find((item) => item.kind === 'AP')?.totalRemaining ?? 0)}
                  label={t('Phải trả')}
                  onPress={cashSummary.onOpenDebts}
                />,
              ]
            : []),
        ]
      : []),
  ];
  const attention = (
    <Stack gap={12}>
      <Text
        fontSize={15}
        lineHeight={20}
        fontWeight="bold"
        color={attentionOnPrimary ? '$surfaceWhite' : '$mobileTextPrimary'}
      >
        {t('Cần quan tâm')}
      </Text>
      {debtCards.length > 0 && <XStack gap={12}>{debtCards}</XStack>}
      {onInventory && low !== undefined && (
        <BackOfficeMetricCard
          kind="stock"
          accessibilityLabel={t('Hàng sắp hết')}
          value={t('{0} mặt hàng', low)}
          label={t('Hàng sắp hết')}
          onPress={onInventory}
        />
      )}
    </Stack>
  );
  return (
    <Stack gap={14}>
      {loading && <LoadingSkeleton rows={2} />}
      {failed && (
        <LoadFailedState
          message={t('Chưa tải được số liệu tổng quan.')}
          onRetry={() => {
            if (cashSummary?.canReadCash) void cash.refetch();
            if (cashSummary?.canReadDebts) void debts.refetch();
            if (onInventory) void inventory.refetch();
          }}
        />
      )}
      {owner && (debtData || (onInventory && low !== undefined)) && attention}
      {cashData && cashSummary && (
        <DailyCashSummaryCard
          receivedValue={money(cashData.summary.totalIn)}
          paidValue={money(cashData.summary.totalOut)}
          accountingDate={formatBusinessDate(cashData.businessDate, dateLocale)}
          onPress={cashSummary.onOpen}
        />
      )}
      {!owner && (debtData || (onInventory && low !== undefined)) && attention}
    </Stack>
  );
}
