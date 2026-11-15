import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { notificationSchema, notificationKeys, type Notification } from '@repo/entities/notification';
import {
  markNotificationReadMutationOptions,
  type NotificationMutationDependencies,
} from '@repo/features/read-notification';
import { requestNotificationWorker, subscribeNotificationWorker } from '../../shared/platform';

async function request(message: Record<string, unknown>) {
  const result = (await requestNotificationWorker(message)) as
    { ok?: boolean; enabled?: boolean; error?: string; pending?: unknown } | undefined;
  if (!result?.ok) throw new Error(result?.error ?? 'Không kết nối được thông báo');
  return result;
}
/** App coordinates browser events, recipient validation, mutations and page navigation. */
export function useNotificationAlerts(
  d: NotificationMutationDependencies,
  staffId: string | null,
  onOpen: (item: Notification) => boolean,
) {
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const generation = useRef(0);
  const current = useRef({ d, staffId, onOpen });
  current.current = { d, staffId, onOpen };
  const read = useMutation(markNotificationReadMutationOptions(d));
  const open = useCallback(
    async (item: Notification) => {
      const expected = current.current;
      const version = generation.current;
      if (!expected.staffId) return;
      try {
        // Even a previously read desktop payload must prove ownership against the current server session.
        await read.mutateAsync(item.id);
        if (
          generation.current !== version ||
          current.current.staffId !== expected.staffId ||
          current.current.d.sessionScope !== expected.d.sessionScope ||
          current.current.d.accommodationId !== expected.d.accommodationId
        )
          return;
        if (!current.current.onOpen(item)) return;
        await request({ type: 'NOTIFICATION_ACK', id: item.id });
      } catch (cause) {
        setError(cause);
      }
    },
    [read.mutateAsync],
  );
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    let active = true;
    generation.current++;
    setError(null);
    void request({ type: 'NOTIFICATION_SETTINGS' })
      .then((result) => {
        if (active) setEnabled(result.enabled !== false);
      })
      .catch((cause) => {
        if (active) setError(cause);
      });
    if (!staffId)
      return () => {
        active = false;
        generation.current++;
      };
    function parse(input: unknown) {
      if (!input || typeof input !== 'object') return null;
      const value = input as Record<string, unknown>;
      if (value.staffId !== staffId || value.accommodationId !== d.accommodationId) return null;
      const parsed = notificationSchema.safeParse(value.notification);
      return parsed.success ? parsed.data : null;
    }
    const unsubscribe = subscribeNotificationWorker((message) => {
      if (!active || !message || typeof message !== 'object') return;
      const value = message as Record<string, unknown>;
      if (value.staffId !== staffId || value.accommodationId !== d.accommodationId) return;
      if (value.type === 'NOTIFICATION_UPDATED')
        void d.queryClient.invalidateQueries({ queryKey: notificationKeys.scope(d.sessionScope, d.accommodationId) });
    });
    void request({ type: 'NOTIFICATION_PENDING' })
      .then((result) => {
        if (!active) return;
        const item = parse(result.pending);
        if (item) void openRef.current(item);
      })
      .catch((cause) => {
        if (active) setError(cause);
      });
    return () => {
      active = false;
      generation.current++;
      unsubscribe();
    };
  }, [staffId, d.accommodationId, d.sessionScope, d.queryClient]);
  async function settings(message: Record<string, unknown>) {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      const result = await request(message);
      if (typeof result.enabled === 'boolean') setEnabled(result.enabled);
      return true;
    } catch (cause) {
      setError(cause);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return {
    error: error ?? read.error,
    settings: {
      enabled,
      busy,
      error,
      setEnabled: (value: boolean) => settings({ type: 'NOTIFICATION_SOUND', enabled: value }),
      test: () => settings({ type: 'NOTIFICATION_TEST' }),
    },
  };
}
