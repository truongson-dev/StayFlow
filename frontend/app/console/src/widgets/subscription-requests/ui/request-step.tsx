import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Field, Form, Input, MoneyInput, Text, ToastNotice, YStack, useForm } from '@di/ui';
import { DesktopOverlay, DesktopOverlayClose } from '@di/ui/desktop.web';
import type { SubscriptionRequest, SubscriptionRequestStatus } from '@repo/entities/subscription';
import {
  subscriptionRequestActionMutationOptions,
  subscriptionRequestFieldErrors,
  subscriptionRequestFieldOrder,
  type SubscriptionRequestAction,
} from '@repo/features/manage-subscription';
import type { HttpClient } from '@repo/shared/api';
import { parseMoney, translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';

export type RequestActor = 'OWNER' | 'AGENCY' | 'ADMIN';
export type RequestStepKind = SubscriptionRequestAction['kind'];
type Kind = RequestStepKind;

export const requestStatusCopy: Record<
  SubscriptionRequestStatus,
  [string, 'warning' | 'info' | 'success' | 'danger' | 'neutral']
> = {
  PENDING_AGENCY: ['Chờ Agency duyệt', 'warning'],
  FORWARDED_TO_ADMIN: ['Chờ StayFlow kích hoạt', 'info'],
  ACTIVATED: ['Đã kích hoạt', 'success'],
  REJECTED: ['Đã từ chối', 'danger'],
  CANCELLED: ['Đã rút', 'neutral'],
};
export const requestActionCopy: Record<Kind, { label: string; title: string; confirm: string; busy: string }> = {
  cancel: { label: 'Rút yêu cầu', title: 'Rút yêu cầu gói', confirm: 'Rút yêu cầu', busy: 'Đang rút…' },
  forward: {
    label: 'Chuyển StayFlow',
    title: 'Chuyển yêu cầu cho StayFlow',
    confirm: 'Chuyển StayFlow',
    busy: 'Đang chuyển…',
  },
  reject: { label: 'Từ chối', title: 'Từ chối yêu cầu gói', confirm: 'Từ chối', busy: 'Đang từ chối…' },
  activate: { label: 'Kích hoạt', title: 'Kích hoạt gói', confirm: 'Kích hoạt', busy: 'Đang kích hoạt…' },
};

/** The step each party takes on a request: Owner withdraws, Agency forwards or rejects, Admin activates or rejects. */
export function requestSteps(actor: RequestActor, status: SubscriptionRequestStatus): Kind[] {
  if (actor === 'OWNER' && status === 'PENDING_AGENCY') return ['cancel'];
  if (actor === 'AGENCY' && status === 'PENDING_AGENCY') return ['forward', 'reject'];
  if (actor === 'ADMIN' && status === 'FORWARDED_TO_ADMIN') return ['activate', 'reject'];
  return [];
}

export function RequestStep(props: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  request: SubscriptionRequest;
  kind: Kind;
  money: (amount: number) => string;
  onClose: () => void;
}) {
  const { t, intl, message } = useConsoleText();
  const { request, kind } = props;
  const [text, setText] = useState('');
  const [amount, setAmount] = useState(() => new Intl.NumberFormat(intl).format(request.quotedAmount));
  const queryClient = useQueryClient();
  const action = useMutation(subscriptionRequestActionMutationOptions({ ...props, queryClient }));
  const copy = requestActionCopy[kind];
  const base = { requestId: request.id, expectedRevision: request.revision };
  const input: SubscriptionRequestAction =
    kind === 'activate'
      ? { kind, ...base, agreedAmount: parseMoney(amount) ?? Number.NaN }
      : kind === 'forward'
        ? { kind, ...base, note: text }
        : kind === 'reject'
          ? { kind, ...base, reason: text }
          : { kind, ...base };
  const form = useForm({
    errors: translateFieldErrors(subscriptionRequestFieldErrors(input), message),
    order: subscriptionRequestFieldOrder,
    busy: action.isPending,
  });
  return (
    <Form form={form} onSubmit={() => action.mutate(input, { onSuccess: props.onClose })}>
      <DesktopOverlay
        mode="dialog"
        title={t(copy.title)}
        showClose
        closeDisabled={action.isPending}
        isDirty={!!text.trim()}
        onClose={props.onClose}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={action.isPending} onPress={props.onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit
              component={Button}
              intent={kind === 'reject' || kind === 'cancel' ? 'danger' : undefined}
              busyLabel={t(copy.busy)}
            >
              {t(copy.confirm)}
            </Form.Submit>
          </>
        }
      >
        <YStack gap={16}>
          <Text muted>
            {request.operation === 'RENEW'
              ? t('Gia hạn {0} tháng · báo giá {1}', request.months, props.money(request.quotedAmount))
              : t('Thay gói hiện tại · {0} tháng · báo giá {1}', request.months, props.money(request.quotedAmount))}
          </Text>
          {kind === 'cancel' && <Text>{t('Agency sẽ không nhận được yêu cầu này nữa.')}</Text>}
          {kind === 'forward' && (
            <Text>{t('Chỉ chuyển khi đã thu phí. Sau khi chuyển, chủ cơ sở không thể rút yêu cầu.')}</Text>
          )}
          {(kind === 'forward' || kind === 'reject') && (
            <Field
              label={t(kind === 'reject' ? 'Lý do từ chối' : 'Ghi chú cho StayFlow')}
              name={kind === 'reject' ? 'reason' : 'note'}
              required={kind === 'reject'}
            >
              {(control) => (
                <Input
                  id={control.id}
                  aria-invalid={control.invalid}
                  aria-describedby={control.describedBy}
                  value={text}
                  onChangeText={setText}
                  maxLength={500}
                  multiline
                  disabled={action.isPending}
                />
              )}
            </Field>
          )}
          {kind === 'activate' && (
            <>
              <Field
                label={t('Số tiền đã thỏa thuận (VND)')}
                name="agreedAmount"
                required
                hint={t('Số tiền đã thỏa thuận với khách hàng; không tính bù trừ theo ngày.')}
              >
                {(control) => (
                  <MoneyInput
                    id={control.id}
                    aria-invalid={control.invalid}
                    aria-describedby={control.describedBy}
                    appearance="desktop"
                    locale={intl}
                    value={amount}
                    onChangeText={setAmount}
                    disabled={action.isPending}
                  />
                )}
              </Field>
              {!!request.forwardNote && <Text muted>{t('Ghi chú Agency: {0}', request.forwardNote)}</Text>}
            </>
          )}
          {action.isError && (
            <ToastNotice tone="error" eventKey={action.error}>
              {message(requestError(action.error))}
            </ToastNotice>
          )}
        </YStack>
      </DesktopOverlay>
    </Form>
  );
}
