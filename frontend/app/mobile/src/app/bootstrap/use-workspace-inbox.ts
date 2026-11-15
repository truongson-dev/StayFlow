import { useRef, type RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Identity } from '@repo/entities/session';
import { channelQueryOptions, type Channel } from '@repo/entities/conversation';
import { processMapQueryOptions } from '@repo/entities/process-map';
import {
  MOBILE_EXCLUDED_NOTIFICATION_KINDS,
  unreadNotificationCountQueryOptions,
  parseNotificationTarget,
  type NotificationTarget,
  type Notification,
} from '@repo/entities/notification';
import { markNotificationReadMutationOptions } from '@repo/features/read-notification';
import type { HttpClient } from '@repo/shared/api';
import type { PlatformRuntime } from '../providers/platform-runtime';
import { navigateNotification } from './notification-navigation';
import { useNotifications } from './use-notifications';
import type { WorkspaceDependencies } from './workspace-context';
import type { Screen } from './workspace-screen';

/**
 * The actor's inbox: push and stream delivery, the unread badge and where a tapped notification leads. A target that
 * arrives before the workspace is admitted waits in `pendingNotification` until admission opens it.
 */
export function useWorkspaceInbox({
  runtime,
  scope,
  accommodationId,
  client,
  businessClient,
  dependencies,
  identity,
  featuresReady,
  apiBaseUrl,
  workspaceReady,
  workspaceMounted,
  workspaceReadyRef,
  workspaceMountedRef,
  isWorkspaceReady,
  staffPlanLocked,
  onDutyRejected,
  openChannel,
  open,
  onShiftReminder,
  onGuestQr,
}: {
  runtime: PlatformRuntime;
  scope: string;
  accommodationId: string;
  client: HttpClient;
  businessClient: HttpClient;
  dependencies: WorkspaceDependencies;
  identity: Identity | undefined;
  featuresReady: boolean;
  apiBaseUrl: string;
  workspaceReady: boolean;
  workspaceMounted: boolean;
  workspaceReadyRef: RefObject<boolean>;
  workspaceMountedRef: RefObject<boolean>;
  isWorkspaceReady: () => boolean;
  staffPlanLocked: boolean;
  onDutyRejected: () => void;
  openChannel: (channel: Channel, signal: AbortSignal) => Promise<void>;
  open: (next: Screen) => void;
  onShiftReminder: () => void;
  onGuestQr: () => void;
}) {
  const pendingNotification = useRef<NotificationTarget | null>(null);
  async function openNotificationTarget(target: NotificationTarget) {
    if (runtime.getSessionScope() !== scope || target.accommodationId !== accommodationId) return;
    if (!workspaceReadyRef.current) {
      pendingNotification.current = target;
      return;
    }
    const current = () => workspaceReadyRef.current && runtime.getSessionScope() === scope && !runtime.isTransitioning;
    const markRead = (id: string) =>
      runtime.queryClient
        .getMutationCache()
        .build(runtime.queryClient, markNotificationReadMutationOptions(dependencies))
        .execute(id);
    if (target.kind === 'shift') {
      // The shift-ending prompt answers this push in place; no screen opens.
      await navigateNotification(target, {
        current,
        markRead,
        open: async () => onShiftReminder(),
      });
      return;
    }
    if (target.kind === 'checkout' || target.kind === 'debt') {
      // Reception answers a checkout request at the desk (Extension) and a payable is settled in the Console; the phone
      // only shows them, so a tap marks them read.
      await navigateNotification(target, {
        current,
        markRead,
        open: async () => undefined,
      });
      return;
    }
    if (target.kind === 'guest-qr') {
      // The hand-over dialog shows every unread guest QR by itself; [Xong] marks it read, a tap only asks again.
      onGuestQr();
      return;
    }
    open({
      name: 'opening',
      title:
        target.kind === 'task'
          ? { key: 'Chi tiết công việc' }
          : target.kind === 'process'
            ? { key: 'Quy trình' }
            : { key: 'Trò chuyện' },
      variant: target.kind === 'channel' ? 'chat' : 'detail',
      resolve: async (signal) => {
        await runtime.waitForCredentials(scope, signal);
        let destination: Screen | undefined;
        await navigateNotification(target, {
          current: () =>
            workspaceReadyRef.current &&
            !signal.aborted &&
            runtime.getSessionScope() === scope &&
            !runtime.isTransitioning,
          markRead,
          open: async (next) => {
            if (next.kind === 'task') {
              destination = { name: 'task', id: next.requestId };
              return;
            }
            if (next.kind === 'process') {
              const map = await runtime.queryClient.fetchQuery(
                processMapQueryOptions(client, scope, accommodationId, next.processId),
              );
              destination = { name: 'process-map', processId: map.processId };
              return;
            }
            if (next.kind !== 'channel') return;
            const channel = await runtime.queryClient.fetchQuery(
              channelQueryOptions(businessClient, scope, accommodationId, next.channelId),
            );
            if (
              !workspaceReadyRef.current ||
              signal.aborted ||
              runtime.getSessionScope() !== scope ||
              runtime.isTransitioning
            )
              return;
            await openChannel(channel, signal);
            destination = { name: 'channel', channel, messageId: next.messageId };
          },
        });
        if (!destination)
          throw Object.assign(new Error('Notification target unavailable'), {
            detail: { key: 'Không thể mở thông báo trong phiên hiện tại.' },
          });
        return destination;
      },
    });
  }
  // Staff and Owners both own an inbox; an Agency or Admin session has none.
  const recipientId = (identity?.type === 'STAFF' || identity?.type === 'OWNER') && featuresReady ? identity.id : null;
  const notificationRuntime = useNotifications({
    runtime,
    scope,
    accommodationId,
    recipientId,
    baseUrl: apiBaseUrl,
    onOpen: openNotificationTarget,
    enabled: workspaceMounted && !staffPlanLocked,
    writesEnabled: workspaceReady,
    isWriteEnabled: isWorkspaceReady,
    isWorkspaceReady: () => workspaceMountedRef.current,
    onDutyRejected,
  });
  const unreadNotifications = useQuery({
    ...unreadNotificationCountQueryOptions(businessClient, scope, accommodationId, MOBILE_EXCLUDED_NOTIFICATION_KINDS),
    enabled: workspaceMounted && recipientId !== null && !staffPlanLocked,
  });
  async function openInboxNotification(notification: Notification) {
    const target = parseNotificationTarget({ ...notification, notificationId: notification.id, accommodationId });
    if (!target)
      throw Object.assign(new Error('Notification target unsupported'), {
        detail: { key: 'Không thể mở thông báo này.' },
      });
    await openNotificationTarget(target);
  }
  return {
    pendingNotification,
    openNotificationTarget,
    recipientId,
    notificationRuntime,
    unreadNotifications,
    openInboxNotification,
  };
}
