import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button, Form, FormField, groupMoneyDraft, Text, ToastNotice, useForm } from '@di/ui';
import { ChoiceField, DesktopOverlay, DesktopOverlayClose, useDraftChanges } from '@di/ui/desktop.web';
import {
  amountToCollect,
  coversRoom,
  creditableAmount,
  isOnAccount,
  maxAdjustmentReduction,
  moneyMethods,
  paymentMethods,
  refundableAmount,
  settledReceivableRefundMaximum,
  settledReceivableRefundOptions,
  type FolioAccount,
  type PaymentMethod,
} from '@repo/entities/folio';
import { paymentFieldErrors, recordPaymentMutationOptions } from '@repo/features/record-payment';
import { refundFieldErrors, refundPaymentMutationOptions } from '@repo/features/refund-payment';
import {
  noReceivableParty,
  receivableFieldErrors,
  receivablePartyInput,
  receivableServerField,
  transferFolioReceivableMutationOptions,
  type ReceivablePartyDraft,
} from '@repo/features/transfer-folio-receivable';
import { adjustFolioMutationOptions, adjustmentFieldErrors } from '@repo/features/adjust-folio';
import { formatMoney, parseMoney, translateFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { newIdempotencyKey, paymentMethodLabels, requestError, serverFieldError } from '@/shared/lib';
import { ReceivablePartyField } from './receivable-party-field';
import { PendingServiceCashNotice } from './pending-service-cash-notice';
import type { ReservationFolioDependencies } from './reservation-folio-dialog';

export type FolioMoneyAction = 'payment' | 'refund' | 'receivable' | 'fee' | 'reduction';
const labels = {
  payment: 'Thu tiền',
  refund: 'Hoàn tiền',
  receivable: 'Chuyển cho bên khác trả',
  fee: 'Thêm khoản phí',
  reduction: 'Giảm trừ',
} as const;
/** The dialog's fields in visual order; each action checks its own. */
const fieldOrder = ['amount', 'partyName', 'contactName', 'contactPhone', 'contactEmail', 'reason'] as const;
type FolioMoneyField = (typeof fieldOrder)[number];
/** A payment or receivable note is typed in the dialog's reason field. */
const noteOnReason = ({ note, ...errors }: FieldErrors<FolioMoneyField | 'note'>): FieldErrors<FolioMoneyField> =>
  note ? { ...errors, reason: note } : errors;
const WHOLE_GROUP = '';

export function FolioMoneyDialog({
  action,
  dependencies,
  account,
  accountLabel,
  roomId,
  roomLabel,
  onClose,
  onPending,
  onSuccess,
  prefill = false,
  onOpenServices,
  refreshing = false,
}: {
  action: FolioMoneyAction;
  dependencies: ReservationFolioDependencies;
  account: FolioAccount;
  accountLabel: string;
  /** The room the desk has open: the default of any choice of room. */
  roomId: string;
  roomLabel: (reservationId: string) => string;
  onClose: () => void;
  onPending: (pending: boolean) => void;
  onSuccess?: () => void;
  /** Checkout settles the balance, so the amount starts there. */
  prefill?: boolean;
  onOpenServices?: (id: string) => void;
  refreshing?: boolean;
}) {
  const { t, message, intl } = useConsoleText();
  const { folio, rooms } = account;
  const adjusting = action === 'fee' || action === 'reduction';
  const payment = useMutation(recordPaymentMutationOptions(dependencies));
  const refund = useMutation(refundPaymentMutationOptions(dependencies));
  const receivable = useMutation(transferFolioReceivableMutationOptions(dependencies));
  const adjustment = useMutation(adjustFolioMutationOptions(dependencies));
  const mutation =
    action === 'payment' ? payment : action === 'refund' ? refund : action === 'receivable' ? receivable : adjustment;
  const [idempotencyKey] = useState(newIdempotencyKey);
  const [amountText, setAmountText] = useState(
    action === 'payment' && (prefill || (folio.pendingCashAmount ?? 0) > 0)
      ? String(amountToCollect(folio))
      : action === 'receivable' || (prefill && !adjusting)
        ? String(Math.abs(folio.balance))
        : '',
  );
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [sourcePaymentId, setSourcePaymentId] = useState('');
  const [reason, setReason] = useState('');
  const [party, setParty] = useState<ReceivablePartyDraft>(noReceivableParty);
  // Another party or contact is another intent to the server, so it takes its own key; a retry of the same one keeps
  // it. The other actions keep the dialog's single key: their retry after a lost reply must not pay a second time.
  const transferIntent = useRef<{ debtor: string; key: string } | null>(null);
  const shared = rooms.length > 1;
  const openRoom = coversRoom(account, roomId) ? roomId : (rooms[0]?.reservationId ?? roomId);
  // A receipt on a shared account belongs to the whole group unless the desk names a room; a line always names one.
  const [room, setRoom] = useState(shared && !adjusting ? WHOLE_GROUP : openRoom);
  const parsed = parseMoney(amountText);
  const amount = action === 'reduction' && parsed !== null ? -parsed : parsed;
  const busy = mutation.isPending;
  const dirty = useDraftChanges({ amountText, method, sourcePaymentId, reason, party, room });
  const sourceOptions = settledReceivableRefundOptions(folio);
  const maximum = sourcePaymentId
    ? settledReceivableRefundMaximum(folio, sourcePaymentId)
    : isOnAccount(method)
      ? creditableAmount(folio, method)
      : refundableAmount(folio);
  const problems: FieldErrors<FolioMoneyField> =
    action === 'payment'
      ? noteOnReason(paymentFieldErrors({ amount, note: reason }))
      : action === 'refund'
        ? refundFieldErrors({ amount, maximum, reason })
        : action === 'receivable'
          ? noteOnReason(receivableFieldErrors({ amount, party, note: reason }))
          : adjustmentFieldErrors({ folioId: folio.id, amount, reason });
  const refusedField = receivableServerField(receivable.error, party);
  const refused = serverFieldError(receivable.error, refusedField === 'note' ? 'reason' : refusedField, message);
  const form = useForm({
    errors: translateFieldErrors(problems, message),
    order: fieldOrder,
    server: refused,
    busy,
  });
  // The party field changes shape with its mode: the desk carries on where the new shape asks for it.
  const partyMode = useRef(party.mode);
  useEffect(() => {
    if (partyMode.current === party.mode) return;
    partyMode.current = party.mode;
    form.focus(party.mode === 'picked' ? 'reason' : 'partyName');
  }, [form, party.mode]);
  // The balance moved since the dialog opened: the text under the amount says to reopen it, so nothing is sent.
  const staleBalance = action === 'receivable' && amount !== folio.balance;
  const cashPending = action === 'receivable' && (folio.pendingCashAmount ?? 0) > 0;
  const target = { folioId: folio.id, ...(room === WHOLE_GROUP ? {} : { reservationId: room }) };
  const change = (apply: () => void) => {
    mutation.reset();
    apply();
  };
  const callbacks = {
    onSuccess: () => {
      onClose();
      onSuccess?.();
    },
    onSettled: () => onPending(false),
  };
  const submit = () => {
    if (amount === null || staleBalance || cashPending || refreshing) return;
    onPending(true);
    if (action === 'payment')
      payment.mutate({ ...target, idempotencyKey, amount, method, note: reason.trim() || undefined }, callbacks);
    else if (action === 'refund')
      refund.mutate(
        {
          ...target,
          idempotencyKey,
          amount,
          method,
          reason: reason.trim(),
          sourcePaymentId: sourcePaymentId || undefined,
        },
        callbacks,
      );
    else if (action === 'receivable') {
      const debtor = receivablePartyInput(party);
      const fingerprint = JSON.stringify(debtor);
      if (transferIntent.current?.debtor !== fingerprint)
        transferIntent.current = { debtor: fingerprint, key: newIdempotencyKey() };
      receivable.mutate(
        { ...target, ...debtor, idempotencyKey: transferIntent.current.key, amount, note: reason.trim() || undefined },
        callbacks,
      );
    } else adjustment.mutate({ ...target, idempotencyKey, amount, reason: reason.trim() }, callbacks);
  };
  return (
    <Form form={form} onSubmit={submit}>
      <DesktopOverlay
        mode="dialog"
        title={t(labels[action])}
        showClose
        isDirty={dirty}
        closeDisabled={busy}
        onClose={onClose}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit
              component={Button}
              disabled={staleBalance || cashPending || refreshing}
              busyLabel={t('Đang xử lý…')}
            >
              {t('Xác nhận')}
            </Form.Submit>
          </>
        }
      >
        <Text muted>{accountLabel}</Text>
        {cashPending && (
          <PendingServiceCashNotice account={account} roomLabel={roomLabel} onOpenServices={onOpenServices} />
        )}
        {action === 'payment' && (folio.pendingCashAmount ?? 0) > 0 && (
          <Text muted>
            {t('Đã trừ {0} buồng phòng đã thu, đang chờ xác nhận.', formatMoney(folio.pendingCashAmount ?? 0, intl))}
          </Text>
        )}
        {action === 'refund' && sourceOptions.length > 0 && (
          <ChoiceField
            label={t('Nguồn hoàn tiền')}
            value={sourcePaymentId}
            disabled={busy}
            options={[
              { value: '', label: t('Tiền đã thu tại quầy') },
              ...sourceOptions.map((source) => ({
                value: source.sourcePaymentId,
                label: `${source.partyName} · ${formatMoney(source.originalAmount, intl)} · ${source.sourcePaymentId}`,
              })),
            ]}
            onValueChange={(value) =>
              change(() => {
                setSourcePaymentId(value);
                setMethod('CASH');
              })
            }
          />
        )}
        {shared && (action === 'payment' || adjusting) && (
          <ChoiceField
            label={t(adjusting ? 'Phòng' : 'Thu cho')}
            required
            value={room}
            disabled={busy}
            options={[
              ...(adjusting ? [] : [{ value: WHOLE_GROUP, label: t('Cả đoàn') }]),
              ...rooms.map(({ reservationId }) => ({ value: reservationId, label: roomLabel(reservationId) })),
            ]}
            onValueChange={(value) => change(() => setRoom(value))}
          />
        )}
        <FormField
          appearance="comfortable"
          label={t('Số tiền (VND)')}
          name="amount"
          initialValue={action === 'receivable' ? groupMoneyDraft(amountText, intl) : amountText}
          required
          disabled={busy || action === 'receivable'}
          onChange={(value) => change(() => setAmountText(value))}
          hint={
            action === 'refund'
              ? t('Có thể hoàn tối đa {0}', formatMoney(maximum, intl))
              : action === 'receivable'
                ? t('Chuyển toàn bộ số còn lại cho bên này trả.')
                : action === 'reduction'
                  ? t('Trước thuế, giảm tối đa {0}.', formatMoney(maxAdjustmentReduction(folio), intl))
                  : action === 'fee'
                    ? t('Trước thuế. Thuế theo chính sách hiện tại của khách sạn.')
                    : undefined
          }
        />
        {action === 'receivable' && amount !== folio.balance && (
          <Text muted fontSize={13}>
            {t('Số dư đã thay đổi thành {0}. Đóng và mở lại để xác nhận số dư mới.', formatMoney(folio.balance, intl))}
          </Text>
        )}
        {(action === 'payment' || action === 'refund') && (
          <ChoiceField
            label={t('Phương thức')}
            required
            value={method}
            disabled={busy}
            options={(sourcePaymentId
              ? (['CASH', 'BANK_TRANSFER'] as const)
              : action === 'refund'
                ? ([...moneyMethods, 'OTA_COLLECT', 'DIRECT_BILL'] as const)
                : paymentMethods
            ).map((value) => ({ value, label: t(paymentMethodLabels[value] ?? value) }))}
            onValueChange={(value) => change(() => setMethod(value))}
          />
        )}
        {action === 'receivable' && (
          <ReceivablePartyField
            dependencies={dependencies}
            party={party}
            disabled={busy}
            onChange={(next) => change(() => setParty(next))}
          />
        )}
        <FormField
          appearance="comfortable"
          label={t(adjusting ? 'Nội dung' : action === 'refund' ? 'Lý do' : 'Ghi chú')}
          name="reason"
          required={action === 'refund' || adjusting}
          multiline
          disabled={busy}
          onChange={(value) => change(() => setReason(value))}
        />
        {mutation.error && !refused && (
          <ToastNotice eventKey={mutation.error}>{message(requestError(mutation.error))}</ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
