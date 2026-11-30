import { useQuery } from '@tanstack/react-query';
import { Card, LoadFailedState, LoadingSkeleton, Stack, StatusPill, Text, ToastNotice, XStack } from '@di/ui';
import { Pagination, usePagination } from '@di/ui/pager.native';
import { cashEntryCollectionQueryOptions, type CashBookDependencies, type CashEntry } from '@repo/entities/cash-book';
import {
  developmentPreviewEnabled,
  formatMobileMoney,
  mobileListCardFrame,
  useMobileIconFrame,
  useMobileText,
} from '../../../shared/lib';
import { CashDirectionIcon, developmentCashEntries, SummaryMoney } from '../../../widgets/home-back-office';
import { cashGroupLabels, paymentMethodLabels } from '../lib/cash-summary-labels';
import { CashSummaryEmptyCard } from './cash-summary-empty-card';

/** Mounted only for the readable cash tab after Finance supplies its accounting date. */
export function CashEntryList({
  dependencies,
  businessDate,
}: {
  dependencies: CashBookDependencies;
  businessDate: string;
}) {
  const { t, errorText } = useMobileText();
  const entries = useQuery({
    ...cashEntryCollectionQueryOptions(dependencies, { from: businessDate, to: businessDate }),
    retry: false,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const liveEntries = entries.isPlaceholderData ? undefined : entries.data;
  const usingPreview = developmentPreviewEnabled && !entries.isPending && (!liveEntries || liveEntries.length === 0);
  const entryItems = usingPreview ? developmentCashEntries(businessDate) : (liveEntries ?? []);
  const paging = usePagination(entryItems, 20);
  const retry = () => void entries.refetch();
  return (
    <Stack gap={12} paddingTop={16} paddingBottom={48}>
      <XStack gap={12} alignItems="baseline" justifyContent="space-between">
        <Text flex={1} fontSize={15} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
          {t('Danh sách giao dịch')}
        </Text>
        {(entries.data !== undefined || usingPreview) && (
          <Text flexShrink={1} textAlign="right" fontSize={12} lineHeight={18} color="$mobileTextSecondary">
            {t('{0} giao dịch', entryItems.length)}
          </Text>
        )}
      </XStack>
      {entries.isPending && !usingPreview && <LoadingSkeleton rows={3} />}
      {entries.isError && (
        <>
          <ToastNotice tone="error" eventKey={entries.error} action={{ label: t('Thử lại'), onPress: retry }}>
            {errorText(entries.error)}
          </ToastNotice>
          {!entryItems.length && <LoadFailedState message={t('Chưa tải được danh sách giao dịch.')} onRetry={retry} />}
        </>
      )}
      {(entries.data !== undefined || usingPreview) &&
        (entryItems.length === 0 ? (
          <CashSummaryEmptyCard tab="cash" />
        ) : (
          <>
            <Stack gap={10}>
              {paging.rows.map((entry) => (
                <Card key={entry.id} {...mobileListCardFrame}>
                  <CashEntryRow entry={entry} />
                </Card>
              ))}
            </Stack>
            <Pagination page={paging.page} total={paging.total} size={paging.size} onPage={paging.setPage} />
          </>
        ))}
    </Stack>
  );
}

function CashEntryRow({ entry }: { entry: CashEntry }) {
  const { t, dateLocale, formatClock } = useMobileText();
  const received = entry.direction === 'IN';
  const voided = entry.status === 'VOID';
  const { darkFrame } = useMobileIconFrame(
    voided ? 'mobileTextSecondary' : received ? 'operationsSuccessTextThemed' : 'operationsDangerTextThemed',
  );
  const note = entry.note?.trim();
  return (
    <XStack gap={12} padding="$lg" alignItems="center">
      <Stack
        width={36}
        height={36}
        flexShrink={0}
        borderRadius="$circle"
        alignItems="center"
        justifyContent="center"
        backgroundColor={
          voided
            ? '$mobileSurfaceMuted'
            : received
              ? '$operationsSuccessSurfaceThemed'
              : '$operationsDangerSurfaceThemed'
        }
        $theme-dark={darkFrame}
      >
        <CashDirectionIcon direction={entry.direction} muted={voided} size={18} />
      </Stack>
      <Stack flex={1} minWidth={0} gap={5}>
        <Text
          minWidth={0}
          fontSize={14}
          lineHeight={20}
          fontWeight="600"
          color={voided ? '$mobileTextSecondary' : '$mobileTextPrimary'}
        >
          {t(cashGroupLabels[entry.group])}
        </Text>
        {note && (
          <Text fontSize={13} lineHeight={19} color={voided ? '$mobileTextSecondary' : '$mobileTextPrimary'}>
            {note}
          </Text>
        )}
        <Text fontSize={12} lineHeight={18} color="$mobileTextSecondary">
          {received ? t('Thu') : t('Chi')} · {formatClock(entry.createdAt)} · {t(paymentMethodLabels[entry.method])}
        </Text>
        {(voided || entry.voidOfId !== null) && (
          <XStack gap={6} flexWrap="wrap">
            {voided && (
              <StatusPill tone="neutral" compact>
                {t('Đã hủy')}
              </StatusPill>
            )}
            {entry.voidOfId !== null && (
              <StatusPill tone="neutral" compact>
                {t('Phiếu đảo')}
              </StatusPill>
            )}
          </XStack>
        )}
        {voided && entry.voidReason && (
          <Text fontSize={12} lineHeight={18} color="$mobileTextSecondary">
            {t('Lý do hủy: {0}', entry.voidReason)}
          </Text>
        )}
      </Stack>
      <Stack flexShrink={1} minWidth={0} maxWidth="45%" justifyContent="center" alignItems="flex-end">
        <SummaryMoney
          value={`${received ? '+' : '−'}${formatMobileMoney(entry.amount, dateLocale, t)}`}
          fontSize={15}
          unitFontSize={15}
          muted={voided}
          textAlign="right"
        />
      </Stack>
    </XStack>
  );
}
