import { consoleSummaryStyles as summaryCards } from '@/shared/ui';
import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  DateRangePicker,
  FormField,
  StatusPill,
  Text,
  XStack,
  YStack,
  Plus,
  CheckCircle,
  ArrowLeft,
  ArrowRight,
  useCalendarFormat,
  Form,
  useForm,
} from '@di/ui';
import {
  DesktopOverlayClose,
  useDraftChanges,
  CardActionsMenu,
  ChoiceField,
  DesktopOverlay,
  SelectField,
  usePagination,
  StatCard,
  surfaceStyles as surface,
  Pagination,
} from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney, parseMoney, translateFieldErrors } from '@repo/shared/lib';
import {
  canVoidCashEntry,
  cashEntryCollectionQueryOptions,
  manualCashGroupsByDirection,
  cashSummaryQueryOptions,
  cashBusinessDateQueryOptions,
  paymentMethodSchema,
  type CashDirection,
  type CashEntry,
  type CashGroup,
  type PaymentMethod,
} from '@repo/entities/cash-book';
import {
  cashEntryFieldErrors,
  cashEntryFieldOrder,
  recordCashEntryMutationOptions,
} from '@repo/features/record-cash-entry';
import {
  voidCashEntryFieldErrors,
  voidCashEntryFieldOrder,
  voidCashEntryMutationOptions,
} from '@repo/features/void-cash-entry';
import {
  actorLabel,
  contentColumnWidth,
  newIdempotencyKey,
  paymentMethodLabels,
  requestError,
  useActiveScope,
  useMonthToDate,
} from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { ListEmptyState } from '@/shared/ui';
import {
  cashEntryFilter,
  cashGroupLabels,
  entryReference,
  methodNetRows,
  signedAmountText,
  type CashBookFilterState,
} from '../lib/cash-book-view';

export interface CashBookPanelProps {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
  canCreate: boolean;
  canVoid: boolean;
  staffNames: ReadonlyMap<string, string>;
}

/** Cash book: income and expense lines of a business-day range, totals by group, manual lines and voids. */
export function CashBookPanel(props: CashBookPanelProps) {
  const { t, message } = useConsoleText();
  const date = useQuery(cashBusinessDateQueryOptions(props));
  const retry = () => void date.refetch();
  return (
    <YStack gap={16} minWidth={0}>
      {date.isError && (
        <ToastNotice eventKey={date.error} action={{ label: t('Thử lại'), onPress: retry }}>
          {message(requestError(date.error))}
        </ToastNotice>
      )}
      {date.data ? (
        <CashBookContent
          key={`${props.sessionScope}:${props.accommodationId}`}
          {...props}
          today={date.data.businessDate}
          refreshDate={retry}
        />
      ) : date.isError ? (
        <LoadFailedState message={t('Chưa tải được ngày kế toán.')} onRetry={retry} />
      ) : (
        <Text muted>{t('Đang tải ngày kế toán…')}</Text>
      )}
    </YStack>
  );
}

function CashBookContent({
  today,
  refreshDate,
  canCreate,
  canVoid,
  staffNames,
  ...props
}: CashBookPanelProps & { today: string; refreshDate: () => void }) {
  const { t, intl } = useConsoleText();
  const calendar = useCalendarFormat(intl);
  const queryClient = useQueryClient();
  const getScope = useActiveScope(props.getScope);
  const deps = { ...props, getScope, queryClient };
  // The default range follows the server accounting date; midnight alone never advances it.
  const [range, setRange] = useMonthToDate(today);
  const [choice, setChoice] = useState<Omit<CashBookFilterState, 'from' | 'to'>>({
    direction: '',
    method: '',
  });
  const filter: CashBookFilterState = { ...choice, from: range.start, to: range.end };
  const entries = useQuery(cashEntryCollectionQueryOptions(deps, cashEntryFilter(filter)));
  const summary = useQuery(cashSummaryQueryOptions(deps, cashEntryFilter(filter)));
  const [recording, setRecording] = useState(false);
  const [voiding, setVoiding] = useState<CashEntry>();
  const rows = useMemo(
    () => [...(entries.data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [entries.data],
  );
  const paging = usePagination(rows);
  // The date range is the screen's scope, not a narrowing: an empty range still offers the first entry.
  const filtered = !!(choice.direction || choice.method);
  // The empty state offers the same button, so the toolbar one steps aside while the range has no entry at all.
  const first = entries.isSuccess && rows.length === 0 && !filtered;
  const voidable = canVoid && paging.rows.some(canVoidCashEntry);
  const money = (amount: number) => formatMoney(amount, intl);
  const methodLine = summary.isSuccess
    ? methodNetRows(summary.data)
        .map((row) => `${t(paymentMethodLabels[row.method] ?? row.method)} ${money(row.net)}`)
        .join(' · ')
    : '';
  const edit = (change: Partial<typeof choice>) => setChoice((current) => ({ ...current, ...change }));
  const retry = () => {
    refreshDate();
    void Promise.all([entries.refetch(), summary.refetch()]);
  };
  return (
    <YStack gap={16} minWidth={0}>
      <div data-console-toolbar="true" className={surface.toolbarRow}>
        <div className={surface.filterRange}>
          <DateRangePicker label={t('Khoảng ngày')} value={range} max={today} onValueChange={setRange} />
        </div>
        <div className={surface.filter}>
          <SelectField
            appearance="popover"
            accessibilityLabel={t('Loại phiếu')}
            value={filter.direction}
            onValueChange={(value) => edit({ direction: value as CashDirection | '' })}
            options={[
              { value: '', label: t('Thu và chi') },
              { value: 'IN', label: t('Thu') },
              { value: 'OUT', label: t('Chi') },
            ]}
          />
        </div>
        <div className={surface.filter}>
          <SelectField
            appearance="popover"
            accessibilityLabel={t('Cách trả')}
            value={filter.method}
            onValueChange={(value) => edit({ method: value as PaymentMethod | '' })}
            options={[
              { value: '', label: t('Mọi cách trả') },
              ...paymentMethodSchema.options.map((method) => ({
                value: method,
                label: t(paymentMethodLabels[method] ?? method),
              })),
            ]}
          />
        </div>
        {canCreate && !first && (
          <div data-console-toolbar="true" className={surface.toolbarActions}>
            <Button onPress={() => setRecording(true)}>
              <Plus size={16} color="$primaryForeground" />
              {t('Ghi thu chi')}
            </Button>
          </div>
        )}
      </div>
      {summary.isSuccess && (
        <>
          <div className={`${surface.miniStats} ${summaryCards.summaryCards}`}>
            <StatCard
              compact
              index={0}
              tone="success"
              icon={<ArrowLeft size={18} />}
              label={t('Tổng thu')}
              value={money(summary.data.totalIn)}
            />
            <StatCard
              compact
              index={1}
              tone="warning"
              icon={<ArrowRight size={18} />}
              label={t('Tổng chi')}
              value={money(summary.data.totalOut)}
            />
            <StatCard
              compact
              index={2}
              tone="info"
              icon={<CheckCircle size={18} />}
              label={t('Còn lại')}
              value={money(summary.data.net)}
            />
          </div>
          <Text muted fontSize={14}>
            {methodLine}
          </Text>
        </>
      )}
      {(entries.isPending || summary.isPending) && (
        <div className={surface.state}>
          <Text muted>{t('Đang tải sổ quỹ…')}</Text>
        </div>
      )}
      {(entries.isError || summary.isError) && (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: retry }} eventKey={entries.error ?? summary.error}>
            {t('Không tải được sổ quỹ.')}
          </ToastNotice>
          {/* R7-console-02: the failed load stays explained on the screen once the toast is closed. */}
          <LoadFailedState message={t('Chưa tải được sổ quỹ.')} onRetry={retry} />
        </>
      )}
      {entries.isSuccess && (
        <section className={surface.list} aria-label={t('Sổ quỹ')}>
          <div className={surface.tableFlat}>
            <DataTable
              fit
              appearance="flat"
              label={t('Sổ quỹ')}
              filtered={filtered}
              emptyState={
                <ListEmptyState
                  title={t('Chưa có phiếu trong khoảng ngày này')}
                  message={t('Theo dõi các khoản thu và khoản chi của cơ sở.')}
                  step={
                    canCreate
                      ? {
                          hint: t('Bắt đầu bằng phiếu thu hoặc chi đầu tiên.'),
                          label: t('Ghi thu chi'),
                          onPress: () => setRecording(true),
                        }
                      : undefined
                  }
                />
              }
              rows={paging.rows}
              rowKey={(entry) => entry.id}
              columns={[
                {
                  key: 'date',
                  title: t('Ngày'),
                  width: 120,
                  minWidth: contentColumnWidth(
                    t('Ngày'),
                    paging.rows.map((entry) => calendar.short(entry.businessDate)),
                  ),
                  render: (entry) => (
                    <Text fontSize={14} muted={entry.status === 'VOID'}>
                      {calendar.short(entry.businessDate)}
                    </Text>
                  ),
                },
                {
                  key: 'item',
                  title: t('Khoản'),
                  // The group names the item; the document code (booking, supplier payment) or the writer's note
                  // sits under it. A voided line stays muted and says why it was cancelled.
                  width: 280,
                  render: (entry) => {
                    const voided = entry.status === 'VOID';
                    const reference = entryReference(entry);
                    return (
                      <YStack minWidth={0}>
                        <XStack alignItems="center" columnGap={8} flexWrap="wrap" minWidth={0}>
                          <Text fontSize={14} muted={voided} numberOfLines={1}>
                            {t(cashGroupLabels[entry.group])}
                          </Text>
                          {voided && (
                            <StatusPill compact tone="neutral">
                              {t('Đã hủy')}
                            </StatusPill>
                          )}
                        </XStack>
                        {reference && (
                          <Text fontSize={13} muted numberOfLines={2}>
                            {reference}
                          </Text>
                        )}
                        {voided && entry.voidReason && (
                          <Text fontSize={13} muted numberOfLines={2}>
                            {t('Lý do hủy: {0}', entry.voidReason)}
                          </Text>
                        )}
                      </YStack>
                    );
                  },
                },
                {
                  key: 'amount',
                  title: t('Số tiền'),
                  width: 170,
                  minWidth: contentColumnWidth(
                    t('Số tiền'),
                    paging.rows.map((entry) => signedAmountText(entry, money(entry.amount))),
                  ),
                  align: 'right',
                  render: (entry) => (
                    <Text
                      fontSize={14}
                      fontWeight="600"
                      color={
                        entry.status === 'VOID'
                          ? undefined
                          : entry.direction === 'IN'
                            ? '$desktopSuccessText'
                            : '$desktopDangerText'
                      }
                      muted={entry.status === 'VOID'}
                    >
                      {signedAmountText(entry, money(entry.amount))}
                    </Text>
                  ),
                },
                {
                  key: 'method',
                  title: t('Cách trả'),
                  width: 150,
                  minWidth: contentColumnWidth(
                    t('Cách trả'),
                    paging.rows.map((entry) => t(paymentMethodLabels[entry.method] ?? entry.method)),
                  ),
                  render: (entry) => (
                    <Text fontSize={14} muted={entry.status === 'VOID'}>
                      {t(paymentMethodLabels[entry.method] ?? entry.method)}
                    </Text>
                  ),
                },
                {
                  key: 'actor',
                  title: t('Người ghi'),
                  width: 200,
                  render: (entry) => (
                    <Text fontSize={14} muted={entry.status === 'VOID'} numberOfLines={1}>
                      {actorLabel(entry.createdBy, staffNames, t)}
                    </Text>
                  ),
                },
                // Only manual entries can be voided; the column shows while the list holds one (R6 Low).
                ...(voidable
                  ? [
                      {
                        key: 'actions',
                        title: t('Thao tác'),
                        width: 90,
                        minWidth: contentColumnWidth(t('Thao tác'), []),
                        align: 'right' as const,
                        render: (entry: CashEntry) =>
                          canVoidCashEntry(entry) ? (
                            <span className={surface.rowMenu}>
                              <CardActionsMenu
                                label={t('Thao tác cho phiếu {0}', money(entry.amount))}
                                width={180}
                                options={[
                                  { label: t('Hủy phiếu'), destructive: true, onSelect: () => setVoiding(entry) },
                                ]}
                              />
                            </span>
                          ) : null,
                      },
                    ]
                  : []),
              ]}
            />
          </div>
          <div data-console-toolbar="true" className={surface.footer}>
            <span>{t('{0} phiếu', rows.length)}</span>
            <Pagination
              page={paging.page}
              total={paging.total}
              size={paging.size}
              onPage={paging.setPage}
              label={t('Phân trang sổ quỹ')}
            />
          </div>
        </section>
      )}
      {recording && <RecordCashEntryDialog deps={deps} onClose={() => setRecording(false)} />}
      {voiding && (
        <VoidCashEntryDialog deps={deps} entry={voiding} money={money} onClose={() => setVoiding(undefined)} />
      )}
    </YStack>
  );
}

type Dependencies = Parameters<typeof recordCashEntryMutationOptions>[0];

function RecordCashEntryDialog({ deps, onClose }: { deps: Dependencies; onClose: () => void }) {
  const { t, message, intl } = useConsoleText();
  const record = useMutation(recordCashEntryMutationOptions(deps));
  const [idempotencyKey] = useState(newIdempotencyKey);
  const [direction, setDirection] = useState<CashDirection>('IN');
  const [group, setGroup] = useState<CashGroup>('OTHER_IN');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const amount = parseMoney(amountText);
  const busy = record.isPending;
  const change = (apply: () => void) => {
    record.reset();
    apply();
  };
  const dirty = useDraftChanges({ direction, group, method, amountText, note });
  const form = useForm({
    errors: translateFieldErrors(cashEntryFieldErrors({ amountText, amount }), message),
    order: cashEntryFieldOrder,
    busy,
  });
  const save = () =>
    amount &&
    record.mutate(
      { direction, group, amount, method, note: note.trim() || undefined, idempotencyKey },
      { onSuccess: onClose },
    );
  return (
    <Form form={form} onSubmit={save}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={t('Ghi thu chi')}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} busyLabel={t('Đang xử lý…')}>
              {t('Ghi phiếu')}
            </Form.Submit>
          </>
        }
      >
        <ChoiceField
          label={t('Loại phiếu')}
          required
          value={direction}
          disabled={busy}
          onValueChange={(value) =>
            change(() => {
              const next = value as CashDirection;
              setDirection(next);
              setGroup(next === 'IN' ? 'OTHER_IN' : 'OTHER_OUT');
            })
          }
          options={[
            { value: 'IN', label: t('Thu') },
            { value: 'OUT', label: t('Chi') },
          ]}
        />
        <ChoiceField
          label={t('Nhóm')}
          required
          value={group}
          disabled={busy}
          onValueChange={(value) => change(() => setGroup(value as CashGroup))}
          options={manualCashGroupsByDirection[direction].map((value) => ({ value, label: t(cashGroupLabels[value]) }))}
        />
        <FormField
          appearance="comfortable"
          required
          disabled={busy}
          label={t('Số tiền (VND)')}
          name="amount"
          onChange={(value) => change(() => setAmountText(value))}
          hint={amount ? formatMoney(amount, intl) : t('Số nguyên, không có phần lẻ.')}
        />
        <ChoiceField
          label={t('Phương thức')}
          required
          value={method}
          disabled={busy}
          onValueChange={(value) => change(() => setMethod(value as PaymentMethod))}
          options={paymentMethodSchema.options.map((value) => ({
            value,
            label: t(paymentMethodLabels[value] ?? value),
          }))}
        />
        <FormField
          appearance="comfortable"
          multiline
          disabled={busy}
          label={t('Ghi chú')}
          onChange={(value) => change(() => setNote(value))}
        />
        {record.error && (
          <ToastNotice tone="error" eventKey={record.error}>
            {message(requestError(record.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}

function VoidCashEntryDialog({
  deps,
  entry,
  money,
  onClose,
}: {
  deps: Dependencies;
  entry: CashEntry;
  money: (amount: number) => string;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const voiding = useMutation(voidCashEntryMutationOptions(deps));
  const [reason, setReason] = useState('');
  const busy = voiding.isPending;
  const dirty = useDraftChanges(reason);
  const form = useForm({
    errors: translateFieldErrors(voidCashEntryFieldErrors({ reason }), message),
    order: voidCashEntryFieldOrder,
    busy,
  });
  return (
    <Form form={form} onSubmit={() => voiding.mutate({ id: entry.id, reason }, { onSuccess: onClose })}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        mode="dialog"
        title={t('Hủy phiếu {0}?', money(entry.amount))}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Đóng')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} intent="danger" busyLabel={t('Đang xử lý…')}>
              {t('Hủy phiếu')}
            </Form.Submit>
          </>
        }
      >
        <Text>{t('Hệ thống ghi một phiếu đối ứng để sổ quỹ giữ nguyên lịch sử.')}</Text>
        <FormField
          appearance="comfortable"
          required
          multiline
          disabled={busy}
          label={t('Lý do hủy')}
          name="reason"
          onChange={(value) => {
            voiding.reset();
            setReason(value);
          }}
        />
        {voiding.error && (
          <ToastNotice tone="error" eventKey={voiding.error}>
            {message(requestError(voiding.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
