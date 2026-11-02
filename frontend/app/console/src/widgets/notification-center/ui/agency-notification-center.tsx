import { useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventStreamClient, HttpClient } from '@repo/shared/api';
import {
  agencyNotificationFeedQueryOptions,
  agencyNotificationArrivalReader,
  createAgencyNotificationSubscription,
  unreadAgencyNotificationCountQueryOptions,
  type AgencyNotification,
} from '@repo/entities/notification';
import {
  markAgencyNotificationReadMutationOptions,
  markAllAgencyNotificationsReadMutationOptions,
} from '@repo/features/read-notification';
import { requestError } from '@/shared/lib';
import { useConsoleText, type Message } from '@/shared/i18n';
import { useNextInboxPage } from '../model/use-next-inbox-page';
import { useInboxFilter } from '../model/use-inbox-filter';
import { useNotificationArrivals } from '../model/use-notification-arrivals';
import { agencyNotificationText } from '../lib/notification-text';
import { NotificationPanel } from './notification-panel';

/** Agency inbox in the Console header; an item opens what it announces, and the caller owns the routes. */
export function AgencyNotificationCenter({
  client,
  streamClient,
  sessionScope,
  recipientId,
  onOpenItem,
}: {
  client: HttpClient;
  streamClient: EventStreamClient;
  sessionScope: string;
  recipientId: string;
  onOpenItem(item: AgencyNotification): void;
}) {
  const { t, message } = useConsoleText();
  const queryClient = useQueryClient();
  const deps = { client, queryClient, sessionScope };
  const [error, setError] = useState<Message | null>(null);
  const unread = useQuery(unreadAgencyNotificationCountQueryOptions(client, sessionScope));
  const { open, setOpen, unreadOnly, setUnreadOnly } = useInboxFilter();
  const feed = useInfiniteQuery({
    ...agencyNotificationFeedQueryOptions(client, sessionScope, unreadOnly),
    enabled: open,
  });
  const pagination = useNextInboxPage(unreadOnly, feed.fetchNextPage);
  const read = useMutation(markAgencyNotificationReadMutationOptions(deps));
  const readAll = useMutation(markAllAgencyNotificationsReadMutationOptions(deps));
  const source = useMemo(
    () => ({
      list: agencyNotificationArrivalReader(client),
      subscribe: (handlers: { onResync(): void; onError(error: unknown): void }) =>
        createAgencyNotificationSubscription({
          client: streamClient,
          queryClient,
          sessionScope,
          recipientId,
          ...handlers,
        }),
    }),
    [client, streamClient, queryClient, sessionScope, recipientId],
  );
  const { arrivals, dismiss } = useNotificationArrivals(source, (failure) => setError(requestError(failure)));

  async function openNotification(item: AgencyNotification) {
    setError(null);
    dismiss(item.id);
    try {
      if (!item.readAt) await read.mutateAsync(item.id);
      setOpen(false);
      onOpenItem(item);
    } catch (failure) {
      setError(requestError(failure));
    }
  }
  return (
    <NotificationPanel
      open={open}
      onOpenChange={setOpen}
      count={unread.data?.count ?? 0}
      unreadOnly={unreadOnly}
      onUnreadOnlyChange={setUnreadOnly}
      items={feed.data?.pages.flatMap((page) => page.items) ?? []}
      arrivals={arrivals}
      text={(item) => agencyNotificationText(item, message)}
      error={error}
      loading={feed.isPending}
      loadError={feed.isError && !feed.isFetchNextPageError ? feed.error : null}
      onRetry={() => void feed.refetch()}
      loaded={feed.isSuccess}
      emptyMessage={t('Chưa có thông báo. Yêu cầu gói, ticket, yêu cầu dùng thử và khách sạn mới sẽ hiện ở đây.')}
      hasMore={feed.hasNextPage}
      loadingMore={feed.isFetchingNextPage}
      onLoadMore={pagination.loadNextPage}
      nextPageFailed={pagination.nextPageFailed}
      onRetryNextPage={pagination.retryNextPage}
      reading={read.isPending}
      readingAll={readAll.isPending}
      onOpenItem={(item) => void openNotification(item)}
      onReadAll={() => readAll.mutate(undefined, { onError: (failure) => setError(requestError(failure)) })}
      onDismiss={dismiss}
    />
  );
}
