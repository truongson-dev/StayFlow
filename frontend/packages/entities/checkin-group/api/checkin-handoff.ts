import { z } from 'zod';
import { ApiRequestError, type EventStreamClient } from '@repo/shared/api';
import { checkinGroupCodeSchema } from '../model/checkin-group.schema';

export const checkinHandoffSchema = z.object({
  id: z.string().min(1),
  accommodationId: z.string().min(1),
  groupId: z.string().min(1),
  code: checkinGroupCodeSchema,
  createdAt: z.iso.datetime({ offset: true }),
});
export type CheckinHandoff = z.infer<typeof checkinHandoffSchema>;
export const checkinHandoffPath = (accommodationId: string) =>
  `/api/guest/accommodations/${encodeURIComponent(accommodationId)}/checkin-handoffs`;

/** Scope-owned transient delivery. Reconnects authenticate again; no personal data or browser storage. */
export function createCheckinHandoffSubscription({
  client,
  accommodationId,
  onHandoff,
  onError,
  retryDelayMs = 1000,
}: {
  client: EventStreamClient;
  accommodationId: string;
  onHandoff: (value: CheckinHandoff) => void;
  onError?: (error: unknown) => void;
  retryDelayMs?: number;
}) {
  let active: AbortController | undefined;
  const seen = new Set<string>();
  async function run(controller: AbortController) {
    const current = () => active === controller && !controller.signal.aborted;
    let attempt = 0;
    while (current()) {
      try {
        await client.subscribe(`${checkinHandoffPath(accommodationId)}/stream`, {
          signal: controller.signal,
          onEvent(event) {
            if (!current()) return;
            if (event.event === 'ready') {
              attempt = 0;
              return;
            }
            if (event.event !== 'checkin-group') return;
            let value: unknown;
            try {
              value = JSON.parse(event.data);
            } catch {
              return;
            }
            const parsed = checkinHandoffSchema.safeParse(value);
            if (!parsed.success || parsed.data.accommodationId !== accommodationId || seen.has(parsed.data.id)) return;
            seen.add(parsed.data.id);
            if (seen.size > 100) seen.delete(seen.values().next().value!);
            onHandoff(parsed.data);
          },
        });
      } catch (error) {
        if (!current()) return;
        onError?.(error);
        if (
          error instanceof ApiRequestError &&
          error.error.kind === 'http' &&
          [401, 403, 404].includes(error.error.status)
        )
          return;
      }
      if (!current()) return;
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          controller.signal.removeEventListener('abort', finish);
          resolve();
        };
        const timer = setTimeout(finish, Math.min(30000, retryDelayMs * 2 ** Math.min(attempt++, 5)));
        controller.signal.addEventListener('abort', finish, { once: true });
        if (controller.signal.aborted) finish();
      });
    }
  }
  return {
    start() {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      return run(controller);
    },
    stop() {
      active?.abort();
      active = undefined;
    },
  };
}
