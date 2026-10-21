import { describe, expect, it, vi } from 'vitest';
import { readNotificationArrivals } from './api/notification-arrivals';
import type { Notification } from './model/notification';
const item = (id: string, second: number, readAt: string | null = null): Notification => ({
  id,
  createdAt: `2026-09-13T00:00:${String(second).padStart(2, '0')}Z`,
  readAt,
  kind: 'TASK_ASSIGNED',
  requestId: 'task',
  title: 'Task',
  body: '',
  pushStatus: 'NOT_REQUESTED',
});
describe('notification arrival discovery', () => {
  it('silently baselines existing inbox and does not replay reads or reconnects', async () => {
    const list = vi.fn(async () => ({ items: [item('a', 1)], nextCursor: null }));
    const baseline = await readNotificationArrivals(list, null);
    expect(baseline.items).toEqual([]);
    expect((await readNotificationArrivals(list, baseline.checkpoint)).items).toEqual([]);
    list.mockResolvedValue({ items: [item('a', 1, '2026-09-13T01:00:00Z')], nextCursor: null });
    expect((await readNotificationArrivals(list, baseline.checkpoint)).items).toEqual([]);
  });
  it('reads all new pages and timestamp ties without duplicate IDs', async () => {
    const list = vi.fn(async (cursor?: string) =>
      cursor
        ? { items: [item('b', 1), item('a', 1), item('old', 0)], nextCursor: null }
        : { items: [item('c', 2), item('b', 1)], nextCursor: 'next' },
    );
    const result = await readNotificationArrivals(list, { at: item('a', 1).createdAt, ids: ['a'] });
    expect(result.items.map((row) => row.id)).toEqual(['c', 'b']);
    expect(result.checkpoint.ids).toEqual(['c']);
    expect(list).toHaveBeenCalledTimes(2);
  });
  it('finds arrivals after an empty baseline and excludes already read arrivals', async () => {
    const result = await readNotificationArrivals(
      async () => ({ items: [item('b', 2, item('b', 2).createdAt), item('a', 1)], nextCursor: null }),
      { at: null, ids: [] },
    );
    expect(result.items.map((row) => row.id)).toEqual(['a']);
    expect(result.checkpoint.ids).toEqual(['b']);
  });
  it('does not advance a checkpoint when a later page fails', async () => {
    const previous = { at: item('a', 1).createdAt, ids: ['a'] };
    await expect(
      readNotificationArrivals(async (cursor) => {
        if (cursor) throw new Error('offline');
        return { items: [item('b', 2)], nextCursor: 'next' };
      }, previous),
    ).rejects.toThrow('offline');
    expect(previous.ids).toEqual(['a']);
  });
});
