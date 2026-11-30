import { z } from 'zod';
import { ApiRequestError, apiErrorCode } from '@repo/shared/api';
import type { StoragePort } from '@repo/shared/platform';
import type { GuestOrder } from '@repo/entities/guest-minimart';
import {
  guestOrderIntentKey,
  placeGuestOrderInputSchema,
  type GuestOrderIntent,
  type PlaceGuestOrderInput,
} from './place-guest-order';

const journalSchema = z.strictObject({ version: z.literal(1), input: placeGuestOrderInputSchema });
export type GuestOrderSubmissionState = Readonly<{
  restored: boolean;
  pending: boolean;
  input: PlaceGuestOrderInput | null;
  order: GuestOrder | null;
  error: unknown;
  storageUnavailable: boolean;
}>;
export class GuestOrderRecoveryError extends Error {
  constructor(readonly reason: 'storage' | 'pending' | 'empty') {
    super(`Guest order recovery: ${reason}`);
  }
}

/** One unresolved intent per stay and tab. Storage must reject failures rather than silently forget a write. */
export function createGuestOrderSubmission(d: {
  storage: StoragePort;
  accommodationId: string;
  reservationId: string;
  createKey: () => string;
  place: (input: PlaceGuestOrderInput) => Promise<GuestOrder>;
}) {
  const key = `stayflow:guest-order:v1:${encodeURIComponent(d.accommodationId)}:${encodeURIComponent(d.reservationId)}`;
  let state: GuestOrderSubmissionState = {
    restored: false,
    pending: false,
    input: null,
    order: null,
    error: null,
    storageUnavailable: false,
  };
  let loading: Promise<void> | null = null;
  let flight: Promise<GuestOrder> | null = null;
  const listeners = new Set<() => void>();
  const update = (changes: Partial<GuestOrderSubmissionState>) => {
    state = { ...state, ...changes };
    listeners.forEach((listener) => listener());
  };
  const storageError = () => {
    const error = new GuestOrderRecoveryError('storage');
    update({ error, storageUnavailable: true });
    return error;
  };
  async function restore() {
    if (state.restored) return;
    if (loading) return loading;
    loading = (async () => {
      try {
        const raw = await d.storage.get(key);
        const input = raw === null ? null : journalSchema.parse(JSON.parse(raw)).input;
        update({ restored: true, input, storageUnavailable: false, error: null });
      } catch {
        throw storageError();
      }
    })();
    try {
      await loading;
    } finally {
      loading = null;
    }
  }
  async function forget() {
    try {
      await d.storage.remove(key);
    } catch {
      throw storageError();
    }
    update({ input: null, storageUnavailable: false });
  }
  function run(intent?: GuestOrderIntent): Promise<GuestOrder> {
    if (flight) return flight;
    const operation = (async () => {
      update({ pending: true, error: null });
      try {
        await restore();
        // Removal may have failed after a known success. Retry cleanup, never place another order.
        if (state.order) {
          await forget();
          return state.order;
        }
        const recovering = state.input !== null;
        let input = state.input;
        if (input && intent) {
          const previous = guestOrderIntentKey(null, input, () => input!.idempotencyKey);
          if (guestOrderIntentKey(previous, intent, () => '') !== previous)
            throw new GuestOrderRecoveryError('pending');
        }
        if (!input) {
          if (!intent) throw new GuestOrderRecoveryError('empty');
          input = placeGuestOrderInputSchema.parse({ ...intent, idempotencyKey: d.createKey() });
        }
        // Save the exact accepted payload: recovery never re-caps quantities using a changed catalog.
        update({ input });
        try {
          await d.storage.set(key, JSON.stringify({ version: 1, input }));
        } catch {
          throw storageError();
        }
        update({ storageUnavailable: false });
        let order: GuestOrder;
        try {
          order = await d.place(input);
        } catch (error) {
          const http = error instanceof ApiRequestError ? error.error : null;
          const rejected =
            http?.kind === 'http' &&
            http.status >= 400 &&
            http.status < 500 &&
            apiErrorCode(error) !== 'INVENTORY_IDEMPOTENCY_CONFLICT';
          // A first-attempt 4xx did not commit. For an uncertain retry only stock-short is conclusive:
          // the backend returns an existing matching order BEFORE checking current stock.
          if (
            (!recovering && rejected) ||
            ['INVENTORY_ORDER_STOCK_SHORT', 'INVENTORY_ORDER_PRICE_CHANGED'].includes(apiErrorCode(error) ?? '')
          )
            await forget();
          throw error;
        }
        update({ order });
        await forget();
        return order;
      } catch (error) {
        update({ error });
        throw error;
      } finally {
        update({ pending: false });
      }
    })();
    flight = operation;
    void operation.then(
      () => {
        flight = null;
      },
      () => {
        flight = null;
      },
    );
    return operation;
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    restore,
    submit: (intent: GuestOrderIntent) => run(intent),
    retry: () => run(),
    acknowledge() {
      if (state.pending || state.input || state.storageUnavailable) return;
      update({ order: null, error: null });
    },
  };
}
export type GuestOrderSubmission = ReturnType<typeof createGuestOrderSubmission>;
