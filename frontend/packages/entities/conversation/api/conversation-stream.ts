import type { QueryClient } from '@tanstack/react-query';
import { createStreamOwner, reconnectLimit, runReconnectingStream, type EventStreamClient } from '@repo/shared/api';
import { z } from 'zod';
import { conversationPath } from './conversation-api';
import { conversationKeys } from './conversation-query';
import { agencyConversationKey, agencyConversationPath } from './agency-conversation-query';

const resyncSchema = z.object({ channelId: z.string() });
export interface ConversationSubscriptionDependencies {
  client: EventStreamClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  channelId: string;
  /** App may invalidate other affected entities, e.g. voice history. */
  onResync?: () => void;
  onError?: (error: unknown) => void;
  maxReconnects?: number;
  retryDelayMs?: number;
}
/** App owns stop/recreate on token or session changes. Never stores/replays business events. */
export function createConversationSubscription(deps: ConversationSubscriptionDependencies) {
  return subscribe(deps, `${conversationPath(deps.accommodationId, deps.channelId)}/stream`, deps.channelId, [
    conversationKeys.detail(deps.sessionScope, deps.accommodationId, deps.channelId),
    conversationKeys.lists(deps.sessionScope, deps.accommodationId),
  ]);
}

export function createAgencyConversationSubscription(
  deps: Omit<ConversationSubscriptionDependencies, 'accommodationId' | 'channelId'> & { organizationId: string },
) {
  return subscribe(
    deps,
    `${agencyConversationPath}/stream`,
    `agency:${deps.organizationId}`,
    [agencyConversationKey(deps.sessionScope)],
    true,
  );
}

function subscribe(
  deps: Omit<ConversationSubscriptionDependencies, 'accommodationId' | 'channelId'>,
  path: string,
  channelId: string,
  keys: readonly (readonly string[])[],
  continuous = false,
) {
  const { client, queryClient } = deps;
  return createStreamOwner(({ signal, current }) =>
    runReconnectingStream({
      signal,
      current,
      reconnects: reconnectLimit(deps.maxReconnects, continuous ? Infinity : 5),
      retryDelayMs: deps.retryDelayMs,
      onError: deps.onError,
      connect: () =>
        client.subscribe(path, {
          signal,
          onEvent(event) {
            if (!current() || event.event !== 'resync') return;
            let data: unknown;
            try {
              data = JSON.parse(event.data);
            } catch {
              return;
            }
            const parsed = resyncSchema.safeParse(data);
            if (!parsed.success || parsed.data.channelId !== channelId) return;
            for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
            deps.onResync?.();
          },
        }),
    }),
  );
}
