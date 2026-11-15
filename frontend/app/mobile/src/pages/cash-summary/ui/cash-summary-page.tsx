import { ListLayout } from '@di/ui/list-layout.native';
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ToastNotice, LoadFailedState, LoadingSkeleton, Stack, Text, XStack, useCalendarFormat } from '@di/ui';
import { currentCashSummaryQueryOptions } from '@repo/entities/cash-book';
import { debtCollectionQueryOptions } from '@repo/entities/debt';
import type { HttpClient } from '@repo/shared/api';
import { developmentPreviewEnabled, formatMobileMoney, useMobileText } from '../../../shared/lib';
import {
  BackOfficeMetricCard,
  DailyCashSummaryCard,
  developmentCashSummary,
  developmentDebts,
} from '../../../widgets/home-back-office';
import { debtKindLabels } from '../lib/cash-summary-labels';
import { debtSections } from '../lib/cash-summary-view';
import { CashEntryList } from './cash-entry-list';
import { DebtFilterBar } from './debt-filter-bar';
import { DebtList } from './debt-list';
import { MobileListTabs } from '../../../widgets/mobile-list-tabs';
import { DebtSearchField } from './debt-search-field';

type Dependencies = { client: HttpClient; sessionScope: string; accommodationId: string };

function Section({ title, total, children }: { title?: string; total?: string; children: ReactNode }) {
  return (
    <Stack gap={4} paddingTop={12}>
      {(title || total) && (
        <XStack
          gap={10}
          alignItems="baseline"
          paddingBottom={8}
          borderBottomWidth={0.5}
          borderColor="$mobileBorderMuted"
        >
          <Text flex={1} minWidth={0} fontSize={14} lineHeight={18} fontWeight="600" color="$mobileTextPrimary">
            {title}
          </Text>
          {total !== undefined && (
            <Text fontSize={14} lineHeight={18} fontWeight="600" color="$mobileTextPrimary">
              {total}
            </Text>
          )}
        </XStack>
      )}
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

/**
 * Read-only accounting-day cash book and one debt list, with separate receivable and payable totals.
 * Debt aging uses the hotel's calendar [today], independently of the accounting date returned by Finance.
 */
export function CashSummaryPage({
  dependencies,
  today,
  canReadCash,
  canReadDebts,
  initialTab = 'cash',
}: {
  dependencies: Dependencies;
  today: string;
  canReadCash: boolean;
  canReadDebts: boolean;
  initialTab?: 'cash' | 'debts';
}) {
  const { t, errorText, dateLocale } = useMobileText();
  const calendar = useCalendarFormat(dateLocale);
  const cash = useQuery({ ...currentCashSummaryQueryOptions(dependencies), enabled: canReadCash });
  const debts = useQuery({ ...debtCollectionQueryOptions(dependencies), enabled: canReadDebts });
  const previewReady = developmentPreviewEnabled && !cash.isPending && !debts.isPending;
  const liveCash = cash.isPlaceholderData ? undefined : cash.data;
  const cashData = liveCash ?? (previewReady ? developmentCashSummary(today) : undefined);
  const liveDebts = debts.isPlaceholderData ? undefined : debts.data;
  const debtsData = liveDebts ?? (previewReady ? developmentDebts(today) : undefined);
  const money = (amount: number) => formatMobileMoney(amount, dateLocale, t);
  const sections = useMemo(() => (debtsData ? debtSections(debtsData) : []), [debtsData]);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<'all' | 'AR' | 'AP'>('all');
  const [overdue, setOverdue] = useState(false);
  const [view, setView] = useState<'cash' | 'debts'>(
    initialTab === 'debts' && canReadDebts ? 'debts' : canReadCash ? 'cash' : 'debts',
  );
  const showCash = canReadCash && (!canReadDebts || view === 'cash');
  const showDebts = canReadDebts && (!canReadCash || view === 'debts');
  const tabs = [
    { value: 'cash', label: t('Sổ quỹ') },
    { value: 'debts', label: t('Công nợ') },
  ] as const;
  return (
    <Stack flex={1} minHeight={0}>
      {canReadCash && canReadDebts && (
        <MobileListTabs
          label={t('Thu chi & công nợ')}
          appearance="segmented"
          value={view}
          onChange={(value) => setView(value as 'cash' | 'debts')}
          items={tabs}
        />
      )}
      <ListLayout resetKey={`${view}:${search}:${kind}:${overdue}`}>
        {showCash && (
          <Section>
            {cash.isPending && !cashData && <LoadingSkeleton rows={3} />}
            {cash.isError && (
              <Failure
                eventKey={cash.error}
                text={errorText(cash.error)}
                status={cashData ? undefined : t('Chưa tải được sổ quỹ.')}
                onRetry={() => void cash.refetch()}
              />
            )}
            {cashData && (
              <>
                <DailyCashSummaryCard
                  receivedValue={money(cashData.summary.totalIn)}
                  paidValue={money(cashData.summary.totalOut)}
                  accountingDate={calendar.short(cashData.businessDate)}
                  netValue={money(cashData.summary.net)}
                />
                <CashEntryList
                  key={cashData.businessDate}
                  dependencies={dependencies}
                  businessDate={cashData.businessDate}
                />
              </>
            )}
          </Section>
        )}
        {showDebts && (
          <Stack gap={12} paddingTop={12}>
            {debtsData && (
              <>
                <Text fontSize={14} lineHeight={20} color="$mobileTextSecondary">
                  {t('Ngày lịch {0}', calendar.short(today))}
                </Text>
                <XStack gap={12}>
                  {sections.map((section) => (
                    <BackOfficeMetricCard
                      key={section.kind}
                      kind={section.kind === 'AR' ? 'receivable' : 'payable'}
                      value={money(section.total)}
                      label={t(debtKindLabels[section.kind])}
                    />
                  ))}
                </XStack>
              </>
            )}
            <DebtSearchField value={search} onChange={setSearch} />
            <DebtFilterBar kind={kind} overdue={overdue} onKindChange={setKind} onOverdueChange={setOverdue} />
            {!debtsData && (
              <Section title={t('Công nợ chưa tất toán')}>
                {debts.isPending && <LoadingSkeleton rows={3} />}
                {debts.isError && (
                  <Failure
                    eventKey={debts.error}
                    text={errorText(debts.error)}
                    status={t('Chưa tải được công nợ.')}
                    onRetry={() => void debts.refetch()}
                  />
                )}
              </Section>
            )}
            {debtsData && (
              <Stack gap={4}>
                {debts.isError && (
                  <Failure
                    eventKey={debts.error}
                    text={errorText(debts.error)}
                    status={undefined}
                    onRetry={() => void debts.refetch()}
                  />
                )}
                <DebtList debts={debtsData} kind={kind} search={search} overdue={overdue} today={today} />
              </Stack>
            )}
          </Stack>
        )}
      </ListLayout>
    </Stack>
  );
}
