import type { ReactNode } from 'react';
import { Building, Button, StageSteps, Text, XStack, YStack } from '@di/ui';
import {
  subscriptionRequestStep,
  subscriptionRequestStepLabels,
  type SubscriptionPlan,
  type SubscriptionRequest,
} from '@repo/entities/subscription';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import { RequestAmount, RequestStatus, RequestSummary } from './request-cells';
import { requestActionCopy, requestSteps, type RequestStepKind } from './request-step';

/** Column weights shared by the header and every row, so the cells line up while the row can still wrap. */
const columns = {
  created: { flexBasis: 130, flexGrow: 1 },
  request: { flexBasis: 220, flexGrow: 3 },
  properties: { flexBasis: 150, flexGrow: 2 },
  amount: { flexBasis: 130, flexGrow: 1.4 },
  status: { flexBasis: 200, flexGrow: 2 },
} as const;
type Column = keyof typeof columns;

/** The Owner's requests as rows (an empty list is the table's own empty state): an open one is tinted and shows where it waits in the review beside its withdrawal. */
export function OwnerRequestList({
  rows,
  plans,
  propertyNames,
  money,
  onStep,
}: {
  rows: readonly SubscriptionRequest[];
  plans: SubscriptionPlan[];
  /** Hotel names of one request, already resolved against the Owner's hotels. */
  propertyNames: (request: SubscriptionRequest) => string[];
  money: (amount: number) => string;
  onStep: (request: SubscriptionRequest, kind: RequestStepKind) => void;
}) {
  const { t, intl, message } = useConsoleText();
  const titles: Record<Column, string> = {
    created: t('Ngày gửi'),
    request: t('Yêu cầu'),
    properties: t('Cơ sở'),
    amount: t('Báo giá'),
    status: t('Trạng thái'),
  };
  const labels = subscriptionRequestStepLabels.map(message);
  const cell = (column: Column, content: ReactNode) => (
    <YStack key={column} {...columns[column]} minWidth={120} gap={4}>
      <Text muted fontSize={12} display="none" $compact={{ display: 'flex' }}>
        {titles[column]}
      </Text>
      {content}
    </YStack>
  );
  return (
    <YStack
      role="list"
      aria-label={t('Yêu cầu gói')}
      minWidth={0}
      overflow="hidden"
      borderWidth={1}
      borderColor="$borderColor"
      borderRadius={12}
      backgroundColor="$background"
    >
      <XStack
        gap={16}
        paddingHorizontal={16}
        paddingVertical={10}
        borderBottomWidth={1}
        borderColor="$borderColor"
        $compact={{ display: 'none' }}
        aria-hidden
      >
        {(Object.keys(columns) as Column[]).map((column) => (
          <Text
            key={column}
            {...columns[column]}
            minWidth={120}
            muted
            fontSize={12}
            fontWeight="600"
            textAlign={column === 'amount' ? 'right' : 'left'}
          >
            {titles[column]}
          </Text>
        ))}
      </XStack>
      {rows.map((row, index) => {
        const step = subscriptionRequestStep(row.status);
        const actions = requestSteps('OWNER', row.status);
        return (
          <YStack
            key={row.id}
            role="listitem"
            gap={12}
            padding={16}
            borderBottomWidth={index < rows.length - 1 ? 1 : 0}
            borderColor="$borderColor"
            backgroundColor={step ? '$pale' : undefined}
          >
            <XStack gap={16} flexWrap="wrap" alignItems="flex-start" minWidth={0}>
              {cell('created', <Text>{formatDateTime(row.createdAt, intl)}</Text>)}
              {cell('request', <RequestSummary request={row} plans={plans} />)}
              {cell(
                'properties',
                <YStack gap={8}>
                  {propertyNames(row).map((name, position) => (
                    <XStack key={`${name}-${position}`} gap={8} alignItems="center" minWidth={0}>
                      <YStack
                        width={26}
                        height={26}
                        borderRadius={6}
                        alignItems="center"
                        justifyContent="center"
                        backgroundColor="$pale"
                        flexShrink={0}
                      >
                        <Building size={14} color="$primary" />
                      </YStack>
                      <Text flexShrink={1}>{name}</Text>
                    </XStack>
                  ))}
                </YStack>,
              )}
              {cell('amount', <RequestAmount request={row} money={money} alignEnd />)}
              {cell(
                'status',
                <>
                  <RequestStatus request={row} />
                  {actions.map((kind) => (
                    <Button key={kind} intent="link" alignSelf="flex-start" onPress={() => onStep(row, kind)}>
                      {t(requestActionCopy[kind].label)}
                    </Button>
                  ))}
                </>,
              )}
            </XStack>
            {step && <StageSteps labels={labels} current={step} />}
          </YStack>
        );
      })}
    </YStack>
  );
}
