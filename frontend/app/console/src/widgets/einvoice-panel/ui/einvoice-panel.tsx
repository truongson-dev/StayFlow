import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  DetailList,
  FormField,
  InfoBanner,
  StatusPill,
  Text,
  XStack,
  YStack,
  CheckCircle,
  Checkbox,
  Label,
  ClipboardPen,
  Clock,
  Info,
  Plus,
  FieldGroup,
  Form,
  useForm,
} from '@di/ui';
import {
  DesktopOverlayClose,
  useDraftChanges,
  CardActionsMenu,
  DesktopOverlay,
  SelectField,
  usePagination,
  StatCard,
  surfaceStyles as surface,
  Pagination,
} from '@di/ui/desktop.web';
import { apiErrorCode, type HttpClient } from '@repo/shared/api';
import { formatMoney, formatPhone, parseMoney, translateFieldErrors } from '@repo/shared/lib';
import {
  einvoiceActions,
  einvoiceCollectionQueryOptions,
  einvoiceStatuses,
  einvoiceSummaryQueryOptions,
  type Einvoice,
  type EinvoiceStatus,
} from '@repo/entities/einvoice';
import {
  einvoiceDraftFieldErrors,
  einvoiceDraftFieldOrder,
  endEinvoiceFieldErrors,
  endEinvoiceFieldOrder,
  exportEinvoiceMutationOptions,
  issueEinvoiceMutationOptions,
  manualIssueFieldErrors,
  manualIssueFieldOrder,
} from '@repo/features/issue-einvoice';
import { actorLabel, contentColumnWidth, formatDateTime, requestError, useActiveScope } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { saveConsoleFile } from '@/shared/platform';
import {
  einvoiceDraftedAtCheckout,
  einvoiceStages,
  einvoiceStatusLabels,
  einvoiceStatusTone,
} from '../lib/einvoice-view';

type Dependencies = Parameters<typeof issueEinvoiceMutationOptions>[0];

const figureStyle = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const;
type Dialog = { kind: 'create' } | { kind: 'edit' | 'view' | 'manual' | 'cancel' | 'delete'; invoice: Einvoice };

export interface EinvoicePanelProps {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
  canCreate: boolean;
  canUpdate: boolean;
  canIssue: boolean;
  canCancel: boolean;
  staffNames: ReadonlyMap<string, string>;
  /** IANA zone of the hotel; issue and update times are shown in it. */
  timeZone: string;
  onOpenBooking?: (id: string) => void;
}

const buyerFields = ['buyerLegalName', 'buyerTaxCode', 'buyerAddress', 'buyerEmail', 'buyerPhone'] as const;
type BuyerForm = Record<'buyerName' | (typeof buyerFields)[number] | 'paymentMethod' | 'note', string>;

/**
 * E-invoices: manual drafts, the xlsx export for MISA import, MISA preview/issue, manual issue and cancel. MISA is
 * settled by hand: the operator checks MISA, then records the number it gave or cancels with a reason. Checkout drafts
 * are created by the backend; this list only picks them up.
 */
export function EinvoicePanel({
  canCreate,
  canUpdate,
  canIssue,
  canCancel,
  staffNames,
  timeZone,
  onOpenBooking,
  ...props
}: EinvoicePanelProps) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const getScope = useActiveScope(props.getScope);
  const deps: Dependencies = { ...props, getScope, queryClient };
  const [status, setStatus] = useState<EinvoiceStatus | ''>('');
  const invoices = useQuery(einvoiceCollectionQueryOptions(deps, status || undefined));
  const summary = useQuery(einvoiceSummaryQueryOptions(deps));
  const action = useMutation(issueEinvoiceMutationOptions(deps));
  const exporting = useMutation(exportEinvoiceMutationOptions(deps));
  const rows = useMemo(
    () => [...(invoices.data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [invoices.data],
  );
  const paging = usePagination(rows);
  const [dialog, setDialog] = useState<Dialog>();
  const money = (amount: number) => formatMoney(amount, intl);
  const stages = summary.data && einvoiceStages(summary.data);
  const run = (kind: 'preview' | 'issue', invoice: Einvoice) => {
    if (action.isPending) return;
    action.reset();
    exporting.reset();
    action.mutate(
      { kind, id: invoice.id },
      { onSuccess: (updated) => kind === 'preview' && updated && setDialog({ kind: 'view', invoice: updated }) },
    );
  };
  const download = (invoice: Einvoice) => {
    if (exporting.isPending) return;
    action.reset();
    exporting.reset();
    exporting.mutate(invoice, { onSuccess: ({ blob, filename }) => saveConsoleFile(blob, filename) });
  };
  const options = (invoice: Einvoice) => {
    const allowed = einvoiceActions(invoice);
    return [
      { label: t('Xem chi tiết'), onSelect: () => setDialog({ kind: 'view', invoice }) },
      ...(canUpdate && allowed.edit
        ? [{ label: t('Sửa thông tin'), onSelect: () => setDialog({ kind: 'edit', invoice }) }]
        : []),
      ...(canUpdate && allowed.export ? [{ label: t('Xuất file Excel'), onSelect: () => download(invoice) }] : []),
      ...(canIssue && allowed.preview
        ? [{ label: t('Xem trước trên MISA'), onSelect: () => run('preview', invoice) }]
        : []),
      ...(canIssue && allowed.issue ? [{ label: t('Phát hành qua MISA'), onSelect: () => run('issue', invoice) }] : []),
      ...(canIssue && allowed.manualIssue
        ? [{ label: t('Ghi nhận đã phát hành'), onSelect: () => setDialog({ kind: 'manual', invoice }) }]
        : []),
      ...(canCancel && allowed.cancel
        ? [
            {
              label: t('Hủy hóa đơn'),
              destructive: true,
              separatorBefore: true,
              onSelect: () => setDialog({ kind: 'cancel', invoice }),
            },
          ]
        : []),
      ...(canUpdate && allowed.delete
        ? [{ label: t('Xóa hóa đơn'), destructive: true, onSelect: () => setDialog({ kind: 'delete', invoice }) }]
        : []),
    ];
  };
  const failure = action.error ?? exporting.error;
  return (
    <YStack gap={16} minWidth={0}>
      {stages && (
        <div className={surface.miniStats}>
          <StatCard
            compact
            index={0}
            tone="neutral"
            icon={<ClipboardPen size={18} />}
            label={t('Tổng hóa đơn')}
            value={stages.total}
          />
          <StatCard
            compact
            index={1}
            tone="neutral"
            icon={<ClipboardPen size={18} />}
            label={t('Chưa phát hành')}
            value={stages.draft}
          />
          <StatCard
            compact
            index={2}
            tone="info"
            icon={<Clock size={18} />}
            label={t('Đang phát hành')}
            value={stages.pending}
          />
          <StatCard
            compact
            index={3}
            tone="success"
            icon={<CheckCircle size={18} />}
            label={t('Đã phát hành')}
            value={stages.issued}
          />
          <StatCard
            compact
            index={4}
            tone={stages.failed > 0 ? 'warning' : 'neutral'}
            icon={<Info size={18} />}
            label={t('Phát hành lỗi')}
            value={stages.failed}
          />
        </div>
      )}
      <section className={surface.list} aria-label={t('Hóa đơn điện tử')}>
        <div data-console-toolbar="true" className={surface.toolbarRow}>
          <div className={surface.filter}>
            <SelectField
              appearance="popover"
              accessibilityLabel={t('Trạng thái')}
              value={status}
              onValueChange={(value) => setStatus(value as EinvoiceStatus | '')}
              options={[
                { value: '', label: t('Mọi trạng thái') },
                ...einvoiceStatuses.map((value) => ({ value, label: t(einvoiceStatusLabels[value]) })),
              ]}
            />
          </div>
          {canCreate && (
            <div data-console-toolbar="true" className={surface.toolbarActions}>
              <Button onPress={() => setDialog({ kind: 'create' })}>
                <Plus size={16} color="$primaryForeground" />
                {t('Tạo hóa đơn nháp')}
              </Button>
            </div>
          )}
        </div>
        {(action.isPending || exporting.isPending) && <Text muted>{t('Đang xử lý…')}</Text>}
        {failure && (
          <ToastNotice tone="error" eventKey={failure}>
            {message(requestError(failure))}
          </ToastNotice>
        )}
        {invoices.isPending && (
          <div className={surface.state}>
            <Text muted>{t('Đang tải hóa đơn…')}</Text>
          </div>
        )}
        {invoices.isError && (
          <>
            <ToastNotice
              action={{ label: t('Thử lại'), onPress: () => void invoices.refetch() }}
              eventKey={invoices.error}
            >
              {t('Không tải được hóa đơn.')}
            </ToastNotice>
            <LoadFailedState message={t('Chưa tải được hóa đơn.')} onRetry={() => void invoices.refetch()} />
          </>
        )}
        {invoices.isSuccess && (
          <>
            <div className={surface.tableFlat}>
              <DataTable
                fit
                appearance="flat"
                label={t('Hóa đơn điện tử')}
                rows={paging.rows}
                rowKey={(invoice) => invoice.id}
                columns={[
                  {
                    key: 'code',
                    title: t('Mã'),
                    width: 130,
                    render: (invoice) => (
                      <Text fontSize={14} fontWeight="600">
                        {invoice.code}
                      </Text>
                    ),
                  },
                  {
                    key: 'buyer',
                    title: t('Người mua'),
                    width: 220,
                    render: (invoice) => (
                      <YStack>
                        <Text fontSize={14} numberOfLines={1}>
                          {invoice.buyerName}
                        </Text>
                        {invoice.bookingCode && (
                          <Text fontSize={12} muted>
                            {t('Đặt phòng {0}', invoice.bookingCode)}
                          </Text>
                        )}
                      </YStack>
                    ),
                  },
                  {
                    key: 'total',
                    title: t('Tổng tiền'),
                    width: 140,
                    align: 'right',
                    render: (invoice) => <Text fontSize={14}>{money(invoice.total)}</Text>,
                  },
                  {
                    key: 'number',
                    title: t('Số hóa đơn'),
                    width: 150,
                    render: (invoice) => (
                      <Text fontSize={14}>{invoice.invoiceNo ? `${invoice.serial} · ${invoice.invoiceNo}` : '—'}</Text>
                    ),
                  },
                  {
                    key: 'status',
                    title: t('Trạng thái'),
                    width: 190,
                    render: (invoice) => (
                      <StatusPill compact tone={einvoiceStatusTone(invoice)}>
                        {invoice.providerOutcomeUnknown
                          ? t('Chưa rõ kết quả MISA')
                          : t(einvoiceStatusLabels[invoice.status])}
                      </StatusPill>
                    ),
                  },
                  {
                    key: 'actions',
                    title: t('Thao tác'),
                    width: 90,
                    align: 'right',
                    render: (invoice) => (
                      <span className={surface.rowMenu}>
                        <CardActionsMenu
                          label={t('Thao tác cho {0}', invoice.code)}
                          width={220}
                          options={options(invoice)}
                        />
                      </span>
                    ),
                  },
                ]}
              />
            </div>
            <div data-console-toolbar="true" className={surface.footer}>
              <span>{t('{0} hóa đơn', rows.length)}</span>
              <Pagination
                page={paging.page}
                total={paging.total}
                size={paging.size}
                onPage={paging.setPage}
                label={t('Phân trang hóa đơn')}
              />
            </div>
          </>
        )}
      </section>
      {dialog?.kind === 'view' && (
        <EinvoiceDetail
          invoice={dialog.invoice}
          staffNames={staffNames}
          timeZone={timeZone}
          onOpenBooking={onOpenBooking}
          onClose={() => setDialog(undefined)}
        />
      )}
      {(dialog?.kind === 'create' || dialog?.kind === 'edit') && (
        <EinvoiceEditor
          deps={deps}
          invoice={dialog.kind === 'edit' ? dialog.invoice : null}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog?.kind === 'manual' && (
        <ManualIssueDialog deps={deps} invoice={dialog.invoice} onClose={() => setDialog(undefined)} />
      )}
      {(dialog?.kind === 'cancel' || dialog?.kind === 'delete') && (
        <EndInvoiceDialog
          deps={deps}
          kind={dialog.kind}
          invoice={dialog.invoice}
          onClose={() => setDialog(undefined)}
        />
      )}
    </YStack>
  );
}

export function EinvoiceDetail({
  invoice,
  staffNames,
  timeZone,
  onOpenBooking,
  onClose,
}: {
  invoice: Einvoice;
  staffNames: ReadonlyMap<string, string>;
  timeZone: string;
  onOpenBooking?: (id: string) => void;
  onClose: () => void;
}) {
  const { t, intl } = useConsoleText();
  const money = (amount: number) => formatMoney(amount, intl);
  const time = (value: string | null) => formatDateTime(value, intl, timeZone);
  const links = [
    { url: invoice.lookupUrl, label: t('Mở trang tra cứu') },
    { url: invoice.previewUrl, label: t('Mở bản xem trước') },
  ].filter((link) => link.url && /^https?:\/\//.test(link.url));
  const lines = invoice.lines;
  const bookingId = invoice.bookingId;
  type Line = (typeof lines)[number];
  const figures: Record<'quantity' | 'price' | 'vat' | 'total', (line: Line) => string> = {
    quantity: (line) => t('{0} {1}', line.quantity, line.unit),
    price: (line) => money(line.unitPrice),
    vat: (line) => (line.vatPercent === null ? t('KCT') : t('{0}% · {1}', line.vatPercent, money(line.vatAmount))),
    total: (line) => money(line.total),
  };
  // R7-console-01: a read-only record whose line table must fit, so the detail width; figures never wrap or clip.
  const figure = (key: keyof typeof figures, title: string, width: number) => ({
    key,
    title,
    width,
    minWidth: contentColumnWidth(title, lines.map(figures[key])),
    align: 'right' as const,
    render: (line: Line) => (
      <Text fontSize={14} style={figureStyle}>
        {figures[key](line)}
      </Text>
    ),
  });
  return (
    <DesktopOverlay mode="drawer" size="detail" showClose title={t('Hóa đơn {0}', invoice.code)} onClose={onClose}>
      <XStack gap={10} alignItems="center" flexWrap="wrap">
        <StatusPill compact tone={einvoiceStatusTone(invoice)}>
          {t(einvoiceStatusLabels[invoice.status])}
        </StatusPill>
        {bookingId && onOpenBooking && (
          <Button intent="link" compactAction onPress={() => onOpenBooking(bookingId)}>
            {invoice.bookingCode ? t('Đặt phòng {0}', invoice.bookingCode) : t('Xem đặt phòng')}
          </Button>
        )}
      </XStack>
      {invoice.providerOutcomeUnknown && (
        <InfoBanner
          title={t('Chưa rõ kết quả MISA')}
          description={t(
            'MISA có thể đã nhận lần gửi gần nhất. Hãy kiểm tra trên MISA: đã phát hành thì ghi nhận đã phát hành, chưa có thì hủy hóa đơn.',
          )}
        />
      )}
      <DetailList
        items={[
          [t('Hình thức'), invoice.issueMode === 'PROVIDER_API' ? t('Phát hành qua MISA') : t('Nhập tay vào MISA')],
          [t('Ký hiệu'), invoice.serial],
          [t('Số hóa đơn'), invoice.invoiceNo ?? '—'],
          [t('Mã tra cứu'), invoice.lookupCode ?? '—'],
          [t('Ngày phát hành'), time(invoice.issuedAt)],
          [
            t('Người tạo'),
            einvoiceDraftedAtCheckout(invoice)
              ? t('Tự động khi trả phòng')
              : actorLabel(invoice.createdBy, staffNames, t),
          ],
          [t('Ghi chú'), invoice.note ?? '—'],
          ...(invoice.cancelReason ? ([[t('Lý do hủy'), invoice.cancelReason]] as [string, string][]) : []),
        ]}
      />
      {links.length > 0 && (
        <XStack gap={16} flexWrap="wrap">
          {links.map((link) => (
            <Text key={link.label} color="$primary" fontSize={14} fontWeight="600">
              <a href={link.url ?? undefined} target="_blank" rel="noreferrer noopener">
                {link.label}
              </a>
            </Text>
          ))}
        </XStack>
      )}
      {/* R7-console-03: the seller as copied from the issuing config when the draft was made. */}
      <YStack gap={10} minWidth={0}>
        <Text fontWeight="700">{t('Người bán')}</Text>
        <DetailList
          items={[
            [t('Tên đơn vị'), invoice.sellerName ?? '—'],
            [t('Mã số thuế'), invoice.sellerTaxCode ?? '—'],
            [t('Địa chỉ'), invoice.sellerAddress ?? '—'],
          ]}
        />
      </YStack>
      <YStack gap={10} minWidth={0}>
        <Text fontWeight="700">{t('Người mua')}</Text>
        <DetailList
          items={[
            [t('Họ tên'), invoice.buyerName || '—'],
            [t('Tên đơn vị'), invoice.buyerLegalName ?? '—'],
            [t('Mã số thuế'), invoice.buyerTaxCode ?? '—'],
            [t('Địa chỉ'), invoice.buyerAddress ?? '—'],
            [t('Email'), invoice.buyerEmail ?? '—'],
            [t('Số điện thoại'), invoice.buyerPhone ? formatPhone(invoice.buyerPhone) : '—'],
            [t('Hình thức thanh toán'), invoice.paymentMethod],
          ]}
        />
      </YStack>
      <YStack gap={10} minWidth={0}>
        <Text fontWeight="700">{t('Dòng hóa đơn')}</Text>
        <DataTable
          fit
          appearance="flat"
          label={t('Dòng hóa đơn')}
          rows={lines}
          rowKey={(line) => line.id}
          columns={[
            {
              key: 'description',
              title: t('Diễn giải'),
              width: 220,
              render: (line) => <Text fontSize={14}>{line.description}</Text>,
            },
            figure('quantity', t('Số lượng'), 90),
            figure('price', t('Đơn giá'), 120),
            figure('vat', t('Thuế VAT'), 130),
            figure('total', t('Thành tiền'), 130),
          ]}
        />
        <DetailList
          items={[
            [t('Tiền trước thuế'), money(invoice.baseAmount)],
            [t('Thuế VAT'), money(invoice.vatAmount)],
            [t('Tổng tiền'), money(invoice.total)],
          ]}
        />
      </YStack>
    </DesktopOverlay>
  );
}

/**
 * A new draft reads `tax.vat` from a summary fetched when the editor opens, so a policy changed elsewhere applies at
 * once; while it is off the draft carries no VAT and the rate is locked.
 */
function EinvoiceEditor({
  deps,
  invoice,
  onClose,
}: {
  deps: Dependencies;
  invoice: Einvoice | null;
  onClose: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const save = useMutation(issueEinvoiceMutationOptions(deps));
  const [form, setForm] = useState<BuyerForm>({
    buyerName: invoice?.buyerName ?? '',
    buyerLegalName: invoice?.buyerLegalName ?? '',
    buyerTaxCode: invoice?.buyerTaxCode ?? '',
    buyerAddress: invoice?.buyerAddress ?? '',
    buyerEmail: invoice?.buyerEmail ?? '',
    buyerPhone: invoice?.buyerPhone ?? '',
    paymentMethod: invoice?.paymentMethod ?? '',
    note: invoice?.note ?? '',
  });
  const [amountText, setAmountText] = useState('');
  const [vatText, setVatText] = useState('');
  const baseAmount = parseMoney(amountText);
  const policy = useQuery({ ...einvoiceSummaryQueryOptions(deps), enabled: !invoice, refetchOnMount: 'always' });
  const vatPending = !invoice && !policy.isFetchedAfterMount;
  const vatLocked = !vatPending && policy.data?.vatEnabled === false;
  const vatPercent =
    vatLocked || vatText.trim() === '' ? undefined : /^\d{1,3}$/.test(vatText.trim()) ? Number(vatText) : null;
  const busy = save.isPending;
  const labels: Record<(typeof buyerFields)[number], string> = {
    buyerLegalName: t('Tên đơn vị'),
    buyerTaxCode: t('Mã số thuế'),
    buyerAddress: t('Địa chỉ'),
    buyerEmail: t('Email'),
    buyerPhone: t('Số điện thoại'),
  };
  const set = (field: keyof BuyerForm, value: string) => {
    save.reset();
    setForm((current) => ({ ...current, [field]: value }));
  };
  const validation = useForm({
    errors: translateFieldErrors(
      einvoiceDraftFieldErrors({ ...form, existing: !!invoice, amountText, baseAmount, vatPercent }),
      message,
    ),
    order: einvoiceDraftFieldOrder,
    busy,
  });
  const submit = () => {
    if (invoice) {
      save.mutate({ kind: 'update', id: invoice.id, input: form }, { onSuccess: onClose });
    } else if (baseAmount !== null && vatPercent !== null) {
      save.mutate(
        {
          kind: 'create',
          input: { ...form, baseAmount, ...(vatPercent !== undefined && vatPercent !== null ? { vatPercent } : {}) },
        },
        { onSuccess: onClose },
      );
    }
  };
  const dirty = useDraftChanges({ form, amountText, vatText });
  return (
    <Form form={validation} onSubmit={submit}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={invoice ? t('Sửa hóa đơn {0}', invoice.code) : t('Tạo hóa đơn nháp')}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            {/* A new draft waits for the hotel VAT policy before it can be saved. */}
            <Form.Submit component={Button} disabled={vatPending} busyLabel={t('Đang xử lý…')}>
              {t('Lưu')}
            </Form.Submit>
          </>
        }
      >
        {!invoice && (
          <Text muted>
            {t('Hóa đơn của đặt phòng được tạo tự động khi trả phòng; tại đây tạo hóa đơn lẻ một dòng dịch vụ.')}
          </Text>
        )}
        <FormField
          appearance="comfortable"
          required
          disabled={busy}
          label={t('Người mua')}
          name="buyerName"
          initialValue={form.buyerName}
          onChange={(value) => set('buyerName', value)}
        />
        {buyerFields.map((field) => (
          <FormField
            key={field}
            appearance="comfortable"
            type={field === 'buyerEmail' ? 'email' : 'text'}
            disabled={busy}
            label={labels[field]}
            name={field}
            initialValue={form[field]}
            onChange={(value) => set(field, value)}
          />
        ))}
        <FormField
          appearance="comfortable"
          disabled={busy}
          label={t('Hình thức thanh toán')}
          name="paymentMethod"
          placeholder="TM/CK"
          initialValue={form.paymentMethod}
          onChange={(value) => set('paymentMethod', value)}
        />
        {!invoice && (
          <>
            <FormField
              appearance="comfortable"
              required
              disabled={busy}
              label={t('Tiền trước thuế (VND)')}
              name="baseAmount"
              onChange={(value) => {
                save.reset();
                setAmountText(value);
              }}
              hint={baseAmount !== null ? formatMoney(baseAmount, intl) : undefined}
            />
            <FormField
              key={vatLocked ? 'vat-locked' : 'vat'}
              appearance="comfortable"
              disabled={busy || vatPending || vatLocked}
              label={t('Thuế suất VAT (%)')}
              name="vatPercent"
              initialValue={vatLocked ? '0' : vatText}
              placeholder={vatLocked ? undefined : t('Theo cấu hình khách sạn')}
              onChange={(value) => {
                save.reset();
                setVatText(value);
              }}
              hint={vatLocked ? t('Khách sạn đang tắt VAT nên hóa đơn không tính thuế.') : undefined}
            />
          </>
        )}
        <FormField
          appearance="comfortable"
          multiline
          disabled={busy}
          label={t('Ghi chú')}
          name="note"
          initialValue={form.note}
          onChange={(value) => set('note', value)}
        />
        {save.error && (
          <ToastNotice tone="error" eventKey={save.error}>
            {message(requestError(save.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}

function ManualIssueDialog({ deps, invoice, onClose }: { deps: Dependencies; invoice: Einvoice; onClose: () => void }) {
  const { t, message } = useConsoleText();
  const record = useMutation(issueEinvoiceMutationOptions(deps));
  const [form, setForm] = useState({ serial: invoice.serial, invoiceNo: '', lookupCode: '', lookupUrl: '' });
  const busy = record.isPending;
  const duplicateNumber = apiErrorCode(record.error) === 'EINVOICE_DUPLICATE_NUMBER';
  const [confirmed, setConfirmed] = useState(false);
  const set = (field: keyof typeof form, value: string) => {
    record.reset();
    setForm((current) => ({ ...current, [field]: value }));
  };
  const dirty = useDraftChanges({ form, confirmed });
  const validation = useForm({
    errors: translateFieldErrors(manualIssueFieldErrors({ ...form, confirmed }), message),
    order: manualIssueFieldOrder,
    values: form,
    server: duplicateNumber
      ? {
          field: 'invoiceNo',
          message: t('Số hóa đơn đã được ghi nhận. Kiểm tra lại mẫu số, ký hiệu và số hóa đơn trên MISA.'),
        }
      : null,
    busy,
  });
  return (
    <Form
      form={validation}
      onSubmit={() => record.mutate({ kind: 'manual-issued', id: invoice.id, input: form }, { onSuccess: onClose })}
    >
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={t('Ghi nhận đã phát hành {0}', invoice.code)}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} busyLabel={t('Đang xử lý…')}>
              {t('Ghi nhận')}
            </Form.Submit>
          </>
        }
      >
        <Text muted>
          {einvoiceActions(invoice).inMisa
            ? t('Nhập số hóa đơn MISA cấp sau khi hóa đơn được ký trên MISA.')
            : t('Dùng khi hóa đơn đã được phát hành trên MISA bằng file xuất ra từ StayFlow.')}
        </Text>
        <FormField
          appearance="comfortable"
          required
          disabled={busy}
          label={t('Ký hiệu')}
          name="serial"
          initialValue={form.serial}
          onChange={(value) => set('serial', value)}
        />
        <FormField
          appearance="comfortable"
          required
          disabled={busy}
          label={t('Số hóa đơn')}
          name="invoiceNo"
          onChange={(value) => set('invoiceNo', value)}
        />
        <FormField
          appearance="comfortable"
          disabled={busy}
          label={t('Mã tra cứu')}
          name="lookupCode"
          onChange={(value) => set('lookupCode', value)}
        />
        <FormField
          appearance="comfortable"
          disabled={busy}
          label={t('Trang tra cứu')}
          name="lookupUrl"
          placeholder="https://"
          onChange={(value) => set('lookupUrl', value)}
        />
        <FieldGroup name="confirmed" label={t('Xác nhận đã kiểm tra trên MISA')}>
          <XStack gap={10} alignItems="center">
            <Checkbox
              id="invoice-issued-confirmation"
              checked={confirmed}
              disabled={busy}
              onCheckedChange={(value) => setConfirmed(value === true)}
            />
            <Label htmlFor="invoice-issued-confirmation" flex={1} cursor={busy ? 'not-allowed' : 'pointer'}>
              {t('Tôi đã kiểm tra trên MISA: hóa đơn đã ký và số hóa đơn khớp thông tin nhập ở đây.')}
            </Label>
          </XStack>
        </FieldGroup>
        {record.error && !duplicateNumber && (
          <ToastNotice tone="error" eventKey={record.error}>
            {message(requestError(record.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}

function EndInvoiceDialog({
  deps,
  kind,
  invoice,
  onClose,
}: {
  deps: Dependencies;
  kind: 'cancel' | 'delete';
  invoice: Einvoice;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const end = useMutation(issueEinvoiceMutationOptions(deps));
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const requiresMisaConfirmation = kind === 'cancel' && einvoiceActions(invoice).requiresCancellationReconciliation;
  const busy = end.isPending;
  const dirty = useDraftChanges({ reason, confirmed });
  const validation = useForm({
    errors: translateFieldErrors(
      endEinvoiceFieldErrors({ kind, reason, requiresMisaConfirmation, confirmed }),
      message,
    ),
    order: endEinvoiceFieldOrder,
    busy,
  });
  return (
    <Form
      form={validation}
      onSubmit={() =>
        end.mutate(kind === 'cancel' ? { kind, id: invoice.id, reason } : { kind, id: invoice.id }, {
          onSuccess: onClose,
        })
      }
    >
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        mode="dialog"
        title={kind === 'cancel' ? t('Hủy hóa đơn {0}?', invoice.code) : t('Xóa hóa đơn {0}?', invoice.code)}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Đóng')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} intent="danger" busyLabel={t('Đang xử lý…')}>
              {kind === 'cancel' ? t('Hủy hóa đơn') : t('Xóa hóa đơn')}
            </Form.Submit>
          </>
        }
      >
        <Text>
          {kind === 'cancel'
            ? t('Hóa đơn được giữ lại với trạng thái đã hủy.')
            : t('Hóa đơn chưa từng được xuất hay phát hành nên sẽ bị xóa hẳn.')}
        </Text>
        {requiresMisaConfirmation && (
          <InfoBanner
            title={t('Hủy trên MISA trước')}
            description={t(
              'Chỉ hủy ở đây sau khi đã xóa bản nháp hoặc hủy hóa đơn trên MISA. StayFlow không gửi lệnh hủy sang MISA.',
            )}
          />
        )}
        {requiresMisaConfirmation && (
          <FieldGroup name="confirmed" label={t('Xác nhận đã đối soát MISA')}>
            <XStack gap={10} alignItems="center">
              <Checkbox
                id="invoice-cancel-confirmation"
                checked={confirmed}
                disabled={busy}
                onCheckedChange={(value) => setConfirmed(value === true)}
              />
              <Label htmlFor="invoice-cancel-confirmation" flex={1} cursor={busy ? 'not-allowed' : 'pointer'}>
                {t('Tôi đã đối soát MISA và hoàn tất xử lý ở đó trước khi ghi nhận hủy tại StayFlow.')}
              </Label>
            </XStack>
          </FieldGroup>
        )}
        {kind === 'cancel' && (
          <FormField
            appearance="comfortable"
            required
            multiline
            disabled={busy}
            label={t('Lý do hủy')}
            name="reason"
            onChange={(value) => {
              end.reset();
              setReason(value);
            }}
          />
        )}
        {end.error && (
          <ToastNotice tone="error" eventKey={end.error}>
            {message(requestError(end.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
