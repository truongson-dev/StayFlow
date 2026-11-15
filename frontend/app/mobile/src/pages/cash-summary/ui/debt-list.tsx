import { useMemo } from 'react';
import { Card, Stack, StatusPill, Text, XStack, useCalendarFormat } from '@di/ui';
import { Pagination, usePagination } from '@di/ui/pager.native';
import { isDebtOverdue, type Debt, type DebtKind } from '@repo/entities/debt';
import { formatMobileMoney, mobileListCardFrame, useMobileText } from '../../../shared/lib';
import { CashDirectionIcon, SummaryMoney } from '../../../widgets/home-back-office';
import { debtKindLabels } from '../lib/cash-summary-labels';
import { openDebts } from '../lib/cash-summary-view';
import { CashSummaryEmptyCard } from './cash-summary-empty-card';

/** One mobile list of open debts; the overview cards keep their unfiltered totals. */
export function DebtList({
  debts,
  kind,
  search,
  overdue,
  today,
}: {
  debts: readonly Debt[];
  kind: 'all' | DebtKind;
  search: string;
  overdue: boolean;
  today: string;
}) {
  const { t, dateLocale } = useMobileText();
  const rows = useMemo(
    () =>
      openDebts(debts).filter(
        (debt) =>
          (kind === 'all' || debt.kind === kind) &&
          `${debt.partyName} ${debt.code}`
            .toLocaleLowerCase(dateLocale)
            .includes(search.trim().toLocaleLowerCase(dateLocale)) &&
          (!overdue || isDebtOverdue(debt, today)),
      ),
    [debts, kind, search, overdue, today, dateLocale],
  );
  const paging = usePagination(rows, 20);
  return (
    <Stack gap={10} paddingTop={4} paddingBottom={48}>
      <Text fontSize={15} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
        {t('Danh sách công nợ')}
      </Text>
      {(search.trim() || overdue) && (
        <Text fontSize={14} color="$muted">
          {t('Tổng công nợ chưa tất toán, không đổi theo bộ lọc.')}
        </Text>
      )}
      {rows.length === 0 ? (
        <CashSummaryEmptyCard tab="debts" kind={kind} search={search} overdue={overdue} />
      ) : (
        <Stack gap={10}>
          {paging.rows.map((debt) => (
            <Card key={debt.id} padding={12} {...mobileListCardFrame}>
              <DebtRow debt={debt} today={today} />
            </Card>
          ))}
        </Stack>
      )}
      <Pagination page={paging.page} size={paging.size} total={paging.total} onPage={paging.setPage} />
    </Stack>
  );
}

function DebtRow({ debt, today }: { debt: Debt; today: string }) {
  const { t, dateLocale } = useMobileText();
  const calendar = useCalendarFormat(dateLocale);
  return (
    <Stack gap={10}>
      <Stack minWidth={0} gap={5}>
        <Text numberOfLines={2} fontSize={14} lineHeight={20} fontWeight="600" color="$mobileTextPrimary">
          {debt.partyName}
        </Text>
        <XStack gap={8} alignItems="center">
          <CashDirectionIcon direction={debt.kind === 'AR' ? 'IN' : 'OUT'} size={14} />
          <Text flex={1} minWidth={0} fontSize={14} lineHeight={20} color="$mobileTextSecondary">
            {t(debtKindLabels[debt.kind])} · {debt.code}
          </Text>
          {isDebtOverdue(debt, today) && (
            <Stack flexShrink={0}>
              <StatusPill compact tone="warning">
                {t('Quá hạn')}
              </StatusPill>
            </Stack>
          )}
        </XStack>
      </Stack>
      <XStack
        gap={12}
        paddingTop={10}
        borderTopWidth={0.5}
        borderColor="$mobileBorderMuted"
        alignItems="center"
        justifyContent="space-between"
      >
        <Text flex={1} minWidth={0} fontSize={14} lineHeight={20} color="$mobileTextSecondary">
          {debt.dueDate ? t('Hạn {0}', calendar.short(debt.dueDate)) : t('Không có hạn')}
        </Text>
        <Stack flexShrink={1} minWidth={0} maxWidth="70%" alignItems="flex-end" justifyContent="center">
          <SummaryMoney
            value={formatMobileMoney(debt.remaining, dateLocale, t)}
            fontSize={15}
            unitFontSize={15}
            textAlign="right"
          />
        </Stack>
      </XStack>
    </Stack>
  );
}
