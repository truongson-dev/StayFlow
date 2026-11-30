import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Button,
  Field,
  Form,
  FormGrid,
  Input,
  Text,
  LoadFailedState,
  ToastNotice,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import { ChoiceField } from '@di/ui/desktop.web';
import { paymentMethods, type PaymentMethod } from '@repo/entities/folio';
import {
  paymentFieldErrors,
  paymentFieldOrder,
  recordPaymentMutationOptions,
  type RecordPaymentDependencies,
} from '@repo/features/record-payment';
import { formatMoney, parseMoney, translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { newIdempotencyKey, paymentMethodLabels, requestError } from '@/shared/lib';
import { useBookingAccount } from '../lib/use-booking-account';

export function PaymentPanel({
  dependencies: d,
  bookingId,
  canPay,
  onPending,
}: {
  dependencies: RecordPaymentDependencies;
  bookingId: string;
  canPay: boolean;
  onPending: (value: boolean) => void;
}) {
  const { t, message, intl } = useConsoleText();
  const { query, folio, setChosen, options } = useBookingAccount(d, bookingId, (balance) => balance > 0);
  const pay = useMutation(recordPaymentMutationOptions(d));
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [reference, setReference] = useState('');
  const intent = useRef<{ fingerprint: string; key: string } | null>(null);
  const money = parseMoney(amount);
  const form = useForm({
    errors: translateFieldErrors(paymentFieldErrors({ amount: money }), message),
    order: paymentFieldOrder,
    busy: pay.isPending,
  });
  const record = () => {
    if (!money || !folio) return;
    const fingerprint = JSON.stringify([folio.id, money, method, reference.trim()]);
    if (intent.current?.fingerprint !== fingerprint) intent.current = { fingerprint, key: newIdempotencyKey() };
    pay.mutate(
      {
        folioId: folio.id,
        amount: money,
        method,
        idempotencyKey: intent.current.key,
        ...(reference.trim() ? { reference: reference.trim() } : {}),
      },
      {
        onSuccess: () => {
          setAmount('');
          setReference('');
          intent.current = null;
          form.reset();
        },
      },
    );
  };
  useEffect(() => {
    onPending(pay.isPending);
    return () => onPending(false);
  }, [pay.isPending, onPending]);
  return (
    <YStack gap={16}>
      {options.length > 1 && folio && (
        <ChoiceField
          label={t('Chi phí')}
          value={folio.id}
          options={options}
          disabled={pay.isPending}
          onValueChange={setChosen}
        />
      )}
      {folio && <Text fontWeight="600">{t('Còn lại: {0}', formatMoney(folio.balance, intl))}</Text>}
      {query.isError && (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: () => void query.refetch() }} eventKey={query.error}>
            {message(requestError(query.error))}
          </ToastNotice>
          {!query.data && (
            <LoadFailedState message={t('Chưa tải được chi phí.')} onRetry={() => void query.refetch()} />
          )}
        </>
      )}
      {canPay && folio?.status === 'OPEN' && (
        <Form form={form} onSubmit={record}>
          <FormGrid columns={2} gap={16}>
            <Field label={t('Số tiền thu')} name="amount" required hint={money ? formatMoney(money, intl) : undefined}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  value={amount}
                  onChangeText={setAmount}
                  inputMode="numeric"
                  disabled={pay.isPending}
                />
              )}
            </Field>
            <ChoiceField
              label={t('Phương thức thanh toán')}
              required
              value={method}
              options={paymentMethods.map((value) => ({ value, label: t(paymentMethodLabels[value] ?? value) }))}
              disabled={pay.isPending}
              onValueChange={(value) => setMethod(value as PaymentMethod)}
            />
          </FormGrid>
          <Field label={t('Mã tham chiếu')}>
            {({ id }) => (
              <Input id={id} value={reference} onChangeText={setReference} disabled={pay.isPending} maxLength={120} />
            )}
          </Field>
          {pay.isError && <ToastNotice eventKey={pay.error}>{message(requestError(pay.error))}</ToastNotice>}
          {pay.isSuccess && <ToastNotice tone="success">{t('Đã ghi nhận thanh toán')}</ToastNotice>}
          <XStack>
            <Form.Submit component={Button} intent="outline">
              {t('Ghi thanh toán')}
            </Form.Submit>
          </XStack>
        </Form>
      )}
    </YStack>
  );
}
