import { useCallback, useEffect, useRef, useState } from 'react';
import { readNotificationArrivals, type Notification, type NotificationCheckpoint } from '@repo/entities/notification';

type InboxItem = Pick<Notification, 'id' | 'createdAt' | 'readAt'>;
/** How one inbox (a hotel's or the Admin's) is read and kept live; the caller memoizes it per session. */
export interface ArrivalSource<T extends InboxItem> {
  list(cursor?: string): Promise<{ items: T[]; nextCursor: string | null }>;
  subscribe(handlers: { onResync(): void; onError(error: unknown): void }): { start(): Promise<void>; stop(): void };
}

/**
 * Keeps the inbox live and returns the unread notifications that arrived while this Console is open.
 * The first read only sets the baseline, so an old unread notification never shows up as new.
 */
export function useNotificationArrivals<T extends InboxItem>(
  source: ArrivalSource<T>,
  onError: (error: unknown) => void,
) {
  const [arrivals, setArrivals] = useState<T[]>([]);
  // Reporting must not restart the stream, so the latest callback is read through a ref.
  const report = useRef(onError);
  report.current = onError;
  useEffect(() => {
    let active = true;
    let checkpoint: NotificationCheckpoint | null = null;
    let running: Promise<void> | null = null;
    let repeat = false;
    async function scan() {
      const result = await readNotificationArrivals((cursor) => {
        if (!active) throw new Error('Notification session changed');
        return source.list(cursor);
      }, checkpoint);
      if (!active) return;
      checkpoint = result.checkpoint;
      if (result.items.length) setArrivals((current) => [...result.items, ...current].slice(0, 3));
    }
    function reconcile() {
      if (running) {
        repeat = true;
        return;
      }
      running = (async () => {
        do {
          repeat = false;
          await scan();
        } while (repeat && active);
      })()
        .catch((error) => {
          if (active) report.current(error);
        })
        .finally(() => {
          running = null;
        });
    }
    const subscription = source.subscribe({
      onResync: reconcile,
      onError: (error) => {
        if (active) report.current(error);
      },
    });
    reconcile();
    void subscription.start();
    return () => {
      active = false;
      subscription.stop();
      setArrivals([]);
    };
  }, [source]);
  const dismiss = useCallback((id: string) => setArrivals((current) => current.filter((item) => item.id !== id)), []);
  return { arrivals, dismiss };
}
