import { useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventStreamClient, HttpClient } from '@repo/shared/api';
import {
  adminNotificationFeedQueryOptions,
  adminNotificationArrivalReader,
  createAdminNotificationSubscription,
  unreadAdminNotificationCountQueryOptions,
  type AdminNotification,
} from '@repo/entities/notification';
import {
  markAdminNotificationReadMutationOptions,
  markAllAdminNotificationsReadMutationOptions,
} from '@repo/features/read-notification';
import { requestError } from '@/shared/lib';
import { useConsoleText, type Message } from '@/shared/i18n';
import { useNextInboxPage } from '../model/use-next-inbox-page';
import { useInboxFilter } from '../model/use-inbox-filter';
import { useNotificationArrivals } from '../model/use-notification-arrivals';
import { adminNotificationText } from '../lib/notification-text';
import { NotificationPanel } from './notification-panel';

/** Admin inbox in the Console header; an item opens the ticket it announces, and the caller owns the route. */
export function AdminNotificationCenter({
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
  onOpenItem(item: AdminNotification): void;
}) {
  const { t, message } = useConsoleText();
  const queryClient = useQueryClient();
  const deps = { client, queryClient, sessionScope };
  const [error, setError] = useState<Message | null>(null);
  const unread = useQuery(unreadAdminNotificationCountQueryOptions(client, sessionScope));
  const { open, setOpen, unreadOnly, setUnreadOnly } = useInboxFilter();
  const feed = useInfiniteQuery({
    ...adminNotificationFeedQueryOptions(client, sessionScope, unreadOnly),
    enabled: open,
  });
  const pagination = useNextInboxPage(unreadOnly, feed.fetchNextPage);
  const read = useMutation(markAdminNotificationReadMutationOptions(deps));
  const readAll = useMutation(markAllAdminNotificationsReadMutationOptions(deps));
  const source = useMemo(
    () => ({
      list: adminNotificationArrivalReader(client),
      subscribe: (handlers: { onResync(): void; onError(error: unknown): void }) =>
        createAdminNotificationSubscription({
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

  async function openNotification(item: AdminNotification) {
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
      text={(item) => adminNotificationText(item, message)}
      error={error}
      loading={feed.isPending}
      loadError={feed.isError && !feed.isFetchNextPageError ? feed.error : null}
      onRetry={() => void feed.refetch()}
      loaded={feed.isSuccess}
      emptyMessage={t('Chưa có thông báo. Ticket mới từ đối tác sẽ hiện ở đây.')}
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
