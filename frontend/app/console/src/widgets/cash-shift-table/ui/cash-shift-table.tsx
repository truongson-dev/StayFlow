import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useMemo, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  LoadFailedState,
  ToastNotice,
  DateRangePicker,
  StatusPill,
  Text,
  XStack,
  YStack,
  useCalendarFormat,
} from '@di/ui';
import { surfaceStyles as surface, usePagination, Pagination } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney, zonedTime } from '@repo/shared/lib';
import {
  cashShiftHistoryQueryOptions,
  currentCashShiftQueryOptions,
  type CashShift,
  type CashShiftMode,
} from '@repo/entities/cash-shift';
import { actorLabel, contentColumnWidth, requestError, useMonthToDate } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { ListEmptyState } from '@/shared/ui';
import { cashShiftVariance } from '../lib/cash-shift-view';

/**
 * Read-only view of the front desk cash shifts: the shift open now and the history of the range. Opening and closing
 * stay at the reception desk. Times are shown in the hotel time zone.
 */
interface CashShiftTableProps {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  /** IANA zone of the hotel. */
  timeZone: string;
  staffNames: ReadonlyMap<string, string>;
  /** Opens one shift's detail; the date of each row is its link. */
  onOpenShift?: (id: string) => void;
}

export function CashShiftTable(props: CashShiftTableProps) {
  const { t, message } = useConsoleText();
  const current = useQuery(currentCashShiftQueryOptions(props.client, props.sessionScope, props.accommodationId));
  const retry = () => void current.refetch();
  return (
    <YStack gap={16} minWidth={0}>
      {current.isError && (
        <ToastNotice eventKey={current.error} action={{ label: t('Thử lại'), onPress: retry }}>
          {message(requestError(current.error))}
        </ToastNotice>
      )}
      {current.data ? (
        <CashShiftHistory
          key={`${props.sessionScope}:${props.accommodationId}`}
          {...props}
          today={current.data.businessDate}
          mode={current.data.mode}
          open={current.data.shift}
        />
      ) : current.isError ? (
        <LoadFailedState message={t('Chưa tải được ngày kế toán.')} onRetry={retry} />
      ) : (
        <Text muted>{t('Đang tải ngày kế toán…')}</Text>
      )}
    </YStack>
  );
}

function CashShiftHistory({
  today,
  mode,
  open,
  timeZone,
  staffNames,
  onOpenShift,
  ...props
}: CashShiftTableProps & { today: string; mode: CashShiftMode; open: CashShift | null }) {
  const { t, intl } = useConsoleText();
  const calendar = useCalendarFormat(intl);
  const [range, setRange] = useMonthToDate(today);
  const query = useQuery(
    cashShiftHistoryQueryOptions(props.client, props.sessionScope, props.accommodationId, {
      from: range.start,
      to: range.end,
    }),
  );
  const rows = useMemo(
    () => [...(query.data ?? [])].sort((a, b) => b.openedAt.localeCompare(a.openedAt)),
    [query.data],
  );
  const paging = usePagination(rows);
  const money = (amount: number | null) => (amount === null ? '—' : formatMoney(amount, intl));
  // A closed shift reads Khớp or what is missing or extra; one still open has no count yet.
  const varianceView = (shift: CashShift) => {
    const variance = cashShiftVariance(shift);
    if (variance.kind === 'open')
      return shift.overdue
        ? { label: t('Quá ngày'), tone: 'danger' as const }
        : { label: t('Đang mở'), tone: 'neutral' as const };
    if (variance.kind === 'match') return { label: t('Khớp'), tone: 'success' as const };
    const amount = formatMoney(variance.amount, intl);
    return {
      label: variance.kind === 'short' ? t('Thiếu {0}', amount) : t('Thừa {0}', amount),
      tone: 'danger' as const,
    };
  };
  return (
    <YStack gap={16} minWidth={0}>
      {open && (
        <section className={surface.card} aria-label={t('Ca đang mở')}>
          <YStack gap={16} minWidth={0}>
            <YStack gap={4} minWidth={0}>
              <XStack alignItems="center" columnGap={10} flexWrap="wrap">
                <Text fontSize={18} fontWeight="600">
                  {t('Ca đang mở')}
                </Text>
                {open.overdue && (
                  <StatusPill compact tone="danger">
                    {t('Quá ngày')}
                  </StatusPill>
                )}
              </XStack>
              <Text muted fontSize={14}>
                {t(
                  'Ca {0} · {1} · mở lúc {2}',
                  open.sequence,
                  actorLabel(open.openedBy, staffNames, t),
                  zonedTime(open.openedAt, timeZone),
                )}
              </Text>
            </YStack>
            <XStack flexWrap="wrap" alignItems="center" columnGap={24} rowGap={16} minWidth={0}>
              <Figure label={t('Đầu ca')} value={money(open.openingCash)} />
              <Step sign="+">
                <Figure label={t('Thu')} value={money(open.cashIn)} />
              </Step>
              <Step sign="−">
                <Figure label={t('Chi')} value={money(open.cashOut)} />
              </Step>
              <Step sign="=">
                <Figure label={t('Phải có trong két')} value={money(open.expectedCash)} large />
              </Step>
            </XStack>
          </YStack>
        </section>
      )}
      <div data-console-toolbar="true" className={surface.toolbarRow}>
        <div className={surface.filterRange}>
          <DateRangePicker label={t('Khoảng ngày')} value={range} max={today} onValueChange={setRange} />
        </div>
      </div>
      {query.isPending && (
        <div className={surface.state}>
          <Text muted>{t('Đang tải ca thu ngân…')}</Text>
        </div>
      )}
      {query.isError && (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: () => void query.refetch() }} eventKey={query.error}>
            {t('Không tải được ca thu ngân.')}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được ca thu ngân.')} onRetry={() => void query.refetch()} />
        </>
      )}
      {query.isSuccess && (
        <section className={surface.list} aria-label={t('Ca thu ngân')}>
          <div className={surface.tableFlat}>
            <DataTable
              fit
              appearance="flat"
              label={t('Ca thu ngân')}
              emptyState={
                mode === 'OFF' ? (
                  <ListEmptyState
                    title={t('Cơ sở không dùng ca thu ngân')}
                    message={t('Thu tiền mặt không cần mở ca nên không có ca nào để theo dõi.')}
                  />
                ) : (
                  <ListEmptyState
                    title={t('Chưa có ca thu ngân trong khoảng ngày này')}
                    message={t('Theo dõi tiền đầu ca, thu chi tiền mặt và chênh lệch của từng ca.')}
                    note={t('Ca được mở và đóng tại quầy lễ tân.')}
                  />
                )
              }
              rows={paging.rows}
              rowKey={(shift) => shift.id}
              columns={[
                {
                  key: 'date',
                  title: t('Ngày'),
                  width: 130,
                  minWidth: contentColumnWidth(
                    t('Ngày'),
                    paging.rows.map((shift) => calendar.short(shift.businessDate)),
                  ),
                  render: (shift) =>
                    onOpenShift ? (
                      <Button
                        intent="link"
                        height="auto"
                        justifyContent="flex-start"
                        accessibilityLabel={t('Mở chi tiết ca {0}', shift.sequence)}
                        onPress={() => onOpenShift(shift.id)}
                      >
                        <Text color="$actionTextThemed" fontSize={14}>
                          {calendar.short(shift.businessDate)}
                        </Text>
                      </Button>
                    ) : (
                      <Text fontSize={14}>{calendar.short(shift.businessDate)}</Text>
                    ),
                },
                {
                  key: 'shift',
                  title: t('Ca'),
                  width: 90,
                  render: (shift) => <Text fontSize={14}>{t('Ca {0}', shift.sequence)}</Text>,
                },
                {
                  key: 'person',
                  title: t('Người'),
                  width: 200,
                  render: (shift) => (
                    <Text fontSize={14} numberOfLines={1}>
                      {actorLabel(shift.openedBy, staffNames, t)}
                    </Text>
                  ),
                },
                {
                  key: 'expected',
                  title: t('Phải có'),
                  width: 160,
                  minWidth: contentColumnWidth(
                    t('Phải có'),
                    paging.rows.map((shift) => money(shift.expectedCash)),
                  ),
                  align: 'right',
                  render: (shift) => <Text fontSize={14}>{money(shift.expectedCash)}</Text>,
                },
                {
                  key: 'counted',
                  title: t('Đếm được'),
                  width: 160,
                  minWidth: contentColumnWidth(
                    t('Đếm được'),
                    paging.rows.map((shift) => money(shift.countedCash)),
                  ),
                  align: 'right',
                  render: (shift) => <Text fontSize={14}>{money(shift.countedCash)}</Text>,
                },
                {
                  key: 'variance',
                  title: t('Lệch'),
                  width: 190,
                  minWidth: contentColumnWidth(
                    t('Lệch'),
                    paging.rows.map((shift) => varianceView(shift).label),
                    { extra: 28 },
                  ),
                  render: (shift) => {
                    const view = varianceView(shift);
                    return (
                      <StatusPill compact tone={view.tone}>
                        {view.label}
                      </StatusPill>
                    );
                  },
                },
              ]}
            />
          </div>
          <div data-console-toolbar="true" className={surface.footer}>
            <span>{t('{0} ca', rows.length)}</span>
            <Pagination
              page={paging.page}
              total={paging.total}
              size={paging.size}
              onPage={paging.setPage}
              label={t('Phân trang ca thu ngân')}
            />
          </div>
        </section>
      )}
    </YStack>
  );
}

function Figure({ label, value, large = false }: { label: string; value: string; large?: boolean }) {
  return (
    <YStack gap={4} minWidth={0}>
      <Text muted fontSize={large ? 14 : 13}>
        {label}
      </Text>
      <Text fontSize={large ? 26 : 20} fontWeight="700">
        {value}
      </Text>
    </YStack>
  );
}

/** An operator stays with the figure it leads, so a narrow screen wraps between steps, never inside one. */
function Step({ sign, children }: { sign: '+' | '−' | '='; children: ReactNode }) {
  return (
    <XStack alignItems="center" columnGap={24} minWidth={0}>
      <div aria-hidden="true">
        <Text muted fontSize={22}>
          {sign}
        </Text>
      </div>
      {children}
    </XStack>
  );
}
