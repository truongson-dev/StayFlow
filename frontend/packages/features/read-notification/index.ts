import { z } from 'zod';
import { useEffect, useRef } from 'react';
import { mutationOptions, useMutation, type QueryClient } from '@tanstack/react-query';
import {
  adminNotificationKeys,
  adminNotificationPath,
  agencyNotificationKeys,
  agencyNotificationPath,
  excludedKindsQuery,
  notificationKeys,
  notificationPath,
  type NotificationKind,
} from '@repo/entities/notification';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
export interface NotificationMutationDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}
const notificationIdSchema = z.string().min(1).max(1024);
function invalidate(deps: NotificationMutationDependencies) {
  return deps.queryClient.invalidateQueries({
    queryKey: notificationKeys.scope(deps.sessionScope, deps.accommodationId),
  });
}
export function markNotificationReadMutationOptions(deps: NotificationMutationDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (notificationId: string) =>
      unwrapApiResult(
        await deps.client.requestVoid(
          `${notificationPath(deps.accommodationId)}/${encodeURIComponent(notificationIdSchema.parse(notificationId))}/read`,
          { method: 'POST' },
        ),
      ),
    onSuccess: () => invalidate(deps),
  });
}
/** [excludeKinds] stay unread: a client that does not list a kind must not read it (Extension: phone-only kinds). */
export function markAllNotificationsReadMutationOptions(
  deps: NotificationMutationDependencies,
  excludeKinds: readonly NotificationKind[] = [],
) {
  return mutationOptions({
    retry: false,
    mutationFn: async () =>
      unwrapApiResult(
        await deps.client.request(
          `${notificationPath(deps.accommodationId)}/read-all`,
          z.object({ updated: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }),
          { method: 'POST', query: { excludeKinds: excludedKindsQuery(excludeKinds) } },
        ),
      ),
    onSuccess: () => invalidate(deps),
  });
}

/** Reading a channel reads its message notices for this reader (R7-android-05); other notices stay as they are. */
export function markChannelNotificationsReadMutationOptions(deps: NotificationMutationDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (channelId: string) =>
      unwrapApiResult(
        await deps.client.request(
          `${notificationPath(deps.accommodationId)}/channels/${encodeURIComponent(notificationIdSchema.parse(channelId))}/read`,
          z.object({ updated: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }),
          { method: 'POST' },
        ),
      ),
    onSuccess: (result) => (result.updated > 0 ? invalidate(deps) : undefined),
  });
}

/**
 * An open channel acknowledges its message notices: when it opens, when the reader comes back to it (`active` turns
 * true again) and whenever a newer message (`newestMessageId`) shows. Best effort: a failed acknowledgement only
 * leaves the notice unread until the next one, so it raises no feedback of its own.
 */
export function useReadChannelNotifications(
  deps: NotificationMutationDependencies,
  channelId: string,
  active: boolean,
  newestMessageId: string | undefined,
) {
  const { mutate } = useMutation(markChannelNotificationsReadMutationOptions(deps));
  const acknowledged = useRef<string | null>(null);
  const marker = JSON.stringify([deps.sessionScope, deps.accommodationId, channelId, newestMessageId ?? null]);
  useEffect(() => {
    if (!active) {
      acknowledged.current = null;
      return;
    }
    if (acknowledged.current === marker) return;
    acknowledged.current = marker;
    mutate(channelId);
  }, [active, marker, channelId, mutate]);
}

/** The Admin console inbox has no accommodation; reads invalidate only that Admin's session inbox. */
export type AdminNotificationMutationDependencies = Omit<NotificationMutationDependencies, 'accommodationId'>;
const invalidateAdmin = (deps: AdminNotificationMutationDependencies) =>
  deps.queryClient.invalidateQueries({ queryKey: adminNotificationKeys.scope(deps.sessionScope) });
export function markAdminNotificationReadMutationOptions(deps: AdminNotificationMutationDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (notificationId: string) =>
      unwrapApiResult(
        await deps.client.requestVoid(
          `${adminNotificationPath}/${encodeURIComponent(notificationIdSchema.parse(notificationId))}/read`,
          { method: 'POST' },
        ),
      ),
    onSuccess: () => invalidateAdmin(deps),
  });
}
export function markAllAdminNotificationsReadMutationOptions(deps: AdminNotificationMutationDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async () =>
      unwrapApiResult(
        await deps.client.request(
          `${adminNotificationPath}/read-all`,
          z.object({ updated: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }),
          { method: 'POST' },
        ),
      ),
    onSuccess: () => invalidateAdmin(deps),
  });
}

/** The Agency console inbox works like the Admin one; reads invalidate only that Agency's session inbox. */
const invalidateAgency = (deps: AdminNotificationMutationDependencies) =>
  deps.queryClient.invalidateQueries({ queryKey: agencyNotificationKeys.scope(deps.sessionScope) });
export function markAgencyNotificationReadMutationOptions(deps: AdminNotificationMutationDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (notificationId: string) =>
      unwrapApiResult(
        await deps.client.requestVoid(
          `${agencyNotificationPath}/${encodeURIComponent(notificationIdSchema.parse(notificationId))}/read`,
          { method: 'POST' },
        ),
      ),
    onSuccess: () => invalidateAgency(deps),
  });
}
export function markAllAgencyNotificationsReadMutationOptions(deps: AdminNotificationMutationDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async () =>
      unwrapApiResult(
        await deps.client.request(
          `${agencyNotificationPath}/read-all`,
          z.object({ updated: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }),
          { method: 'POST' },
        ),
      ),
    onSuccess: () => invalidateAgency(deps),
  });
}

/** A successful inbox load acknowledges the inbox once per mounted account/scope. */
export function useReadAllNotificationsOnOpen(deps: NotificationMutationDependencies, ready: boolean) {
  const mutation = useMutation(markAllNotificationsReadMutationOptions(deps));
  const attempted = useRef<string | null>(null);
  const scope = JSON.stringify([deps.sessionScope, deps.accommodationId]);
  const { mutate } = mutation;
  useEffect(() => {
    if (!ready || attempted.current === scope) return;
    attempted.current = scope;
    mutate();
  }, [ready, scope, mutate]);
  return mutation;
}
