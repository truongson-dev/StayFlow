import { StatusPill, Text, YStack } from '@di/ui';
import {
  subscriptionLineMessage,
  subscriptionOptionLines,
  subscriptionPlanLabel,
  type SubscriptionPlan,
  type SubscriptionRequest,
} from '@repo/entities/subscription';
import { useConsoleText } from '@/shared/i18n';
import { requestStatusCopy } from './request-step';

/** What was asked for: the operation, then the plan and the clusters or capacity blocks bought with it. */
export function RequestSummary({ request, plans }: { request: SubscriptionRequest; plans: SubscriptionPlan[] }) {
  const { t, message } = useConsoleText();
  return (
    <YStack gap={4} minWidth={0}>
      <Text fontWeight="600">
        {request.operation === 'RENEW'
          ? t('Gia hạn {0} tháng', request.months)
          : t('Thay gói hiện tại · {0} tháng', request.months)}
      </Text>
      <Text muted fontSize={13}>
        {[
          message(subscriptionPlanLabel(request.planCode, plans)),
          ...subscriptionOptionLines(request, plans).map((line) => message(subscriptionLineMessage(line))),
        ].join(' + ')}
      </Text>
    </YStack>
  );
}

export function RequestAmount({
  request,
  money,
  alignEnd = false,
}: {
  request: SubscriptionRequest;
  money: (amount: number) => string;
  /** Right-aligns the figures so amounts line up by their last digit. */
  alignEnd?: boolean;
}) {
  const { t } = useConsoleText();
  const align = alignEnd ? 'right' : 'left';
  return (
    <YStack gap={4} alignItems={alignEnd ? 'flex-end' : 'flex-start'} $compact={{ alignItems: 'flex-start' }}>
      <Text textAlign={align} $compact={{ textAlign: 'left' }}>
        {money(request.quotedAmount)}
      </Text>
      {request.agreedAmount !== null && (
        <Text muted fontSize={13} textAlign={align} $compact={{ textAlign: 'left' }}>
          {t('Thỏa thuận: {0}', money(request.agreedAmount))}
        </Text>
      )}
    </YStack>
  );
}

/** The status pill with what the reviewers wrote beside it. */
export function RequestStatus({ request }: { request: SubscriptionRequest }) {
  const { t } = useConsoleText();
  return (
    <YStack gap={4} minWidth={0}>
      <StatusPill compact tone={requestStatusCopy[request.status][1]}>
        {t(requestStatusCopy[request.status][0])}
      </StatusPill>
      {!!request.forwardNote && (
        <Text muted fontSize={13}>
          {t('Ghi chú Agency: {0}', request.forwardNote)}
        </Text>
      )}
      {!!request.rejectReason && (
        <Text muted fontSize={13}>
          {t('Lý do: {0}', request.rejectReason)}
        </Text>
      )}
    </YStack>
  );
}
