import type { QueryClient } from '@tanstack/react-query';
import {
  ApiRequestError,
  createStreamOwner,
  reconnectLimit,
  runReconnectingStream,
  type EventStreamClient,
} from '@repo/shared/api';
import { processActivitySchema } from '../model/process-map';
import { processMapStreamPath } from './process-map-api';
import { processMapKeys } from './process-map-query';

export interface ProcessActivitySubscriptionDependencies {
  client: EventStreamClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  processId: string;
  onError?: (error: unknown) => void;
  onStatus?: (status: ProcessActivityConnectionStatus) => void;
  /** One callback per snapshot containing a newly completed trace; never per step or heartbeat. */
  onCompleted?: () => void;
  maxReconnects?: number;
  retryDelayMs?: number;
}
export type ProcessActivityConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'disconnected';
/** App owns stop/recreate on token, session, accommodation or process changes. Each event is a full snapshot, so nothing is replayed. */
export function createProcessActivitySubscription(deps: ProcessActivitySubscriptionDependencies) {
  const { client, queryClient, sessionScope, accommodationId, processId } = deps;
  return createStreamOwner(({ signal, current }) => {
    let completed = new Set<string>();
    return runReconnectingStream({
      signal,
      current,
      reconnects: reconnectLimit(deps.maxReconnects, Infinity),
      retryDelayMs: deps.retryDelayMs,
      onError: deps.onError,
      onAttempt: (attempt) => deps.onStatus?.(attempt === 0 ? 'connecting' : 'reconnecting'),
      onRetry: () => deps.onStatus?.('reconnecting'),
      onGiveUp: () => deps.onStatus?.('disconnected'),
      connect: (_, healthy) =>
        client.subscribe(processMapStreamPath(accommodationId, processId), {
          signal,
          onEvent(event) {
            if (!current() || event.event !== 'activity') return;
            // A snapshot that cannot be read is dropped, never half applied, and the owner is told.
            const unreadable = () =>
              deps.onError?.(new ApiRequestError({ kind: 'validation', message: 'Unexpected process activity event' }));
            let data: unknown;
            try {
              data = JSON.parse(event.data);
            } catch {
              unreadable();
              return;
            }
            const parsed = processActivitySchema.safeParse(data);
            if (!parsed.success) {
              unreadable();
              return;
            }
            healthy();
            queryClient.setQueryData(processMapKeys.activity(sessionScope, accommodationId, processId), parsed.data);
            deps.onStatus?.('live');
            const next = new Set(
              parsed.data.cases
                .filter((item) => item.status === 'COMPLETED')
                .map((item) => `${item.caseId}:${item.lastSequence}`),
            );
            const changed = [...next].some((id) => !completed.has(id));
            completed = next;
            if (changed) deps.onCompleted?.();
          },
        }),
    });
  });
}
