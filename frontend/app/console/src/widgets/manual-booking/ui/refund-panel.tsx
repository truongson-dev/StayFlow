import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button, Field, Form, Input, Text, ToastNotice, YStack, useForm } from '@di/ui';
import { ChoiceField } from '@di/ui/desktop.web';
import {
  paymentMethodSchema,
  refundableAmount,
  settledReceivableRefundMaximum,
  settledReceivableRefundOptions,
  creditableAmount,
  isOnAccount,
  type PaymentMethod,
} from '@repo/entities/folio';
import {
  refundFieldErrors,
  refundFieldOrder,
  refundPaymentMutationOptions,
  type RefundPaymentDependencies,
} from '@repo/features/refund-payment';
import { apiErrorCode } from '@repo/shared/api';
import { formatMoney, parseMoney, translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, newIdempotencyKey, paymentMethodLabels, requestError } from '@/shared/lib';
import { useBookingAccount } from '../lib/use-booking-account';

export function RefundPanel({
  dependencies,
  bookingId,
  timeZone,
  onPending,
}: {
  dependencies: RefundPaymentDependencies;
  bookingId: string;
  timeZone: string;
  onPending: (pending: boolean) => void;
}) {
  const { t, message, intl } = useConsoleText();
  const refund = useMutation(refundPaymentMutationOptions(dependencies));
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [source, setSource] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const intent = useRef<{ fingerprint: string; key: string } | null>(null);
  const money = parseMoney(amount);
  const methodLabel = (value: PaymentMethod) => t(paymentMethodLabels[value] ?? value);
  const { query, folio, setChosen, options } = useBookingAccount(dependencies, bookingId, (balance) => balance < 0);
  const maximum = folio
    ? source && source !== 'ordinary'
      ? settledReceivableRefundMaximum(folio, source)
      : isOnAccount(method)
        ? creditableAmount(folio, method)
        : refundableAmount(folio)
    : 0;
  const form = useForm({
    errors: translateFieldErrors(refundFieldErrors({ source, amount: money, maximum, reason }), message),
    order: refundFieldOrder,
    busy: refund.isPending,
  });
  const record = () => {
    if (!money || !folio) return;
    const fingerprint = JSON.stringify([folio.id, money, method, source, reason.trim()]);
    if (intent.current?.fingerprint !== fingerprint) intent.current = { fingerprint, key: newIdempotencyKey() };
    refund.mutate(
      {
        folioId: folio.id,
        amount: money,
        method,
        reason: reason.trim(),
        ...(source !== 'ordinary' ? { sourcePaymentId: source } : {}),
        idempotencyKey: intent.current.key,
      },
      {
        onError: (error) => {
          if (
            ['BILLING_REFUND_SOURCE_UNAVAILABLE', 'BILLING_REFUND_EXCEEDS_OVERPAYMENT'].includes(
              apiErrorCode(error) ?? '',
            )
          )
            void query.refetch();
        },
        onSuccess: () => {
          setSource('');
          setAmount('');
          setReason('');
          intent.current = null;
          form.reset();
        },
      },
    );
  };
  useEffect(() => {
    onPending(refund.isPending);
    return () => onPending(false);
  }, [refund.isPending, onPending]);
  return (
    <Form form={form} onSubmit={record}>
      <YStack gap={16}>
        {options.length > 1 && folio && (
          <ChoiceField
            label={t('Chi phí')}
            value={folio.id}
            options={options}
            disabled={refund.isPending}
            onValueChange={(value) => {
              setChosen(value);
              setSource('');
              setAmount('');
              refund.reset();
            }}
          />
        )}
        <ChoiceField
          label={t('Nguồn hoàn tiền')}
          name="source"
          required
          value={source}
          disabled={refund.isPending}
          options={[
            { value: '', label: t('Chọn nguồn hoàn tiền') },
            { value: 'ordinary', label: t('Tiền đã thu / giảm công nợ chưa thu') },
            ...(folio ? settledReceivableRefundOptions(folio) : []).map((entry) => ({
              value: entry.sourcePaymentId,
              label: t('Công nợ đã thu: {0} · {1}', entry.partyName, methodLabel(entry.method)),
              description: t(
                'Khoản gốc: {0} · {1}',
                formatMoney(entry.originalAmount, intl),
                formatDateTime(entry.paidAt, intl, timeZone),
              ),
            })),
          ]}
          onValueChange={(value) => {
            setSource(value);
            setMethod('CASH');
            setAmount('');
            refund.reset();
          }}
        />
        <Text muted>
          {t(
            source && source !== 'ordinary'
              ? 'Chỉ ghi nhận sau khi đã hoàn tiền cho bên được chọn.'
              : isOnAccount(method)
                ? 'Khoản này được ghi giảm công nợ, không hoàn tiền mặt.'
                : 'Chỉ ghi nhận sau khi bạn đã hoàn tiền cho khách.',
          )}
        </Text>
        {source && <Text>{t('Tối đa: {0}', formatMoney(maximum, intl))}</Text>}
        <Field label={t('Số tiền hoàn')} name="amount" required hint={money ? formatMoney(money, intl) : undefined}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              inputMode="numeric"
              value={amount}
              onChangeText={setAmount}
              disabled={refund.isPending}
            />
          )}
        </Field>
        <ChoiceField
          label={t('Phương thức thanh toán')}
          value={method}
          disabled={refund.isPending}
          options={(source && source !== 'ordinary'
            ? (['CASH', 'BANK_TRANSFER'] as const)
            : paymentMethodSchema.options
          ).map((value) => ({ value, label: t(paymentMethodLabels[value] ?? value) }))}
          onValueChange={(value) => setMethod(value as PaymentMethod)}
        />
        <Field label={t('Lý do hoàn tiền')} name="reason" required>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={reason}
              maxLength={500}
              onChangeText={setReason}
              disabled={refund.isPending}
            />
          )}
        </Field>
        {refund.isError && <ToastNotice eventKey={refund.error}>{message(requestError(refund.error))}</ToastNotice>}
        {refund.isSuccess && <ToastNotice tone="success">{t('Đã ghi nhận hoàn tiền')}</ToastNotice>}
        <Form.Submit component={Button}>{t('Ghi nhận hoàn tiền')}</Form.Submit>
        {folio?.payments
          .filter((payment) => payment.kind === 'REFUND' && payment.sourcePaymentId)
          .map((payment) => (
            <YStack key={payment.id} gap={4}>
              <Text>
                {t(
                  'Hoàn từ công nợ đã thu: {0}',
                  folio.settledReceivableRefundSources?.find(
                    (entry) => entry.sourcePaymentId === payment.sourcePaymentId,
                  )?.partyName ??
                    methodLabel(
                      folio.payments.find((entry) => entry.id === payment.sourcePaymentId)?.method ?? 'DIRECT_BILL',
                    ),
                )}
              </Text>
              <Text muted>
                {formatMoney(payment.amount, intl)} · {methodLabel(payment.method)} · {payment.note}
              </Text>
            </YStack>
          ))}
      </YStack>
    </Form>
  );
}
