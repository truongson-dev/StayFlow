import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  notificationKeys,
  EXTENSION_EXCLUDED_NOTIFICATION_KINDS,
  unreadNotificationCountQueryOptions,
} from '@repo/entities/notification';
import { requestNotificationWorker } from '@/shared/platform';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { WorkspaceDependencies } from './operations-screen';

/** The Staff inbox: its unread count and live stream, open only while the inbox is admitted. */
export function useNotificationInbox({
  runtime,
  dependencies: d,
  staffId,
  isStaff,
  ready,
}: {
  runtime: PlatformRuntime;
  dependencies: WorkspaceDependencies;
  staffId: string;
  isStaff: boolean;
  ready: boolean;
}) {
  const unread = useQuery({
    ...unreadNotificationCountQueryOptions(
      d.client,
      d.sessionScope,
      d.accommodationId,
      EXTENSION_EXCLUDED_NOTIFICATION_KINDS,
    ),
    enabled: ready,
  });
  useEffect(() => {
    if (!isStaff) return;
    void requestNotificationWorker({ type: 'NOTIFICATION_WAKE' }).catch(runtime.reportError);
    const queryKey = notificationKeys.scope(d.sessionScope, d.accommodationId);
    if (!ready) {
      void d.queryClient.cancelQueries({ queryKey });
      return;
    }
    void d.queryClient.invalidateQueries({ queryKey });
    const stream = runtime.notifications(d.accommodationId, staffId);
    stream.start();
    return stream.dispose;
  }, [runtime, d.queryClient, d.accommodationId, d.sessionScope, staffId, isStaff, ready]);
  return unread;
}
