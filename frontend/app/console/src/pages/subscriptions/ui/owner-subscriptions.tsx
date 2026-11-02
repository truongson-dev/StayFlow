import { useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { LoadFailedState, OnboardingAnchor, Tabs, Text, YStack } from '@di/ui';
import {
  ownerRequestState,
  subscriptionCatalogQueryOptions,
  subscriptionRequestsQueryOptions,
} from '@repo/entities/subscription';
import type { HttpClient } from '@repo/shared/api';
import { OwnerSubscription } from '@/widgets/owner-subscription';
import { SubscriptionConfigurator } from '@/widgets/subscription-configurator';
import { SubscriptionRequestBanner, SubscriptionRequests } from '@/widgets/subscription-requests';
import { useConsoleText } from '@/shared/i18n';

type Props = {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  /** Tour navigation only needs the tabs, so it never opens the live purchase workflow. */
  guideMode?: boolean;
  accommodationId?: string;
};
type Tab = 'select' | 'plan' | 'requests';

/** The Owner's plan page: choose a plan, see the plan in use, follow the requests sent to the Agency. */
export function OwnerSubscriptions(props: Props) {
  const { t } = useConsoleText();
  const catalog = useQuery(subscriptionCatalogQueryOptions(props.client, props.sessionScope));
  const requests = useInfiniteQuery(subscriptionRequestsQueryOptions(props.client, props.sessionScope));
  const [tab, setTab] = useState<Tab>('select');
  const activeTab = props.guideMode ? 'plan' : tab;
  if (catalog.isPending) return <Text muted>{t('Đang tải…')}</Text>;
  if (catalog.isError)
    return <LoadFailedState message={t('Chưa tải được danh mục gói.')} onRetry={() => void catalog.refetch()} />;
  // The requests list is newest first, so its first page holds the one request these screens keep talking about.
  const request = ownerRequestState(requests.data?.pages.flatMap((page) => page.items) ?? []);
  const viewRequests = () => setTab('requests');
  return (
    <YStack gap={20} minWidth={0}>
      {/* The requests tab explains itself above its own list, so a second sentence here would repeat it. */}
      {activeTab !== 'requests' && (
        <Text muted fontSize={14}>
          {t(
            activeTab === 'plan'
              ? 'Gói đang dùng và hạn mức của các cơ sở thuộc gói.'
              : 'So sánh gói và xem phạm vi tính năng được cung cấp.',
          )}
        </Text>
      )}
      <OnboardingAnchor id="console:subscription-tabs">
        <Tabs
          label={t('Gói StayFlow')}
          value={activeTab}
          onChange={(value) => setTab(value as Tab)}
          items={[
            { value: 'select', label: t('Chọn gói sử dụng') },
            { value: 'plan', label: t('Gói thuê bao của tôi') },
            { value: 'requests', label: t('Yêu cầu gói') },
          ]}
        />
      </OnboardingAnchor>
      {request.kind !== 'none' && activeTab !== 'requests' && (
        <SubscriptionRequestBanner
          client={props.client}
          sessionScope={props.sessionScope}
          getScope={props.getScope}
          state={request}
          plans={catalog.data}
          onView={viewRequests}
        />
      )}
      {activeTab === 'select' && (
        <SubscriptionConfigurator
          client={props.client}
          sessionScope={props.sessionScope}
          getScope={props.getScope}
          accommodationId={props.accommodationId}
          catalog={catalog.data}
          action="request"
          requestOpen={request.kind === 'open'}
          onViewRequests={viewRequests}
        />
      )}
      {activeTab === 'plan' && (
        <OwnerSubscription
          client={props.client}
          sessionScope={props.sessionScope}
          plans={catalog.data}
          onChangePlan={() => setTab('select')}
        />
      )}
      {activeTab === 'requests' && (
        <SubscriptionRequests
          client={props.client}
          sessionScope={props.sessionScope}
          getScope={props.getScope}
          plans={catalog.data}
          actorType="OWNER"
        />
      )}
    </YStack>
  );
}
