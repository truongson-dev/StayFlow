import type { Notification } from '../model/notification';

/** What arrival discovery reads from an inbox item; both the hotel and the Admin inbox satisfy it. */
type ArrivalItem = Pick<Notification, 'id' | 'createdAt' | 'readAt'>;

/** Persist per recipient and accommodation. Equal timestamps need IDs, not a clock-only watermark. */
export interface NotificationCheckpoint {
  at: string | null;
  ids: string[];
}
export interface NotificationArrivals<T extends ArrivalItem = Notification> {
  checkpoint: NotificationCheckpoint;
  items: T[];
}

/** First connection establishes a silent baseline. Reconnect resumes from that baseline. */
export async function readNotificationArrivals<T extends ArrivalItem>(
  list: (cursor?: string) => Promise<{ items: T[]; nextCursor: string | null }>,
  previous: NotificationCheckpoint | null,
): Promise<NotificationArrivals<T>> {
  const items: T[] = [];
  const seen = new Set<string>();
  let at = previous?.at ?? null;
  let ids = new Set(previous?.ids ?? []);
  let cursor: string | undefined;
  const cursors = new Set<string>();
  do {
    const page = await list(cursor);
    for (const item of page.items) {
      const time = Date.parse(item.createdAt);
      const boundary = previous?.at ? Date.parse(previous.at) : -Infinity;
      if (
        previous &&
        !seen.has(item.id) &&
        (time > boundary || (time === boundary && !previous.ids.includes(item.id)))
      ) {
        if (!item.readAt) items.push(item);
      }
      seen.add(item.id);
      if (at === null || time > Date.parse(at)) {
        at = item.createdAt;
        ids = new Set([item.id]);
      } else if (time === Date.parse(at)) ids.add(item.id);
    }
    // Read through timestamp ties, including on the initial baseline.
    const boundary = previous?.at ?? at;
    const reached = boundary !== null && page.items.some((item) => Date.parse(item.createdAt) < Date.parse(boundary));
    if (!page.nextCursor || reached) break;
    if (cursors.has(page.nextCursor)) throw new Error('Notification cursor did not advance');
    cursors.add(page.nextCursor);
    cursor = page.nextCursor;
  } while (cursor);
  return { checkpoint: { at, ids: [...ids] }, items };
}
