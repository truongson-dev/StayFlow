import { queryOptions } from '@tanstack/react-query';
import { createConversationApi, conversationKeys, type Channel, type Message } from '@repo/entities/conversation';
import type { HttpClient } from '@repo/shared/api';

export interface GuestMessageNotice {
  channelId: string;
  taskId: string | null;
  checkoutReservationId?: string | null;
  messageId: string;
  count: number;
}

/** Session-local identifiers only. Never stores message bodies or marks server messages read. */
export function createGuestMessageTracker() {
  const cursors = new Map<string, string | undefined>();
  const unread = new Map<string, GuestMessageNotice>();
  const seen = new Set<string>();
  let initialized = false;
  let revision = 0;
  return {
    initialized: () => initialized,
    cursor: (id: string) => cursors.get(id),
    known: (id: string) => cursors.has(id),
    snapshot: () => ({ revision, unread: [...unread.values()] }),
    acknowledge(channelId: string) {
      if (unread.delete(channelId)) revision++;
    },
    reconcile(rows: readonly { channel: Channel; messages: readonly Message[] }[]) {
      const present = new Set(rows.map(({ channel }) => channel.id));
      for (const id of unread.keys())
        if (!present.has(id)) {
          unread.delete(id);
          revision++;
        }
      for (const { channel, messages } of rows) {
        for (const message of messages) {
          if (seen.has(message.id)) continue;
          seen.add(message.id);
          if (!initialized) continue;
          // Every message has exactly one sender; the guest's own are the only ones that are not the hotel's answer.
          if (message.senderReservationId) continue;
          const previous = unread.get(channel.id);
          unread.delete(channel.id);
          unread.set(channel.id, {
            channelId: channel.id,
            taskId: channel.taskId,
            checkoutReservationId: channel.checkoutReservationId,
            messageId: message.id,
            count: (previous?.count ?? 0) + 1,
          });
          revision++;
        }
        cursors.set(channel.id, messages.at(-1)?.id ?? cursors.get(channel.id));
      }
      initialized = true;
      return this.snapshot();
    },
  };
}

/** Read all authorized channels and forward message pages; never infer authorization from UI state. */
export function guestMessageUpdatesQueryOptions(
  d: {
    client: HttpClient;
    sessionScope: string;
    accommodationId: string;
  },
  tracker: ReturnType<typeof createGuestMessageTracker>,
  checkoutChannelId?: string,
) {
  return queryOptions({
    queryKey: [
      ...conversationKeys.lists(d.sessionScope, d.accommodationId),
      'guest-arrivals',
      checkoutChannelId ?? null,
    ],
    queryFn: async ({ signal }) => {
      const api = createConversationApi(d.client);
      const channels: Channel[] = [];
      const visited = new Set<string>();
      let afterId: string | undefined;
      for (;;) {
        const page = await api.list(d.accommodationId, { afterId, limit: 100 }, signal);
        channels.push(...page.items);
        if (!page.nextAfterId) break;
        if (visited.has(page.nextAfterId)) throw new Error('Channel cursor did not advance');
        visited.add(page.nextAfterId);
        afterId = page.nextAfterId;
      }
      if (checkoutChannelId && !channels.some((channel) => channel.id === checkoutChannelId))
        channels.push(await api.detail(d.accommodationId, checkoutChannelId, signal));
      const rows = [];
      for (const channel of channels) {
        if (!tracker.initialized() && channel.lastMessage !== undefined && channel.id !== checkoutChannelId) {
          rows.push({ channel, messages: channel.lastMessage ? [channel.lastMessage] : [] });
          continue;
        }
        const messages: Message[] = [];
        let cursor = tracker.cursor(channel.id);
        const seenCursors = new Set<string>();
        // Known latest ID proves there are no newer messages, including a first empty channel.
        if (!(tracker.known(channel.id) && channel.lastMessage != null && channel.lastMessage.id === cursor)) {
          for (;;) {
            const page = await api.messages(d.accommodationId, channel.id, { afterId: cursor, limit: 100 }, signal);
            messages.push(...page);
            if (page.length < 100) break;
            const next = page.at(-1)!.id;
            if (next === cursor || seenCursors.has(next)) throw new Error('Message cursor did not advance');
            seenCursors.add(next);
            cursor = next;
          }
        }
        rows.push({ channel, messages });
      }
      return {
        channels,
        observedStaffMessageIds: rows.flatMap((row) =>
          row.messages
            .filter((message) => message.senderStaffId && !message.senderReservationId)
            .map((message) => message.id),
        ),
        ...tracker.reconcile(rows),
      };
    },
  });
}
