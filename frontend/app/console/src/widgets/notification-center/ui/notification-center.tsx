import { useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isSubscriptionLockError } from '@repo/entities/access';
import type { EventStreamClient, HttpClient } from '@repo/shared/api';
import { accessKeys } from '@repo/entities/access';
import {
  notificationArrivalReader,
  OWNER_CONSOLE_EXCLUDED_KINDS,
  createNotificationSubscription,
  notificationFeedQueryOptions,
  parseNotificationTarget,
  unreadNotificationCountQueryOptions,
  type Notification,
} from '@repo/entities/notification';
import {
  markAllNotificationsReadMutationOptions,
  markNotificationReadMutationOptions,
} from '@repo/features/read-notification';
import { requestError } from '@/shared/lib';
import { useConsoleText, type Message } from '@/shared/i18n';
import { useNextInboxPage } from '../model/use-next-inbox-page';
import { useInboxFilter } from '../model/use-inbox-filter';
import { useNotificationArrivals } from '../model/use-notification-arrivals';
import { notificationText } from '../lib/notification-text';
import { NotificationPanel } from './notification-panel';

/**
 * Owner inbox in the Console header: unread badge, latest notifications and a toast for each arrival.
 * A bottleneck notification opens its process, a ticket notice its ticket and a payable reminder its debt; the caller
 * owns the routes.
 */
export function NotificationCenter({
  client,
  streamClient,
  sessionScope,
  accommodationId,
  recipientId,
  onOpenProcess,
  onOpenTicket,
  onOpenDebt,
}: {
  client: HttpClient;
  streamClient: EventStreamClient;
  sessionScope: string;
  accommodationId: string;
  recipientId: string;
  onOpenProcess(processId: string): void;
  onOpenTicket(ticketId: string): void;
  onOpenDebt(debtId: string): void;
}) {
  const { t, message } = useConsoleText();
  const queryClient = useQueryClient();
  const deps = { client, queryClient, sessionScope, accommodationId };
  const [error, setError] = useState<Message | null>(null);
  const unread = useQuery(
    unreadNotificationCountQueryOptions(client, sessionScope, accommodationId, OWNER_CONSOLE_EXCLUDED_KINDS),
  );
  const { open, setOpen, unreadOnly, setUnreadOnly } = useInboxFilter();
  const feed = useInfiniteQuery({
    ...notificationFeedQueryOptions(client, sessionScope, accommodationId, unreadOnly, OWNER_CONSOLE_EXCLUDED_KINDS),
    enabled: open,
  });
  const pagination = useNextInboxPage(unreadOnly, feed.fetchNextPage);
  const read = useMutation(markNotificationReadMutationOptions(deps));
  const readAll = useMutation(markAllNotificationsReadMutationOptions(deps, OWNER_CONSOLE_EXCLUDED_KINDS));
  const source = useMemo(
    () => ({
      list: notificationArrivalReader(client, accommodationId, OWNER_CONSOLE_EXCLUDED_KINDS),
      subscribe: (handlers: { onResync(): void; onError(error: unknown): void }) =>
        createNotificationSubscription({
          client: streamClient,
          queryClient,
          sessionScope,
          accommodationId,
          recipientId,
          ...handlers,
        }),
    }),
    [client, streamClient, queryClient, sessionScope, accommodationId, recipientId],
  );
  const { arrivals, dismiss } = useNotificationArrivals(source, (failure) => {
    // A manager's inbox is refused once the hotel's plan ends; the access read raises the lock dialog instead.
    if (isSubscriptionLockError(failure))
      void queryClient.invalidateQueries({ queryKey: accessKeys.mine(sessionScope, accommodationId) });
    else setError(requestError(failure));
  });

  async function openNotification(item: Notification) {
    setError(null);
    dismiss(item.id);
    const target = parseNotificationTarget({ ...item, notificationId: item.id, accommodationId });
    try {
      if (!item.readAt) await read.mutateAsync(item.id);
      setOpen(false);
      if (target?.kind === 'process') onOpenProcess(target.processId);
      else if (item.ticketId) onOpenTicket(item.ticketId);
      else if (target?.kind === 'debt' && typeof item.params?.debtId === 'string') onOpenDebt(item.params.debtId);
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
      text={(item) => notificationText(item, message)}
      error={error}
      loading={feed.isPending}
      loadError={feed.isError && !feed.isFetchNextPageError ? feed.error : null}
      onRetry={() => void feed.refetch()}
      loaded={feed.isSuccess}
      emptyMessage={t(
        'Chưa có thông báo. Cảnh báo điểm nghẽn quy trình, nhắc gia hạn gói và phản hồi ticket sẽ hiện ở đây.',
      )}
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
