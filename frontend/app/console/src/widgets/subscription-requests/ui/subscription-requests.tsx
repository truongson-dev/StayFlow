import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Button, LoadFailedState, Text, ToastNotice, XStack, YStack } from '@di/ui';
import { SelectField } from '@di/ui/desktop.web';
import { accommodationCollectionQueryOptions } from '@repo/entities/property';
import {
  subscriptionRequestsQueryOptions,
  subscriptionRequestQueryOptions,
  type SubscriptionPlan,
  type SubscriptionRequest,
  type SubscriptionRequestStatus,
} from '@repo/entities/subscription';
import { apiErrorCode, type HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, requestError } from '@/shared/lib';
import { OwnerRequestList } from './owner-request-list';
import { RequestAmount, RequestStatus, RequestSummary } from './request-cells';
import {
  RequestStep,
  requestActionCopy,
  requestStatusCopy,
  requestSteps,
  type RequestActor,
  type RequestStepKind,
} from './request-step';

type Props = {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  plans: SubscriptionPlan[];
  /** Who reads the list decides the step offered; the backend still authorizes every step. */
  actorType: RequestActor;
  requestId?: string;
  onShowAll?: () => void;
};

export function SubscriptionRequests(props: Props) {
  const { t, intl, message } = useConsoleText();
  const [status, setStatus] = useState<SubscriptionRequestStatus | 'all'>('all');
  const requests = useInfiniteQuery({
    ...subscriptionRequestsQueryOptions(props.client, props.sessionScope, status === 'all' ? undefined : status),
    enabled: !props.requestId,
  });
  const selected = useQuery(subscriptionRequestQueryOptions(props.client, props.sessionScope, props.requestId ?? ''));
  const hotels = useQuery(accommodationCollectionQueryOptions(props.client, props.sessionScope));
  const [acting, setActing] = useState<{ request: SubscriptionRequest; kind: RequestStepKind } | null>(null);
  // A later page that fails keeps the rows already read and offers to retry that page.
  const retry = () => void (requests.isFetchNextPageError ? requests.fetchNextPage() : requests.refetch());
  if ((props.requestId ? selected.isPending : requests.isPending) || hotels.isPending)
    return <Text muted>{t('Đang tải…')}</Text>;
  if ((props.requestId ? selected.isError : requests.isError && !requests.data) || hotels.isError)
    return (
      <LoadFailedState
        message={t(
          props.requestId &&
            ['SUBSCRIPTION_NOT_FOUND', 'SUBSCRIPTION_FORBIDDEN'].includes(apiErrorCode(selected.error) ?? '')
            ? 'Yêu cầu không còn khả dụng hoặc bạn không có quyền xem.'
            : 'Chưa tải được yêu cầu gói.',
        )}
        onRetry={() => {
          if (props.requestId) void selected.refetch();
          else void requests.refetch();
          void hotels.refetch();
        }}
      />
    );
  const rows = props.requestId
    ? selected.data
      ? [selected.data]
      : []
    : (requests.data?.pages.flatMap((page) => page.items) ?? []);
  const money = (amount: number) =>
    new Intl.NumberFormat(intl, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(amount);
  const propertyList = (row: SubscriptionRequest) =>
    row.accommodationIds.map(
      (id) => hotels.data.find((hotel) => hotel.id === id)?.name ?? t('Cơ sở không còn khả dụng'),
    );
  const propertyNames = (row: SubscriptionRequest) => propertyList(row).join(' · ');
  return (
    <YStack gap={20} minWidth={0}>
      <XStack gap={16} justifyContent="space-between" alignItems="center" flexWrap="wrap">
        <Text muted flex={1} flexBasis={320}>
          {t(
            props.actorType === 'OWNER'
              ? 'Yêu cầu đã chốt. Agency quản lý cơ sở thu phí rồi chuyển StayFlow kích hoạt.'
              : props.actorType === 'AGENCY'
                ? 'Yêu cầu của chủ cơ sở. Thu phí trước khi chuyển StayFlow kích hoạt.'
                : 'Yêu cầu Agency đã chuyển. Kiểm tra thanh toán rồi kích hoạt với số tiền đã thỏa thuận.',
          )}
        </Text>
        {props.requestId ? (
          <Button intent="outline" onPress={props.onShowAll}>
            {t('Xem tất cả yêu cầu')}
          </Button>
        ) : (
          <YStack width={220}>
            <SelectField
              appearance="popover"
              accessibilityLabel={t('Trạng thái yêu cầu')}
              value={status}
              onValueChange={(value) => setStatus(value as SubscriptionRequestStatus | 'all')}
              options={[
                { value: 'all', label: t('Tất cả trạng thái') },
                ...(Object.keys(requestStatusCopy) as SubscriptionRequestStatus[]).map((value) => ({
                  value,
                  label: t(requestStatusCopy[value][0]),
                })),
              ]}
            />
          </YStack>
        )}
      </XStack>
      {props.actorType === 'OWNER' && rows.length > 0 ? (
        <OwnerRequestList
          rows={rows}
          plans={props.plans}
          propertyNames={propertyList}
          money={money}
          onStep={(request, kind) => setActing({ request, kind })}
        />
      ) : (
        <DataTable
          fit
          appearance="flat"
          label={t('Yêu cầu gói')}
          rows={rows}
          rowKey={(row) => row.id}
          filtered={status !== 'all'}
          emptyMessage={t('Chưa có yêu cầu gói.')}
          columns={[
            {
              key: 'created',
              title: t('Ngày gửi'),
              width: 150,
              minWidth: 120,
              render: (row) => formatDateTime(row.createdAt, intl),
            },
            {
              key: 'properties',
              title: t('Cơ sở'),
              width: 200,
              minWidth: 140,
              render: propertyNames,
            },
            {
              key: 'request',
              title: t('Yêu cầu'),
              width: 220,
              minWidth: 160,
              render: (row) => <RequestSummary request={row} plans={props.plans} />,
            },
            {
              key: 'amount',
              title: t('Báo giá'),
              width: 150,
              minWidth: 110,
              render: (row) => <RequestAmount request={row} money={money} />,
            },
            {
              key: 'status',
              title: t('Trạng thái'),
              width: 220,
              minWidth: 150,
              render: (row) => <RequestStatus request={row} />,
            },
            {
              key: 'action',
              title: '',
              width: 200,
              minWidth: 120,
              render: (row) => (
                <XStack gap={12} flexWrap="wrap">
                  {requestSteps(props.actorType, row.status).map((kind) => (
                    <Button key={kind} intent="link" onPress={() => setActing({ request: row, kind })}>
                      {t(requestActionCopy[kind].label)}
                    </Button>
                  ))}
                </XStack>
              ),
            },
          ]}
        />
      )}
      {!props.requestId && requests.hasNextPage && (
        <Button
          intent="outline"
          alignSelf="center"
          disabled={requests.isFetchingNextPage}
          onPress={() => void requests.fetchNextPage()}
        >
          {t(requests.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm')}
        </Button>
      )}
      {!props.requestId && requests.isError && (
        <ToastNotice tone="error" eventKey={requests.error} action={{ label: t('Thử lại'), onPress: retry }}>
          {message(requestError(requests.error))}
        </ToastNotice>
      )}
      {acting && (
        <RequestStep
          {...props}
          key={acting.request.id + acting.kind}
          request={acting.request}
          kind={acting.kind}
          money={money}
          onClose={() => setActing(null)}
        />
      )}
    </YStack>
  );
}
