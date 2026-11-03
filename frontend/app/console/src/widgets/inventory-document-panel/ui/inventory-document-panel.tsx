import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Checkbox,
  DateField,
  DetailList,
  FormField,
  FieldLabel,
  FormSection,
  Input,
  StatusPill,
  Text,
  XStack,
  YStack,
  Plus,
  Trash2,
  useCalendarFormat,
  FieldGroup,
  Form,
  useForm,
} from '@di/ui';
import {
  DesktopOverlayClose,
  useDraftChanges,
  CardActionsMenu,
  ChoiceField,
  DesktopOverlay,
  RadioCardGroup,
  SelectField,
  usePagination,
  surfaceStyles as surface,
  Pagination,
} from '@di/ui/desktop.web';
import { apiErrorCode, type HttpClient } from '@repo/shared/api';
import { formatMoney, translateFieldErrors } from '@repo/shared/lib';
import {
  catalogItemCollectionQueryOptions,
  documentPayMethodSchema,
  documentPaymentModeSchema,
  documentTypeSchema,
  inventoryDocumentCollectionQueryOptions,
  supplierCollectionQueryOptions,
  type CatalogItem,
  type DocumentStatus,
  type DocumentType,
  type InventoryDocument,
  type Supplier,
} from '@repo/entities/inventory';
import {
  choosePayment,
  documentLineField,
  inventoryDocumentFieldErrors,
  inventoryDocumentFieldOrder,
  noPaymentDraft,
  owesMoney,
  postInventoryDocumentMutationOptions,
  readDocumentLines,
  voidDocumentFieldErrors,
  voidDocumentFieldOrder,
} from '@repo/features/post-inventory-document';
import {
  contentColumnWidth,
  documentPostActionLabels,
  documentPostTitleLabels,
  documentStatusFilterLabels,
  documentStatusLabel,
  documentTypeLabels,
  paymentMethodLabels,
  requestError,
  useActiveScope,
} from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { ListEmptyState } from '@/shared/ui';
import { draftInput, draftOf, emptyLine, type DocumentDraft } from '../lib/document-draft';

type Dependencies = Parameters<typeof postInventoryDocumentMutationOptions>[0];
const statusTone = (status: DocumentStatus) =>
  status === 'POSTED' ? 'success' : status === 'VOID' ? 'neutral' : 'warning';

export interface InventoryDocumentPanelProps {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
  today: string;
  canCreate: boolean;
  canPost: boolean;
  canVoid: boolean;
  /** Supplier names and the supplier picker need `inventory.supplier.read`. */
  canReadSuppliers: boolean;
}

/** Stock documents: drafts are edited, then posted to move stock (a receipt may open a payable) or voided. */
export function InventoryDocumentPanel({
  today,
  canCreate,
  canPost,
  canVoid,
  canReadSuppliers,
  ...props
}: InventoryDocumentPanelProps) {
  const { t, intl } = useConsoleText();
  const calendar = useCalendarFormat(intl);
  const queryClient = useQueryClient();
  const getScope = useActiveScope(props.getScope);
  const deps: Dependencies = { ...props, getScope, queryClient };
  const [type, setType] = useState<DocumentType | ''>('');
  const [status, setStatus] = useState<DocumentStatus | ''>('');
  const documents = useQuery(
    inventoryDocumentCollectionQueryOptions(deps, { ...(type ? { type } : {}), ...(status ? { status } : {}) }),
  );
  const items = useQuery(catalogItemCollectionQueryOptions(deps, { type: 'GOODS' }));
  const suppliers = useQuery({ ...supplierCollectionQueryOptions(deps), enabled: canReadSuppliers });
  const itemById = useMemo(() => new Map((items.data ?? []).map((item) => [item.id, item])), [items.data]);
  const supplierById = useMemo(
    () => new Map((suppliers.data ?? []).map((supplier) => [supplier.id, supplier])),
    [suppliers.data],
  );
  const rows = useMemo(
    () =>
      [...(documents.data ?? [])].sort(
        (a, b) => b.documentDate.localeCompare(a.documentDate) || b.createdAt.localeCompare(a.createdAt),
      ),
    [documents.data],
  );
  const paging = usePagination(rows);
  const filtered = !!(type || status);
  // The empty state offers the same button, so the toolbar one steps aside while there is no document at all.
  const first = documents.isSuccess && rows.length === 0 && !filtered;
  const [editing, setEditing] = useState<InventoryDocument | null>();
  const [viewing, setViewing] = useState<InventoryDocument>();
  const [confirming, setConfirming] = useState<{ document: InventoryDocument; kind: 'post' | 'void' }>();
  const money = (amount: number) => formatMoney(amount, intl);
  const actions = (document: InventoryDocument) => [
    { label: t('Xem chi tiết'), onSelect: () => setViewing(document) },
    ...(document.status === 'DRAFT' && canCreate
      ? [{ label: t('Sửa phiếu'), onSelect: () => setEditing(document) }]
      : []),
    ...(document.status === 'DRAFT' && canPost
      ? [
          {
            label: t(documentPostActionLabels[document.type]),
            onSelect: () => setConfirming({ document, kind: 'post' }),
          },
        ]
      : []),
    ...(document.status !== 'VOID' && canVoid
      ? [
          {
            label: t('Hủy phiếu'),
            destructive: true,
            separatorBefore: true,
            onSelect: () => setConfirming({ document, kind: 'void' }),
          },
        ]
      : []),
  ];
  return (
    <YStack gap={20} minWidth={0}>
      <section className={surface.list} aria-label={t('Phiếu kho')}>
        <div data-console-toolbar="true" className={surface.toolbarRow}>
          <div className={surface.filter}>
            <SelectField
              appearance="popover"
              accessibilityLabel={t('Loại phiếu')}
              value={type}
              onValueChange={(value) => setType(value as DocumentType | '')}
              options={[
                { value: '', label: t('Mọi loại phiếu') },
                ...documentTypeSchema.options.map((value) => ({ value, label: t(documentTypeLabels[value] ?? value) })),
              ]}
            />
          </div>
          <div className={surface.filter}>
            <SelectField
              appearance="popover"
              accessibilityLabel={t('Trạng thái')}
              value={status}
              onValueChange={(value) => setStatus(value as DocumentStatus | '')}
              options={[
                { value: '', label: t('Mọi trạng thái') },
                ...(['DRAFT', 'POSTED', 'VOID'] as const).map((value) => ({
                  value,
                  label: t(documentStatusFilterLabels[value] ?? value),
                })),
              ]}
            />
          </div>
          {canCreate && !first && (
            <div data-console-toolbar="true" className={surface.toolbarActions}>
              <Button onPress={() => setEditing(null)}>
                <Plus size={16} color="$primaryForeground" />
                {t('Tạo phiếu kho')}
              </Button>
            </div>
          )}
        </div>
        {documents.isPending && (
          <div className={surface.state}>
            <Text muted>{t('Đang tải phiếu kho…')}</Text>
          </div>
        )}
        {documents.isError && (
          <>
            <ToastNotice
              action={{ label: t('Thử lại'), onPress: () => void documents.refetch() }}
              eventKey={documents.error}
            >
              {t('Không tải được phiếu kho.')}
            </ToastNotice>
            <LoadFailedState message={t('Chưa tải được phiếu kho.')} onRetry={() => void documents.refetch()} />
          </>
        )}
        {documents.isSuccess && (
          <>
            <div className={surface.tableFlat}>
              <DataTable
                fit
                appearance="flat"
                label={t('Phiếu kho')}
                filtered={filtered}
                emptyState={
                  <ListEmptyState
                    title={t('Chưa có phiếu kho')}
                    message={t('Ghi nhận hàng nhập, xuất, điều chỉnh và kiểm kê.')}
                    step={
                      canCreate
                        ? {
                            hint: t('Tạo phiếu đầu tiên sau khi đã có mặt hàng.'),
                            label: t('Tạo phiếu kho'),
                            onPress: () => setEditing(null),
                          }
                        : undefined
                    }
                  />
                }
                rows={paging.rows}
                rowKey={(document) => document.id}
                columns={[
                  {
                    key: 'code',
                    title: t('Mã'),
                    width: 120,
                    minWidth: contentColumnWidth(
                      t('Mã'),
                      paging.rows.map((document) => document.code),
                      { extra: 12 },
                    ),
                    render: (document) => (
                      <Text fontSize={14} fontWeight="600">
                        {document.code}
                      </Text>
                    ),
                  },
                  {
                    key: 'type',
                    title: t('Loại phiếu'),
                    width: 150,
                    minWidth: contentColumnWidth(
                      t('Loại phiếu'),
                      paging.rows.map((document) => t(documentTypeLabels[document.type] ?? document.type)),
                    ),
                    render: (document) => (
                      <Text fontSize={14}>{t(documentTypeLabels[document.type] ?? document.type)}</Text>
                    ),
                  },
                  {
                    key: 'date',
                    title: t('Ngày chứng từ'),
                    width: 130,
                    minWidth: contentColumnWidth(
                      t('Ngày chứng từ'),
                      paging.rows.map((document) => calendar.short(document.documentDate)),
                    ),
                    render: (document) => <Text fontSize={14}>{calendar.short(document.documentDate)}</Text>,
                  },
                  {
                    key: 'supplier',
                    title: t('Nhà cung cấp'),
                    // R6-web-13: the supplier takes the spare width and wraps to a second line before it is cut.
                    width: 300,
                    render: (document) => (
                      <Text fontSize={14} numberOfLines={2}>
                        {document.supplierId ? (supplierById.get(document.supplierId)?.name ?? '—') : '—'}
                      </Text>
                    ),
                  },
                  {
                    key: 'total',
                    title: t('Giá trị'),
                    width: 140,
                    minWidth: contentColumnWidth(
                      t('Giá trị'),
                      paging.rows.map((document) => money(document.total)),
                    ),
                    align: 'right',
                    render: (document) => <Text fontSize={14}>{money(document.total)}</Text>,
                  },
                  {
                    key: 'status',
                    title: t('Trạng thái'),
                    width: 130,
                    minWidth: contentColumnWidth(
                      t('Trạng thái'),
                      paging.rows.map((document) => t(documentStatusLabel(document.type, document.status))),
                      { extra: 40 },
                    ),
                    render: (document) => (
                      <StatusPill compact tone={statusTone(document.status)}>
                        {t(documentStatusLabel(document.type, document.status))}
                      </StatusPill>
                    ),
                  },
                  {
                    key: 'actions',
                    title: t('Thao tác'),
                    width: 90,
                    align: 'right',
                    render: (document) => (
                      <span className={surface.rowMenu}>
                        <CardActionsMenu
                          label={t('Thao tác cho {0}', document.code)}
                          width={200}
                          options={actions(document)}
                        />
                      </span>
                    ),
                  },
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
                label={t('Phân trang phiếu kho')}
              />
            </div>
          </>
        )}
      </section>
      {viewing && (
        <InventoryDocumentDetail
          viewing={viewing}
          itemById={itemById}
          supplierById={supplierById}
          onClose={() => setViewing(undefined)}
        />
      )}
      {editing !== undefined && (
        <DocumentEditor
          key={editing?.id ?? 'new'}
          deps={deps}
          document={editing}
          today={today}
          canPost={canPost}
          items={(items.data ?? []).filter((item) => item.isActive || editing?.lines.some((l) => l.itemId === item.id))}
          suppliers={(suppliers.data ?? []).filter(
            (supplier) => supplier.isActive || supplier.id === editing?.supplierId,
          )}
          onClose={() => setEditing(undefined)}
        />
      )}
      {confirming && (
        <ConfirmDocumentDialog
          deps={deps}
          document={confirming.document}
          kind={confirming.kind}
          money={money}
          onRecount={
            canCreate
              ? () => {
                  setEditing(confirming.document);
                  setConfirming(undefined);
                }
              : undefined
          }
          onClose={() => setConfirming(undefined)}
        />
      )}
    </YStack>
  );
}

function DocumentEditor({
  deps,
  document,
  today,
  canPost,
  items,
  suppliers,
  onClose,
}: {
  deps: Dependencies;
  document: InventoryDocument | null;
  today: string;
  canPost: boolean;
  items: readonly CatalogItem[];
  suppliers: readonly Supplier[];
  onClose: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const lineFieldId = useId();
  const [recounted, setRecounted] = useState(false);
  // The draft this form saved when the stock step failed afterwards: the next press edits it instead of creating another.
  const [created, setCreated] = useState<InventoryDocument | null>(null);
  const current = document ?? created;
  // What the server holds once a save went through, so closing the form after it asks nothing about unsaved input.
  const [savedDraft, setSavedDraft] = useState<{ draft: DocumentDraft; recounted: boolean }>();
  const [sending, setSending] = useState(false);
  const save = useMutation(postInventoryDocumentMutationOptions(deps));
  const sequence = useRef(0);
  const nextKey = () => `new-${(sequence.current += 1)}`;
  const [draft, setDraft] = useState<DocumentDraft>(() =>
    document
      ? draftOf(document)
      : {
          type: 'IN',
          supplierId: '',
          documentDate: today,
          payment: noPaymentDraft,
          note: '',
          lines: [emptyLine('new-0')],
        },
  );
  const parsed = readDocumentLines(draft.type, draft.lines);
  const input = draftInput(draft);
  const owes = owesMoney(draft.type, parsed.total);
  const busy = sending;
  const form = useForm({
    errors: translateFieldErrors(inventoryDocumentFieldErrors(draft, canPost), message),
    order: inventoryDocumentFieldOrder(draft.lines),
    busy,
  });
  const edit = (change: Partial<DocumentDraft>) => {
    if (change.lines) setRecounted(false);
    save.reset();
    setDraft((current) => ({ ...current, ...change }));
  };
  const editLine = (key: string, change: Partial<DocumentDraft['lines'][number]>) => {
    edit({ lines: draft.lines.map((line) => (line.key === key ? { ...line, ...change } : line)) });
  };
  /** Saves the draft (create, or edit when it exists), then moves stock when `applyStock`; a failed step is on `save.error`. */
  const run = async (applyStock: boolean) => {
    if (!input || sending) return;
    setSending(true);
    try {
      const saved = current
        ? await save.mutateAsync({
            kind: 'update',
            id: current.id,
            type: draft.type,
            input: { ...input, ...(draft.type === 'STOCKTAKE' && recounted ? { recounted: true } : {}) },
          })
        : await save.mutateAsync({
            kind: 'create',
            input: {
              type: draft.type,
              ...(input.supplierId ? { supplierId: input.supplierId } : {}),
              ...(input.documentDate ? { documentDate: input.documentDate } : {}),
              ...(input.payment ? { payment: input.payment } : {}),
              ...(input.note ? { note: input.note } : {}),
              lines: input.lines,
            },
          });
      if (!current) setCreated(saved);
      setSavedDraft({ draft, recounted });
      if (applyStock) await save.mutateAsync({ kind: 'post', id: saved.id });
      onClose();
    } catch {
      // `save.error` shows below; a draft that was saved stays open to edit and try again.
    } finally {
      setSending(false);
    }
  };
  const postLabel = t(documentPostActionLabels[draft.type]);
  const stockStepFailed = save.isError && save.variables?.kind === 'post';
  const qtyHint =
    draft.type === 'ADJUST'
      ? t('Số dương để tăng, số âm để giảm tồn.')
      : draft.type === 'STOCKTAKE'
        ? t('Số lượng thực đếm, mỗi mặt hàng một dòng.')
        : t('Số lượng lớn hơn 0.');
  const dirty = useDraftChanges({ draft, recounted }, savedDraft);
  return (
    <Form form={form} onSubmit={() => void run(canPost)}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        mode="drawer"
        title={current ? t('Sửa phiếu {0}', current.code) : t('Tạo phiếu kho')}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            {canPost && (
              <Button
                intent="outline"
                disabled={busy}
                onPress={() => form.submit(() => void run(false), { only: (field) => field !== 'payment' })}
              >
                {t('Lưu nháp')}
              </Button>
            )}
            <Form.Submit component={Button} busyLabel={t('Đang xử lý…')}>
              {canPost ? postLabel : t('Lưu nháp')}
            </Form.Submit>
          </>
        }
      >
        {!current && (
          <ChoiceField
            label={t('Loại phiếu')}
            value={draft.type}
            disabled={busy}
            onValueChange={(value) => edit({ type: value as DocumentType })}
            options={documentTypeSchema.options.map((value) => ({
              value,
              label: t(documentTypeLabels[value] ?? value),
            }))}
          />
        )}
        <DateField
          label={t('Ngày chứng từ')}
          value={draft.documentDate}
          max={today}
          disabled={busy}
          onValueChange={(documentDate) => edit({ documentDate })}
        />
        {(suppliers.length > 0 || (owes && draft.payment.mode === 'LATER')) && (
          <ChoiceField
            label={t('Nhà cung cấp')}
            name="supplierId"
            value={draft.supplierId}
            disabled={busy}
            onValueChange={(supplierId) => edit({ supplierId })}
            options={[
              { value: '', label: t('Không có nhà cung cấp') },
              ...suppliers.map((supplier) => ({ value: supplier.id, label: supplier.name })),
            ]}
          />
        )}
        <FormSection title={t('Dòng hàng')} description={qtyHint}>
          {draft.lines.map((line, index) => (
            <FieldGroup key={line.key} name={documentLineField(line.key)} label={t('Dòng hàng {0}', index + 1)}>
              <XStack gap={8} alignItems="flex-end" flexWrap="wrap">
                <YStack flex={2} minWidth={130} gap={6}>
                  <FieldLabel
                    htmlFor={`${lineFieldId}-${line.key}-item`}
                    aria-label={t('Mặt hàng dòng {0}', index + 1)}
                  >
                    {t('Mặt hàng')}
                  </FieldLabel>
                  <SelectField
                    id={`${lineFieldId}-${line.key}-item`}
                    appearance="popover"
                    accessibilityLabel={t('Mặt hàng dòng {0}', index + 1)}
                    value={line.itemId}
                    disabled={busy}
                    onValueChange={(itemId) => editLine(line.key, { itemId })}
                    options={[
                      { value: '', label: t('Chọn mặt hàng') },
                      ...items.map((item) => ({ value: item.id, label: `${item.name} (${item.unit})` })),
                    ]}
                  />
                </YStack>
                <YStack flex={1} minWidth={70} gap={6}>
                  <FieldLabel htmlFor={`${lineFieldId}-${line.key}-qty`} aria-label={t('Số lượng dòng {0}', index + 1)}>
                    {t('Số lượng')}
                  </FieldLabel>
                  <Input
                    id={`${lineFieldId}-${line.key}-qty`}
                    aria-label={t('Số lượng dòng {0}', index + 1)}
                    placeholder={t('Số lượng')}
                    value={line.qtyText}
                    disabled={busy}
                    onChangeText={(qtyText) => editLine(line.key, { qtyText })}
                  />
                </YStack>
                <YStack flex={1} minWidth={100} gap={6}>
                  <FieldLabel htmlFor={`${lineFieldId}-${line.key}-cost`} aria-label={t('Đơn giá dòng {0}', index + 1)}>
                    {t('Đơn giá')}
                  </FieldLabel>
                  <Input
                    id={`${lineFieldId}-${line.key}-cost`}
                    aria-label={t('Đơn giá dòng {0}', index + 1)}
                    placeholder={t('Đơn giá')}
                    value={line.costText}
                    disabled={busy}
                    onChangeText={(costText) => editLine(line.key, { costText })}
                  />
                </YStack>
                <Button
                  intent="ghost"
                  iconOnly
                  aria-label={t('Xóa dòng {0}', index + 1)}
                  disabled={busy || draft.lines.length === 1}
                  onPress={() => edit({ lines: draft.lines.filter((item) => item.key !== line.key) })}
                >
                  <Trash2 size={16} color="$actionTextThemed" />
                </Button>
              </XStack>
            </FieldGroup>
          ))}
          <XStack gap={12} alignItems="center" justifyContent="space-between" flexWrap="wrap">
            <FieldGroup name="lines" label={t('Dòng hàng')} gap={16} flex={1} minWidth={160}>
              <XStack>
                <Button
                  intent="outline"
                  disabled={busy || draft.lines.length >= 200}
                  onPress={() => edit({ lines: [...draft.lines, emptyLine(nextKey())] })}
                >
                  <Plus size={16} color="$actionTextThemed" />
                  {t('Thêm dòng')}
                </Button>
              </XStack>
            </FieldGroup>
            <Text fontWeight="700">{t('Tổng: {0}', formatMoney(parsed.total, intl))}</Text>
          </XStack>
        </FormSection>
        {owes && (
          <FormSection title={t('Thanh toán')}>
            <FieldGroup name="payment" label={t('Thanh toán')} gap={12}>
              <RadioCardGroup
                label={t('Thanh toán')}
                value={draft.payment.mode}
                disabled={busy}
                options={[
                  { value: 'PAID', title: t('Đã trả') },
                  { value: 'LATER', title: t('Trả sau') },
                ]}
                onValueChange={(value) => {
                  const mode = documentPaymentModeSchema.safeParse(value);
                  if (mode.success)
                    edit({ payment: choosePayment(draft.payment, mode.data, draft.documentDate ?? today) });
                }}
              />
            </FieldGroup>
            {draft.payment.mode === 'PAID' && (
              <ChoiceField
                label={t('Cách trả')}
                hint={t('Tự ghi vào sổ quỹ khi nhập kho.')}
                value={draft.payment.method}
                disabled={busy}
                onValueChange={(method) => edit({ payment: { ...draft.payment, method } })}
                options={documentPayMethodSchema.options.map((value) => ({
                  value,
                  label: t(paymentMethodLabels[value] ?? value),
                }))}
              />
            )}
            {draft.payment.mode === 'LATER' && (
              <DateField
                label={t('Hạn trả')}
                hint={t('Tự vào Công nợ khi nhập kho.')}
                value={draft.payment.dueDate}
                min={draft.documentDate ?? undefined}
                disabled={busy}
                onValueChange={(dueDate) => edit({ payment: { ...draft.payment, dueDate } })}
              />
            )}
          </FormSection>
        )}
        <FormField
          appearance="comfortable"
          multiline
          disabled={busy}
          label={t('Ghi chú')}
          name="note"
          initialValue={draft.note}
          onChange={(note) => edit({ note })}
        />
        {current && draft.type === 'STOCKTAKE' && (
          <YStack gap={8}>
            <Text muted>
              {t(
                'Nếu kho có nhập, xuất hoặc bán hàng sau lần đếm trước, hãy kiểm đếm lại và cập nhật số lượng trước khi xác nhận.',
              )}
            </Text>
            <XStack gap={12} alignItems="center">
              <Checkbox
                aria-label={t('Tôi đã kiểm đếm lại toàn bộ mặt hàng trong phiếu')}
                checked={recounted}
                disabled={busy}
                onCheckedChange={(checked) => setRecounted(checked === true)}
              />
              <Text flex={1}>{t('Tôi đã kiểm đếm lại toàn bộ mặt hàng trong phiếu')}</Text>
            </XStack>
          </YStack>
        )}
        {save.error && (
          <ToastNotice tone="error" eventKey={save.error}>
            {message(requestError(save.error))}
          </ToastNotice>
        )}
        {current && stockStepFailed && (
          <Text color="$desktopDangerText">
            {t('Đã lưu nháp phiếu {0} nhưng chưa xong. Sửa nếu cần rồi bấm lại "{1}".', current.code, postLabel)}
          </Text>
        )}
      </DesktopOverlay>
    </Form>
  );
}

function ConfirmDocumentDialog({
  deps,
  document,
  kind,
  money,
  onRecount,
  onClose,
}: {
  deps: Dependencies;
  document: InventoryDocument;
  kind: 'post' | 'void';
  money: (amount: number) => string;
  onRecount?: () => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const change = useMutation(postInventoryDocumentMutationOptions(deps));
  const [reason, setReason] = useState('');
  const busy = change.isPending;
  const staleCount = apiErrorCode(change.error) === 'INVENTORY_STOCKTAKE_STALE';
  const dirty = useDraftChanges(reason);
  const form = useForm({
    errors: translateFieldErrors(kind === 'void' ? voidDocumentFieldErrors({ reason }) : {}, message),
    order: voidDocumentFieldOrder,
    busy,
  });
  return (
    <Form
      form={form}
      onSubmit={() =>
        change.mutate(kind === 'post' ? { kind, id: document.id } : { kind, id: document.id, reason }, {
          onSuccess: onClose,
        })
      }
    >
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        mode="dialog"
        title={
          kind === 'post'
            ? t(documentPostTitleLabels[document.type], document.code)
            : t('Hủy phiếu {0}?', document.code)
        }
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Đóng')}
            </DesktopOverlayClose>
            {/* A stale stocktake must be recounted first; the dialog says so below. */}
            <Form.Submit
              component={Button}
              intent={kind === 'void' ? 'danger' : 'primary'}
              disabled={staleCount}
              busyLabel={t('Đang xử lý…')}
            >
              {kind === 'post' ? t(documentPostActionLabels[document.type]) : t('Hủy phiếu')}
            </Form.Submit>
          </>
        }
      >
        <Text>
          {kind === 'post'
            ? document.payment?.mode === 'PAID'
              ? t(
                  'Tồn kho được cập nhật và khoản chi {0} được ghi vào sổ quỹ ({1}). Sau đó phiếu không sửa được.',
                  money(document.total),
                  t(paymentMethodLabels[document.payment.method] ?? document.payment.method),
                )
              : document.payment?.mode === 'LATER'
                ? t('Tồn kho được cập nhật và một khoản phải trả {0} được ghi cho nhà cung cấp.', money(document.total))
                : t('Tồn kho được cập nhật theo các dòng của phiếu. Sau đó phiếu không sửa được.')
            : document.status !== 'POSTED'
              ? t('Phiếu nháp sẽ bị hủy.')
              : document.payment?.mode === 'PAID'
                ? t('Tồn kho được hoàn lại và khoản chi trong sổ quỹ được hoàn lại.')
                : t('Tồn kho được hoàn lại và khoản phải trả đi kèm (nếu có) bị hủy.')}
        </Text>
        {kind === 'void' && (
          <FormField
            appearance="comfortable"
            required
            multiline
            disabled={busy}
            label={t('Lý do hủy')}
            name="reason"
            onChange={(value) => {
              change.reset();
              setReason(value);
            }}
          />
        )}
        {staleCount && (
          <YStack gap={12}>
            <Text color="$desktopDangerText">
              {t(
                'Kho đã phát sinh thay đổi sau lần kiểm đếm. Phiếu chưa cập nhật tồn; hãy đếm lại trước khi tiếp tục.',
              )}
            </Text>
            {onRecount ? (
              <Button intent="outline" onPress={onRecount}>
                {t('Kiểm đếm lại')}
              </Button>
            ) : (
              <Text>{t('Nhờ người có quyền sửa phiếu cập nhật kết quả kiểm đếm.')}</Text>
            )}
          </YStack>
        )}
        {!staleCount && change.error && (
          <ToastNotice tone="error" eventKey={change.error}>
            {message(requestError(change.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}

export function InventoryDocumentDetail({
  viewing,
  itemById,
  supplierById,
  onClose,
}: {
  viewing: InventoryDocument;
  itemById: ReadonlyMap<string, { name: string }>;
  supplierById: ReadonlyMap<string, { name: string }>;
  onClose: () => void;
}) {
  const { t, intl } = useConsoleText();
  const calendar = useCalendarFormat(intl);
  const money = (amount: number) => formatMoney(amount, intl);
  const paid = viewing.payment;
  const payment = !paid
    ? '—'
    : paid.mode === 'PAID'
      ? t('Đã trả · {0}', t(paymentMethodLabels[paid.method] ?? paid.method))
      : paid.dueDate
        ? t('Trả sau · hạn {0}', calendar.short(paid.dueDate))
        : t('Trả sau');
  return (
    <DesktopOverlay mode="drawer" showClose title={t('Phiếu {0}', viewing.code)} onClose={onClose}>
      <DetailList
        items={[
          [t('Loại phiếu'), t(documentTypeLabels[viewing.type] ?? viewing.type)],
          [t('Trạng thái'), t(documentStatusLabel(viewing.type, viewing.status))],
          [t('Ngày chứng từ'), calendar.short(viewing.documentDate)],
          [t('Nhà cung cấp'), viewing.supplierId ? (supplierById.get(viewing.supplierId)?.name ?? '—') : '—'],
          [t('Thanh toán'), payment],
          [t('Giá trị'), money(viewing.total)],
          [t('Ghi chú'), viewing.note ?? '—'],
          ...(viewing.voidReason ? ([[t('Lý do hủy'), viewing.voidReason]] as [string, string][]) : []),
        ]}
      />
      <DataTable
        fit
        appearance="flat"
        label={t('Dòng hàng')}
        rows={viewing.lines}
        rowKey={(line) => line.id}
        columns={[
          {
            key: 'item',
            title: t('Mặt hàng'),
            width: 240,
            render: (line) => (
              <Text fontSize={14} numberOfLines={2}>
                {itemById.get(line.itemId)?.name ?? line.itemId}
              </Text>
            ),
          },
          {
            key: 'qty',
            title: t('Số lượng'),
            width: 90,
            align: 'right',
            render: (line) => <Text fontSize={14}>{line.qty}</Text>,
          },
          {
            key: 'cost',
            title: t('Đơn giá'),
            width: 120,
            align: 'right',
            render: (line) => <Text fontSize={14}>{money(line.unitCost)}</Text>,
          },
          {
            key: 'total',
            title: t('Thành tiền'),
            width: 130,
            align: 'right',
            render: (line) => <Text fontSize={14}>{money(line.lineTotal)}</Text>,
          },
        ]}
      />
    </DesktopOverlay>
  );
}
