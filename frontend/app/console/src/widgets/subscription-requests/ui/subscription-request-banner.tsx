import { useState } from 'react';
import { Button, CircleAlert, Clock, StageSteps, Text, XStack, YStack } from '@di/ui';
import {
  subscriptionPlanLabel,
  subscriptionRequestStep,
  subscriptionRequestStepLabels,
  type OwnerRequestState,
  type SubscriptionPlan,
} from '@repo/entities/subscription';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import { RequestStep, requestSteps } from './request-step';

/**
 * What the Owner's plan screens keep saying about the newest plan request: amber while it waits for a review (with
 * its progress and the way to withdraw it) and red with the reviewer's reason after a rejection.
 */
export function SubscriptionRequestBanner({
  client,
  sessionScope,
  getScope,
  state,
  plans,
  onView,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  state: Exclude<OwnerRequestState, { kind: 'none' }>;
  plans: SubscriptionPlan[];
  onView: () => void;
}) {
  const { t, intl, message } = useConsoleText();
  const [withdrawing, setWithdrawing] = useState(false);
  const { request } = state;
  const plan = message(subscriptionPlanLabel(request.planCode, plans));
  const step = subscriptionRequestStep(request.status);
  const rejected = state.kind === 'rejected';
  const sentAt = formatDateTime(request.createdAt, intl);
  const money = (amount: number) =>
    new Intl.NumberFormat(intl, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(amount);
  return (
    <YStack
      role="status"
      gap={12}
      padding={16}
      borderRadius={10}
      borderWidth={1}
      borderColor={rejected ? '$desktopDangerText' : '$desktopCautionBorder'}
      backgroundColor={rejected ? '$desktopDangerSurface' : '$desktopCautionSurface'}
    >
      <XStack gap={12} alignItems="flex-start" flexWrap="wrap" minWidth={0}>
        <XStack gap={12} flex={1} flexBasis={320} alignItems="flex-start" minWidth={0}>
          {rejected ? (
            <CircleAlert size={22} color="$desktopDangerText" />
          ) : (
            <Clock size={22} color="$desktopCautionText" />
          )}
          <YStack gap={10} flex={1} minWidth={0}>
            <Text fontWeight="700">
              {rejected
                ? t('Yêu cầu gói {0} đã bị từ chối', plan)
                : t(
                    request.status === 'PENDING_AGENCY'
                      ? 'Đang chờ Agency duyệt yêu cầu gói {0}'
                      : 'Đang chờ StayFlow kích hoạt yêu cầu gói {0}',
                    plan,
                  )}
              <Text muted fontWeight="400">
                {' · '}
                {t('gửi lúc {0}', sentAt)}
              </Text>
            </Text>
            {rejected ? (
              <Text>
                {request.rejectReason
                  ? t('Lý do: {0}', request.rejectReason)
                  : t('Bạn có thể chốt lại gói sau khi xem yêu cầu.')}
              </Text>
            ) : (
              step && <StageSteps labels={subscriptionRequestStepLabels.map(message)} current={step} />
            )}
          </YStack>
        </XStack>
        <XStack gap={12} flexWrap="wrap">
          <Button onPress={onView}>{t('Xem yêu cầu')}</Button>
          {!rejected && requestSteps('OWNER', request.status).includes('cancel') && (
            <Button intent="outline" onPress={() => setWithdrawing(true)}>
              {t('Rút yêu cầu')}
            </Button>
          )}
        </XStack>
      </XStack>
      {withdrawing && (
        <RequestStep
          client={client}
          sessionScope={sessionScope}
          getScope={getScope}
          request={request}
          kind="cancel"
          money={money}
          onClose={() => setWithdrawing(false)}
        />
      )}
    </YStack>
  );
}
