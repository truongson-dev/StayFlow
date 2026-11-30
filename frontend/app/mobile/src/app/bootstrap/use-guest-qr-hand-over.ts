import { useEffect, useState } from 'react';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import {
  notificationFeedQueryOptions,
  pendingGuestQrHandOvers,
  type GuestQrHandOver,
  type Notification,
} from '@repo/entities/notification';
import {
  markNotificationReadMutationOptions,
  type NotificationMutationDependencies,
} from '@repo/features/read-notification';

/** Hand-overs still to show: answered ones wait for the inbox to catch up, closed ones for the next foreground. */
export function guestQrQueue(
  items: readonly Notification[],
  now: number,
  answered: ReadonlySet<string>,
  dismissed: ReadonlySet<string>,
): GuestQrHandOver[] {
  return pendingGuestQrHandOvers(items, now).filter(
    (item) => !answered.has(item.notificationId) && !dismissed.has(item.notificationId),
  );
}

/**
 * Guest QR hand-over state for the staff member who checked a stay in at the desk. The unread `GUEST_QR_READY` items
 * open the dialog by themselves: a foreground push refreshes the inbox, a tapped push or a later open finds them
 * unread. [Tiếp]/[Xong] marks the shown one read; closing the dialog hides the remaining ones until the next
 * foreground or a tapped push.
 */
export function useGuestQrHandOver({
  dependencies,
  enabled,
  foreground,
}: {
  dependencies: NotificationMutationDependencies;
  /** A staff session that may issue guest QRs; the backend raises the hand-over only for such an actor. */
  enabled: boolean;
  foreground: boolean;
}) {
  const { client, sessionScope, accommodationId } = dependencies;
  const feed = useInfiniteQuery({
    ...notificationFeedQueryOptions(client, sessionScope, accommodationId, true),
    enabled: enabled && foreground && Boolean(accommodationId),
  });
  const [answered, setAnswered] = useState<ReadonlySet<string>>(() => new Set());
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    if (foreground) setDismissed(new Set());
  }, [foreground]);
  const markRead = useMutation(markNotificationReadMutationOptions(dependencies));
  const items = enabled ? (feed.data?.pages.flatMap((page) => page.items) ?? []) : [];
  const queue = guestQrQueue(items, Date.now(), answered, dismissed);
  const current = queue[0] ?? null;
  return {
    current,
    last: queue.length <= 1,
    pending: markRead.isPending,
    error: markRead.error,
    done: () => {
      if (!current || markRead.isPending) return;
      const { notificationId } = current;
      markRead.mutate(notificationId, {
        onSuccess: () => setAnswered((previous) => new Set(previous).add(notificationId)),
      });
    },
    dismiss: () => {
      markRead.reset();
      setDismissed((previous) => new Set([...previous, ...queue.map((item) => item.notificationId)]));
    },
    /** A tapped hand-over push shows the dialog again even after it was closed. */
    reopen: () => {
      setDismissed(new Set());
      void feed.refetch();
    },
  };
}
