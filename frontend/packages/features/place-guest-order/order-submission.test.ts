import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import type { StoragePort } from '@repo/shared/platform';
import { guestOrderSchema } from '@repo/entities/guest-minimart';
import { createGuestOrderSubmission, type PlaceGuestOrderInput } from './index';

const intent = { settlement: 'ROOM' as const, note: ' Ít đá ', items: [{ itemId: 'cola', qty: 2 }] };
const order = guestOrderSchema.parse({
  id: 'o1',
  code: 'SO26-1',
  type: 'FNB',
  status: 'NEW',
  settlement: 'ROOM',
  taskId: 't1',
  total: 44000,
  note: 'Ít đá',
  items: [{ itemId: 'cola', itemName: 'Coca', qty: 2, unitPrice: 22000, lineTotal: 44000 }],
  servedAt: null,
  cancelledAt: null,
  cancelReason: null,
  createdAt: '2026-10-10T00:00:00Z',
});
const network = () => new ApiRequestError({ kind: 'network', message: 'offline' });
const http = (status: number, code: string) => new ApiRequestError({ kind: 'http', status, code, message: code });
function fixture() {
  const records = new Map<string, string>();
  const storage: StoragePort = {
    get: vi.fn(async (key) => records.get(key) ?? null),
    set: vi.fn(async (key, value) => {
      records.set(key, value);
    }),
    remove: vi.fn(async (key) => {
      records.delete(key);
    }),
  };
  const place = vi.fn<(input: PlaceGuestOrderInput) => Promise<typeof order>>(async () => order);
  const createKey = vi.fn(() => 'key-1');
  const make = (reservationId = 'stay-1') =>
    createGuestOrderSubmission({ storage, accommodationId: 'hotel', reservationId, createKey, place });
  return { records, storage, place, createKey, make };
}

describe('durable guest order intent', () => {
  it('writes before sending and reload replays the exact key and body after a lost response', async () => {
    const f = fixture();
    f.place.mockImplementationOnce(async () => {
      expect(f.records.size).toBe(1);
      throw network();
    });
    await expect(f.make().submit(intent)).rejects.toThrow('offline');
    const reloaded = f.make();
    await reloaded.restore();
    expect(reloaded.getState().input).toEqual({ ...intent, note: 'Ít đá', idempotencyKey: 'key-1' });
    expect(await reloaded.retry()).toEqual(order);
    expect(f.place.mock.calls[0]?.[0]).toEqual(f.place.mock.calls[1]?.[0]);
    expect(f.createKey).toHaveBeenCalledOnce();
    expect(f.records.size).toBe(0);
  });

  it('serializes rapid submissions before storage or network can finish', async () => {
    const f = fixture();
    const flow = f.make();
    const first = flow.submit(intent);
    const second = flow.submit(intent);
    expect(first).toBe(second);
    await first;
    expect(f.place).toHaveBeenCalledOnce();
    expect(f.createKey).toHaveBeenCalledOnce();
  });

  it('blocks another cart until an uncertain order is resolved', async () => {
    const f = fixture();
    f.place.mockRejectedValueOnce(network());
    const flow = f.make();
    await expect(flow.submit(intent)).rejects.toThrow();
    await expect(flow.submit({ ...intent, items: [{ itemId: 'cola', qty: 3 }] })).rejects.toMatchObject({
      reason: 'pending',
    });
    expect(f.place).toHaveBeenCalledOnce();
    expect(f.createKey).toHaveBeenCalledOnce();
    await flow.retry();
    expect(f.place.mock.calls[1]?.[0].items).toEqual(intent.items);
  });

  it('does not send when persisting the intent fails', async () => {
    const f = fixture();
    vi.mocked(f.storage.set).mockRejectedValueOnce(new Error('quota'));
    const flow = f.make();
    await expect(flow.submit(intent)).rejects.toMatchObject({ reason: 'storage' });
    expect(f.place).not.toHaveBeenCalled();
    expect(flow.getState().storageUnavailable).toBe(true);
    await flow.retry();
    expect(f.place).toHaveBeenCalledOnce();
  });

  it('only retries cleanup after a known success when removing storage fails', async () => {
    const f = fixture();
    vi.mocked(f.storage.remove).mockRejectedValueOnce(new Error('blocked'));
    const flow = f.make();
    await expect(flow.submit(intent)).rejects.toMatchObject({ reason: 'storage' });
    expect(flow.getState().order).toEqual(order);
    expect(await flow.retry()).toEqual(order);
    expect(f.place).toHaveBeenCalledOnce();
    expect(f.records.size).toBe(0);
    flow.acknowledge();
    expect(flow.getState().order).toBeNull();
  });

  it('keeps an uncertain intent when response validation or server handling failed', async () => {
    for (const error of [
      new ApiRequestError({ kind: 'validation', message: 'bad response' }),
      http(503, 'UNAVAILABLE'),
    ]) {
      const f = fixture();
      f.place.mockRejectedValueOnce(error);
      await expect(f.make().submit(intent)).rejects.toThrow();
      expect(f.records.size).toBe(1);
    }
  });

  it('allows correcting a definitively rejected first request but preserves an uncertain access failure', async () => {
    const f = fixture();
    f.place.mockRejectedValueOnce(http(404, 'INVENTORY_NOT_FOUND'));
    const flow = f.make();
    await expect(flow.submit(intent)).rejects.toThrow();
    expect(f.records.size).toBe(0);
    f.place.mockRejectedValueOnce(network());
    await expect(flow.submit(intent)).rejects.toThrow();
    f.place.mockRejectedValueOnce(http(403, 'INVENTORY_FORBIDDEN'));
    await expect(flow.retry()).rejects.toThrow();
    expect(f.records.size).toBe(1);
  });

  it('releases a recovered intent only after a conclusive stock rejection', async () => {
    const f = fixture();
    f.place.mockRejectedValueOnce(network());
    await expect(f.make().submit(intent)).rejects.toThrow();
    f.place.mockRejectedValueOnce(http(409, 'INVENTORY_ORDER_STOCK_SHORT'));
    const reloaded = f.make();
    await expect(reloaded.retry()).rejects.toThrow();
    expect(reloaded.getState().input).toBeNull();
    expect(f.records.size).toBe(0);
  });

  it('keeps the reviewed total immutable on lost-response retry, then permits review only after conclusive price rejection', async () => {
    const f = fixture();
    f.place.mockRejectedValueOnce(network());
    await expect(f.make().submit({ ...intent, expectedTotal: 44000 })).rejects.toThrow();
    const reloaded = f.make();
    f.place.mockRejectedValueOnce(http(409, 'INVENTORY_ORDER_PRICE_CHANGED'));
    await expect(reloaded.retry()).rejects.toThrow();
    expect(f.place.mock.calls[0]?.[0]).toEqual(f.place.mock.calls[1]?.[0]);
    expect(f.place.mock.calls[1]?.[0].expectedTotal).toBe(44000);
    expect(reloaded.getState().input).toBeNull();
    expect(f.records.size).toBe(0);
    f.createKey.mockReturnValueOnce('new-reviewed-key');
    await reloaded.submit({ ...intent, expectedTotal: 45000 });
    expect(f.place.mock.calls[2]?.[0]).toMatchObject({ expectedTotal: 45000, idempotencyKey: 'new-reviewed-key' });
  });

  it('never discards an idempotency conflict or corrupt recovery data', async () => {
    const f = fixture();
    f.place.mockRejectedValueOnce(http(409, 'INVENTORY_IDEMPOTENCY_CONFLICT'));
    await expect(f.make().submit(intent)).rejects.toThrow();
    expect(f.records.size).toBe(1);
    const key = [...f.records.keys()][0];
    if (key === undefined) throw new Error('Expected persisted order recovery key');
    f.records.set(key, '{broken');
    const reloaded = f.make();
    await expect(reloaded.restore()).rejects.toMatchObject({ reason: 'storage' });
    await expect(reloaded.submit(intent)).rejects.toThrow();
    expect(f.place).toHaveBeenCalledOnce();
    expect(f.records.get(key)).toBe('{broken');
  });

  it('assigns a fresh key only after the preceding success has been acknowledged', async () => {
    const f = fixture();
    f.createKey.mockReturnValueOnce('first').mockReturnValueOnce('second');
    const flow = f.make();
    await flow.submit(intent);
    await flow.retry();
    expect(f.place).toHaveBeenCalledOnce();
    flow.acknowledge();
    await flow.submit(intent);
    expect(f.place.mock.calls.map(([input]) => input.idempotencyKey)).toEqual(['first', 'second']);
  });

  it('isolates stays and can recover after a temporary storage read failure', async () => {
    const f = fixture();
    f.place.mockRejectedValueOnce(network());
    await expect(f.make().submit(intent)).rejects.toThrow();
    const other = f.make('stay-2');
    vi.mocked(f.storage.get).mockRejectedValueOnce(new Error('unavailable'));
    await expect(other.restore()).rejects.toThrow();
    await other.restore();
    expect(other.getState().input).toBeNull();
    expect(other.getState().storageUnavailable).toBe(false);
  });
});
