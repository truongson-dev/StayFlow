import { consoleSummaryStyles as summaryCards } from '@/shared/ui';
import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  DateField,
  FormField,
  FormGrid,
  StatusPill,
  Text,
  YStack,
  Plus,
  Clock,
  useCalendarFormat,
  Tabs,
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
  PAGE_SIZE,
  StatCard,
  surfaceStyles as surface,
  Pagination,
} from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney, parseMoney, translateFieldErrors } from '@repo/shared/lib';
import {
  canEditDebt,
  canEditDebtTotal,
  canSettleDebt,
  canVoidDebt,
  createContactInput,
  debtCollectionQueryOptions,
  debtContactDraft,
  debtContactLine,
  debtSummaryQueryOptions,
  isDebtOpen,
  noDebtContact,
  settlementMethodSchema,
  type Debt,
  type DebtKind,
  type SettlementMethod,
} from '@repo/entities/debt';
import { supplierCollectionQueryOptions, type Supplier } from '@repo/entities/inventory';
import {
  debtFieldErrors,
  debtFieldOrder,
  manageDebtMutationOptions,
  updateContactInput,
} from '@repo/features/manage-debt';
import { settleDebtFieldErrors, settleDebtFieldOrder, settleDebtMutationOptions } from '@repo/features/settle-debt';
import {
  agingBucketLabels,
  contentColumnWidth,
  debtKindLabels,
  newIdempotencyKey,
  paymentMethodLabels,
  requestError,
  useActiveScope,
} from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { ContactFields, ListEmptyState } from '@/shared/ui';
import {
  agingOf,
  contactAfterSupplierChange,
  createDebtFilterState,
  debtFilterReducer,
  debtOrigin,
  debtStatusLabels,
  debtStatusTone,
  sortDebts,
  type DebtStatusFilter,
} from '../lib/debt-view';

export interface DebtPanelProps {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
  canCreate: boolean;
  canUpdate: boolean;
  canSettle: boolean;
  canVoid: boolean;
  /** Offers linking a payable to a supplier when the supplier list is readable. */
  canReadSuppliers: boolean;
  /** A link opened the list on this debt: its tab and page are shown and its row is highlighted. */
  focusDebtId?: string;
  unsettledOnly?: boolean;
  onPresetChange?: () => void;
}

type Dependencies = Parameters<typeof manageDebtMutationOptions>[0];

/** Receivables and payables with aging, open balances and settlements. */
export function DebtPanel({
  canCreate,
  canUpdate,
  canSettle,
  canVoid,
  canReadSuppliers,
  focusDebtId,
  unsettledOnly = false,
  onPresetChange,
  ...props
}: DebtPanelProps) {
  const { t, message, intl } = useConsoleText();
  const calendar = useCalendarFormat(intl);
  const queryClient = useQueryClient();
  const getScope = useActiveScope(props.getScope);
  const deps: Dependencies = { ...props, getScope, queryClient };
  const [filters, dispatchFilters] = useReducer(debtFilterReducer, unsettledOnly, createDebtFilterState);
  const { kind, status } = filters.visible;
  useEffect(() => {
    dispatchFilters({ type: 'preset', active: unsettledOnly });
  }, [unsettledOnly]);
  const debts = useQuery(
    debtCollectionQueryOptions(deps, {
      ...(kind ? { kind } : {}),
      ...(status && status !== 'UNSETTLED' ? { status } : {}),
    }),
  );
  const summary = useQuery(debtSummaryQueryOptions(deps));
  const suppliers = useQuery({ ...supplierCollectionQueryOptions(deps), enabled: canReadSuppliers });
  const rows = useMemo(
    () => sortDebts((debts.data ?? []).filter((debt) => status !== 'UNSETTLED' || isDebtOpen(debt))),
    [debts.data, status],
  );
  // The link names only the debt, so every debt is read once to learn which tab (receivable or payable) holds it.
  const focusSource = useQuery({ ...debtCollectionQueryOptions(deps, {}), enabled: focusDebtId !== undefined });
  const focused = focusSource.data?.find((debt) => debt.id === focusDebtId);
  const focusedId = focused?.id;
  const focusedKind = focused?.kind;
  useEffect(() => {
    if (!focusedKind) return;
    dispatchFilters({ type: 'ordinary', filters: { kind: focusedKind, status: '' } });
  }, [focusedId, focusedKind]);
  const focusIndex = rows.findIndex((debt) => debt.id === focusDebtId);
  const paging = usePagination(rows, PAGE_SIZE, rows, focusIndex);
  const filtered = !kind || !!status;
  // The empty state offers the same button, so the toolbar one steps aside while there is no debt of this kind at all.
  const first = debts.isSuccess && rows.length === 0 && !filtered;
  const [editing, setEditing] = useState<Debt | null>();
  const [settling, setSettling] = useState<Debt>();
  const [voiding, setVoiding] = useState<Debt>();
  const money = (amount: number) => formatMoney(amount, intl);
  const aging = summary.data && kind ? agingOf(summary.data, kind) : undefined;
  const listLabel = kind ? t(debtKindLabels[kind]) : t('Tất cả công nợ');
  const actions = (debt: Debt) => [
    ...(canSettle && canSettleDebt(debt) ? [{ label: t('Thanh toán'), onSelect: () => setSettling(debt) }] : []),
    ...(canUpdate && canEditDebt(debt) ? [{ label: t('Sửa công nợ'), onSelect: () => setEditing(debt) }] : []),
    ...(canVoid && canVoidDebt(debt)
      ? [{ label: t('Hủy công nợ'), destructive: true, separatorBefore: true, onSelect: () => setVoiding(debt) }]
      : []),
  ];
  return (
    <YStack gap={16} minWidth={0}>
      <Tabs
        items={[
          { value: '', label: t('Tất cả') },
          { value: 'AR', label: t(debtKindLabels.AR) },
          { value: 'AP', label: t(debtKindLabels.AP) },
        ]}
        value={kind}
        onChange={(value) => {
          const next = value as DebtKind | '';
          dispatchFilters({ type: 'kind', kind: next });
        }}
      />
      {focusDebtId !== undefined && focusSource.isError && (
        <>
          <ToastNotice
            tone="error"
            eventKey={focusSource.error}
            action={{ label: t('Thử lại'), onPress: () => void focusSource.refetch() }}
          >
            {message(requestError(focusSource.error))}
          </ToastNotice>
          <LoadFailedState message={t('Chưa mở được khoản công nợ này.')} onRetry={() => void focusSource.refetch()} />
        </>
      )}
      {focusDebtId !== undefined && focusSource.isSuccess && !focused && (
        <ToastNotice tone="warning" eventKey={focusDebtId}>
          {t('Không tìm thấy khoản công nợ này. Có thể đã bị hủy hoặc xóa.')}
        </ToastNotice>
      )}
      {!kind && summary.data && (
        <div className={`${surface.miniStats} ${summaryCards.summaryCards}`}>
          {(['AR', 'AP'] as const).map((debtKind, index) => (
            <StatCard
              compact
              key={debtKind}
              index={index}
              tone="neutral"
              icon={<Clock size={18} />}
              label={debtKind === 'AR' ? t('Tổng phải thu') : t('Tổng phải trả')}
              value={money(agingOf(summary.data, debtKind).totalRemaining)}
            />
          ))}
        </div>
      )}
      {kind && aging && (
        <div className={`${surface.miniStats} ${summaryCards.summaryCards}`}>
          <StatCard
            compact
            index={0}
            tone="info"
            icon={<Clock size={18} />}
            label={kind === 'AR' ? t('Tổng phải thu') : t('Tổng phải trả')}
            value={money(aging.totalRemaining)}
            hint={summary.data ? t('Tính đến {0}', calendar.short(summary.data.asOf)) : undefined}
          />
          {aging.buckets.map((row, index) => (
            <StatCard
              compact
              key={row.bucket}
              index={index + 1}
              tone={row.amount > 0 && row.bucket !== 'current' ? 'warning' : 'neutral'}
              icon={<Clock size={18} />}
              label={t(agingBucketLabels[row.bucket])}
              value={money(row.amount)}
            />
          ))}
        </div>
      )}
      <section className={surface.list} aria-label={listLabel}>
        <div data-console-toolbar="true" className={surface.toolbarRow}>
          <div className={surface.filter}>
            <SelectField
              appearance="popover"
              accessibilityLabel={t('Trạng thái')}
              value={status}
              onValueChange={(value) => {
                const next = value as DebtStatusFilter;
                dispatchFilters({ type: 'status', status: next });
                if (unsettledOnly && next !== 'UNSETTLED') onPresetChange?.();
              }}
              options={[
                { value: '', label: t('Mọi trạng thái') },
                { value: 'UNSETTLED', label: t('Chưa tất toán') },
                ...(['OPEN', 'PARTIAL', 'SETTLED', 'VOID'] as const).map((value) => ({
                  value,
                  label: t(debtStatusLabels[value]),
                })),
              ]}
            />
          </div>
          {canCreate && kind && !first && (
            <div data-console-toolbar="true" className={surface.toolbarActions}>
              <Button onPress={() => setEditing(null)}>
                <Plus size={16} color="$primaryForeground" />
                {kind === 'AR' ? t('Thêm khoản phải thu') : t('Thêm khoản phải trả')}
              </Button>
            </div>
          )}
        </div>
        {debts.isPending && (
          <div className={surface.state}>
            <Text muted>{t('Đang tải công nợ…')}</Text>
          </div>
        )}
        {debts.isError && (
          <>
            <ToastNotice action={{ label: t('Thử lại'), onPress: () => void debts.refetch() }} eventKey={debts.error}>
              {t('Không tải được công nợ.')}
            </ToastNotice>
            <LoadFailedState message={t('Chưa tải được công nợ.')} onRetry={() => void debts.refetch()} />
          </>
        )}
        {debts.isSuccess && (
          <>
            <div className={surface.tableFlat}>
              <DataTable
                fit
                appearance="flat"
                label={listLabel}
                filtered={filtered && status !== 'UNSETTLED'}
                emptyState={
                  <ListEmptyState
                    title={
                      status === 'UNSETTLED'
                        ? t('Không có công nợ chưa tất toán.')
                        : kind === 'AR'
                          ? t('Chưa có khoản phải thu')
                          : kind === 'AP'
                            ? t('Chưa có khoản phải trả')
                            : t('Không có công nợ phù hợp')
                    }
                    message={
                      status === 'UNSETTLED'
                        ? t('Các khoản phải thu và phải trả đã được tất toán hoặc hủy.')
                        : kind === 'AR'
                          ? t('Theo dõi số tiền các bên còn nợ cơ sở.')
                          : t('Theo dõi số tiền cơ sở còn nợ các bên.')
                    }
                    step={
                      canCreate && !!kind && status !== 'UNSETTLED'
                        ? {
                            hint:
                              kind === 'AR'
                                ? t('Thêm khoản phải thu đầu tiên để theo dõi hạn thu.')
                                : t('Thêm khoản phải trả đầu tiên để theo dõi hạn trả.'),
                            label: kind === 'AR' ? t('Thêm khoản phải thu') : t('Thêm khoản phải trả'),
                            onPress: () => setEditing(null),
                          }
                        : undefined
                    }
                  />
                }
                rows={paging.rows}
                rowKey={(debt) => debt.id}
                current={(debt) => debt.id === focusDebtId}
                columns={[
                  ...(!kind
                    ? [
                        {
                          key: 'kind',
                          title: t('Loại công nợ'),
                          width: 120,
                          minWidth: 120,
                          render: (debt: Debt) => <Text fontSize={14}>{t(debtKindLabels[debt.kind])}</Text>,
                        },
                      ]
                    : []),
                  {
                    key: 'code',
                    title: t('Mã'),
                    width: 120,
                    // R6-web-13: fixed-content columns keep their content width; past the card the table scrolls.
                    // The code is semibold: wider glyphs than the helper's body-face estimate.
                    minWidth: contentColumnWidth(
                      t('Mã'),
                      paging.rows.map((debt) => debt.code),
                      { extra: 12 },
                    ),
                    render: (debt) => (
                      <Text fontSize={14} fontWeight="600">
                        {debt.code}
                      </Text>
                    ),
                  },
                  {
                    key: 'party',
                    title: !kind ? t('Đối tác') : kind === 'AR' ? t('Khách hàng') : t('Nhà cung cấp'),
                    // R6-web-13, R7-console-08: the party and its origin take the spare width and wrap to a second line before
                    // they are cut.
                    width: 320,
                    minWidth: 180,
                    render: (debt) => {
                      const origin = debtOrigin(debt, t);
                      const contact = debtContactLine(debt);
                      return (
                        <YStack minWidth={0}>
                          <Text fontSize={14} numberOfLines={2}>
                            {debt.partyName}
                          </Text>
                          {contact && (
                            <Text muted fontSize={12} numberOfLines={2}>
                              {contact}
                            </Text>
                          )}
                          {origin && (
                            <Text muted fontSize={12} numberOfLines={2}>
                              {origin}
                            </Text>
                          )}
                        </YStack>
                      );
                    },
                  },
                  {
                    key: 'total',
                    title: t('Tổng tiền'),
                    width: 140,
                    minWidth: contentColumnWidth(
                      t('Tổng tiền'),
                      paging.rows.map((debt) => money(debt.total)),
                    ),
                    align: 'right',
                    render: (debt) => <Text fontSize={14}>{money(debt.total)}</Text>,
                  },
                  {
                    key: 'remaining',
                    title: t('Còn lại'),
                    width: 140,
                    minWidth: contentColumnWidth(
                      t('Còn lại'),
                      paging.rows.map((debt) => money(debt.remaining)),
                    ),
                    align: 'right',
                    render: (debt) => (
                      <Text fontSize={14} fontWeight="600">
                        {money(debt.remaining)}
                      </Text>
                    ),
                  },
                  {
                    key: 'due',
                    title: t('Hạn thanh toán'),
                    width: 120,
                    minWidth: contentColumnWidth(
                      t('Hạn thanh toán'),
                      paging.rows.map((debt) => (debt.dueDate ? calendar.short(debt.dueDate) : '—')),
                    ),
                    render: (debt) => <Text fontSize={14}>{debt.dueDate ? calendar.short(debt.dueDate) : '—'}</Text>,
                  },
                  {
                    key: 'aging',
                    title: t('Tuổi nợ'),
                    width: 160,
                    // A long bucket ("Quá hạn trên 90 ngày") wraps to a second line rather than squeezing the column.
                    minWidth: contentColumnWidth(
                      t('Tuổi nợ'),
                      paging.rows.map((debt) => (isDebtOpen(debt) ? t(agingBucketLabels[debt.agingBucket]) : '—')),
                      { max: 140 },
                    ),
                    render: (debt) =>
                      isDebtOpen(debt) ? (
                        <Text fontSize={14}>{t(agingBucketLabels[debt.agingBucket])}</Text>
                      ) : (
                        <Text fontSize={14}>—</Text>
                      ),
                  },
                  {
                    key: 'status',
                    title: t('Trạng thái'),
                    width: 170,
                    // The status pill is never cut: the column is at least as wide as its longest label and dot.
                    minWidth: contentColumnWidth(
                      t('Trạng thái'),
                      paging.rows.map((debt) => t(debtStatusLabels[debt.status])),
                      { extra: 28 },
                    ),
                    render: (debt) => (
                      <StatusPill compact tone={debtStatusTone(debt.status)}>
                        {t(debtStatusLabels[debt.status])}
                      </StatusPill>
                    ),
                  },
                  {
                    key: 'actions',
                    title: t('Thao tác'),
                    width: 90,
                    minWidth: contentColumnWidth(t('Thao tác'), []),
                    align: 'right',
                    render: (debt) => {
                      const options = actions(debt);
                      return options.length ? (
                        <span className={surface.rowMenu}>
                          <CardActionsMenu label={t('Thao tác cho {0}', debt.code)} width={200} options={options} />
                        </span>
                      ) : null;
                    },
                  },
                ]}
              />
            </div>
            <div data-console-toolbar="true" className={surface.footer}>
              <span>{t('{0} khoản', rows.length)}</span>
              <Pagination
                page={paging.page}
                total={paging.total}
                size={paging.size}
                onPage={paging.setPage}
                label={t('Phân trang công nợ')}
              />
            </div>
          </>
        )}
      </section>
      {editing !== undefined && (
        <DebtEditor
          key={editing?.id ?? 'new'}
          deps={deps}
          kind={(editing?.kind ?? kind) || 'AR'}
          debt={editing}
          suppliers={(suppliers.data ?? []).filter((supplier) => supplier.isActive)}
          onClose={() => setEditing(undefined)}
        />
      )}
      {settling && <SettleDebtDialog deps={deps} debt={settling} onClose={() => setSettling(undefined)} />}
      {voiding && <VoidDebtDialog deps={deps} debt={voiding} onClose={() => setVoiding(undefined)} />}
    </YStack>
  );
}

function DebtEditor({
  deps,
  kind,
  debt,
  suppliers,
  onClose,
}: {
  deps: Dependencies;
  kind: DebtKind;
  debt: Debt | null;
  suppliers: readonly Pick<Supplier, 'id' | 'name' | 'phone' | 'email'>[];
  onClose: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const manage = useMutation(manageDebtMutationOptions(deps));
  const [partyName, setPartyName] = useState(debt?.partyName ?? '');
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const [supplierId, setSupplierId] = useState('');
  const [contact, setContact] = useState(debt ? debtContactDraft(debt) : noDebtContact);
  const [totalText, setTotalText] = useState(debt ? String(debt.total) : '');
  const [dueDate, setDueDate] = useState<string | null>(debt?.dueDate ?? null);
  const [note, setNote] = useState(debt?.note ?? '');
  const total = parseMoney(totalText);
  const totalEditable = !debt || canEditDebtTotal(debt);
  const busy = manage.isPending;
  const change = (apply: () => void) => {
    setIdempotencyKey(newIdempotencyKey());
    manage.reset();
    apply();
  };
  const submit = () => {
    if (!total) return;
    if (debt) {
      manage.mutate(
        {
          kind: 'update',
          id: debt.id,
          input: {
            version: debt.version,
            partyName,
            ...(totalEditable ? { total } : {}),
            dueDate,
            note: note.trim() || null,
            ...updateContactInput(contact),
          },
        },
        { onSuccess: onClose },
      );
    } else {
      manage.mutate(
        {
          kind: 'create',
          idempotencyKey,
          input: {
            kind,
            partyName,
            total,
            ...(kind === 'AP' && supplierId ? { supplierId } : {}),
            ...(dueDate ? { dueDate } : {}),
            ...(note.trim() ? { note } : {}),
            ...createContactInput(contact),
          },
        },
        { onSuccess: onClose },
      );
    }
  };
  const dirty = useDraftChanges({ partyName, supplierId, contact, totalText, dueDate, note });
  const form = useForm({
    errors: translateFieldErrors(
      debtFieldErrors({ kind, version: debt?.version, partyName, ...contact, totalText, total, note }),
      message,
    ),
    order: debtFieldOrder,
    busy,
  });
  return (
    <Form form={form} onSubmit={submit}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={
          debt ? t('Sửa công nợ {0}', debt.code) : kind === 'AR' ? t('Thêm khoản phải thu') : t('Thêm khoản phải trả')
        }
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
        {!debt && kind === 'AP' && suppliers.length > 0 && (
          <ChoiceField
            label={t('Nhà cung cấp')}
            value={supplierId}
            disabled={busy}
            onValueChange={(value) =>
              change(() => {
                const previous = suppliers.find((item) => item.id === supplierId);
                const supplier = suppliers.find((item) => item.id === value);
                setSupplierId(value);
                if (supplier) setPartyName(supplier.name);
                setContact(contactAfterSupplierChange(contact, previous, supplier));
              })
            }
            options={[
              { value: '', label: t('Không liên kết nhà cung cấp') },
              ...suppliers.map((supplier) => ({ value: supplier.id, label: supplier.name })),
            ]}
          />
        )}
        <FormField
          key={supplierId}
          appearance="comfortable"
          required
          disabled={busy}
          label={kind === 'AR' ? t('Khách hàng') : t('Đối tác')}
          name="partyName"
          initialValue={partyName}
          onChange={(value) => change(() => setPartyName(value))}
        />
        <ContactFields value={contact} disabled={busy} onChange={(next) => change(() => setContact(next))} />
        <FormGrid columns={2} minColumnWidth={160} gap={16} rowGap={18} responsive>
          <FormField
            appearance="comfortable"
            required
            disabled={busy || !totalEditable}
            label={t('Tổng tiền (VND)')}
            name="total"
            initialValue={totalText}
            onChange={(value) => change(() => setTotalText(value))}
            hint={
              !totalEditable
                ? t('Tổng tiền theo chứng từ nguồn, không sửa được.')
                : total
                  ? formatMoney(total, intl)
                  : undefined
            }
          />
          <YStack gap={8} alignItems="flex-start">
            <YStack alignSelf="stretch" minWidth={0}>
              <DateField
                label={t('Hạn thanh toán')}
                placeholder={t('Không có hạn')}
                value={dueDate}
                disabled={busy}
                onValueChange={(value) => change(() => setDueDate(value))}
              />
            </YStack>
            {dueDate && (
              <Button intent="outline" disabled={busy} onPress={() => change(() => setDueDate(null))}>
                {t('Bỏ hạn')}
              </Button>
            )}
          </YStack>
        </FormGrid>
        <FormField
          appearance="comfortable"
          multiline
          disabled={busy}
          label={t('Ghi chú')}
          name="note"
          initialValue={note}
          onChange={(value) => change(() => setNote(value))}
        />
        {manage.error && (
          <ToastNotice tone="error" eventKey={manage.error}>
            {message(requestError(manage.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}

function SettleDebtDialog({ deps, debt, onClose }: { deps: Dependencies; debt: Debt; onClose: () => void }) {
  const { t, message, intl } = useConsoleText();
  const settle = useMutation(settleDebtMutationOptions(deps));
  const [idempotencyKey] = useState(newIdempotencyKey);
  const [amountText, setAmountText] = useState(String(debt.remaining));
  const [method, setMethod] = useState<SettlementMethod>('CASH');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const amount = parseMoney(amountText);
  const busy = settle.isPending;
  const change = (apply: () => void) => {
    settle.reset();
    apply();
  };
  const dirty = useDraftChanges({ amountText, method, reference, note });
  const form = useForm({
    errors: translateFieldErrors(
      settleDebtFieldErrors({ amountText, amount, remaining: debt.remaining, reference, note }),
      message,
    ),
    order: settleDebtFieldOrder,
    busy,
  });
  const save = () =>
    amount &&
    settle.mutate(
      {
        id: debt.id,
        idempotencyKey,
        amount,
        method,
        ...(reference.trim() ? { reference } : {}),
        ...(note.trim() ? { note } : {}),
      },
      { onSuccess: onClose },
    );
  return (
    <Form form={form} onSubmit={save}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={t('Thanh toán {0}', debt.code)}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} busyLabel={t('Đang xử lý…')}>
              {t('Ghi thanh toán')}
            </Form.Submit>
          </>
        }
      >
        <Text>{t('{0} còn lại {1}.', debt.partyName, formatMoney(debt.remaining, intl))}</Text>
        <FormField
          appearance="comfortable"
          required
          disabled={busy}
          label={t('Số tiền (VND)')}
          name="amount"
          initialValue={amountText}
          onChange={(value) => change(() => setAmountText(value))}
          hint={amount ? formatMoney(amount, intl) : undefined}
        />
        <ChoiceField
          label={t('Phương thức')}
          required
          value={method}
          disabled={busy}
          onValueChange={(value) => change(() => setMethod(value as SettlementMethod))}
          options={settlementMethodSchema.options.map((value) => ({
            value,
            label: t(paymentMethodLabels[value] ?? value),
          }))}
        />
        <FormField
          appearance="comfortable"
          disabled={busy}
          label={t('Số tham chiếu')}
          name="reference"
          onChange={(value) => change(() => setReference(value))}
        />
        <FormField
          appearance="comfortable"
          multiline
          disabled={busy}
          label={t('Ghi chú')}
          name="note"
          onChange={(value) => change(() => setNote(value))}
        />
        {settle.error && (
          <ToastNotice tone="error" eventKey={settle.error}>
            {message(requestError(settle.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}

function VoidDebtDialog({ deps, debt, onClose }: { deps: Dependencies; debt: Debt; onClose: () => void }) {
  const { t, message } = useConsoleText();
  const manage = useMutation(manageDebtMutationOptions(deps));
  const busy = manage.isPending;
  return (
    <DesktopOverlay
      mode="dialog"
      title={t('Hủy công nợ {0}?', debt.code)}
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <>
          <Button intent="outline" disabled={busy} onPress={onClose}>
            {t('Đóng')}
          </Button>
          <Button
            intent="danger"
            disabled={busy}
            onPress={() => manage.mutate({ kind: 'void', id: debt.id, version: debt.version }, { onSuccess: onClose })}
          >
            {busy ? t('Đang xử lý…') : t('Hủy công nợ')}
          </Button>
        </>
      }
    >
      <Text>{t('Khoản nợ chưa có thanh toán nào. Sau khi hủy sẽ không khôi phục được.')}</Text>
      {manage.error && (
        <ToastNotice tone="error" eventKey={manage.error}>
          {message(requestError(manage.error))}
        </ToastNotice>
      )}
    </DesktopOverlay>
  );
}
