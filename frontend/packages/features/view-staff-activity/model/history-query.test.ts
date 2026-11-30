import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import type { Task } from '@repo/entities/task';
import { shiftTaskProgressQueryOptions } from '@repo/entities/task';
import { activityHistorySnapshot, staffActivityHistoryQueryOptions } from './history-query';
const task: Task = {
  canClaim: false,
  id: 't',
  accommodationId: 'a',
  roomId: null,
  reservationId: null,
  category: 'maintenance',
  content: 'repair',
  status: 'completed',
  createdByStaffId: 'dispatcher',
  origin: 'manual',
  ownerStaffId: 'recipient',
  createdAt: '2026-01-01T08:00:00Z',
  updatedAt: '2026-01-01T10:00:00Z',
};
const event = {
  id: 'assigned',
  actorStaffId: 'dispatcher',
  actorReservationId: null,
  action: 'assign',
  details: {},
  occurredAt: '2026-01-01T09:00:00Z',
};
it('merges assignment recipient history with stable page boundaries and opaque backend cursors', async () => {
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    if (String(url).includes('/task/')) return Response.json({ items: [event], page: 0, size: 100, hasNext: false });
    return Response.json({ items: [], nextCursor: null });
  });
  const cache = new QueryClient();
  const d = {
    queryClient: cache,
    client: createHttpClient({ baseUrl: 'https://api.test', fetcher }),
    sessionScope: 's',
    accommodationId: 'a',
  };
  const result = await cache.fetchQuery(
    staffActivityHistoryQueryOptions(d, {
      ids: ['dispatcher', 'recipient'],
      range: {},
      snapshotUntil: '2026-01-01T11:00:00Z',
      tasks: [task],
      pageSize: 1,
    }),
  );
  expect(result.items).toHaveLength(1);
  expect(result.nextCursor).toBe('1');
  const next = await cache.fetchQuery(
    staffActivityHistoryQueryOptions(d, {
      ids: ['dispatcher', 'recipient'],
      range: {},
      snapshotUntil: '2026-01-01T11:00:00Z',
      tasks: [task],
      pageSize: 1,
      cursor: '1',
    }),
  );
  expect(new Set([...result.items, ...next.items].map((item) => item.staffId))).toEqual(
    new Set(['dispatcher', 'recipient']),
  );
  expect(next.nextCursor).toBeNull();
  await cache.fetchQuery(
    shiftTaskProgressQueryOptions(
      d,
      'recipient',
      { startedAt: event.occurredAt, expectedEndAt: '2026-01-01T11:00:00Z' },
      [task],
    ),
  );
  expect(fetcher.mock.calls.filter(([url]) => String(url).includes('/task/'))).toHaveLength(1);
  cache.clear();
});
it('counts receipt within [shift start,end) and completion before shift end', async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({ items: [event], page: 0, size: 100, hasNext: false }),
  );
  const cache = new QueryClient();
  const d = {
    queryClient: cache,
    client: createHttpClient({ baseUrl: 'https://api.test', fetcher }),
    sessionScope: 's',
    accommodationId: 'a',
  };
  expect(
    await cache.fetchQuery(
      shiftTaskProgressQueryOptions(
        d,
        'recipient',
        { startedAt: event.occurredAt, expectedEndAt: '2026-01-01T11:00:00Z' },
        [task],
      ),
    ),
  ).toEqual({ total: 1, completed: 1 });
  expect(
    await cache.fetchQuery(
      shiftTaskProgressQueryOptions(
        d,
        'recipient',
        { startedAt: '2026-01-01T08:00:00Z', expectedEndAt: event.occurredAt },
        [task],
      ),
    ),
  ).toEqual({ total: 0, completed: 0 });
  expect(activityHistorySnapshot('2026-01-01T09:00:00Z', Date.parse('2026-01-01T12:00:00Z'))).toBe(
    '2026-01-01T09:00:00.000Z',
  );
  cache.clear();
});
it('gives a hand-over to the staff member who received it and counts it toward their shift only', async () => {
  // Newest first: reception moved the task from the first assignee to `recipient` at 09:30.
  const items = [
    {
      ...event,
      id: 'reassigned',
      action: 'reassign',
      details: { fromStaffId: 'first', toStaffId: 'recipient', reason: 'Hết ca' },
      occurredAt: '2026-01-01T09:30:00Z',
    },
    event,
  ];
  const fetcher = vi.fn<typeof fetch>(async (url) =>
    String(url).includes('/task/')
      ? Response.json({ items, page: 0, size: 100, hasNext: false })
      : Response.json({ items: [], nextCursor: null }),
  );
  const cache = new QueryClient();
  const d = {
    queryClient: cache,
    client: createHttpClient({ baseUrl: 'https://api.test', fetcher }),
    sessionScope: 's',
    accommodationId: 'a',
  };
  const history = await cache.fetchQuery(
    staffActivityHistoryQueryOptions(d, {
      ids: ['dispatcher', 'first', 'recipient'],
      range: {},
      snapshotUntil: '2026-01-01T11:00:00Z',
      tasks: [task],
    }),
  );
  expect(history.items.map((item) => [item.id, item.staffId, item.action])).toEqual([
    ['reassigned:recipient', 'recipient', 'task.task.assigned'],
    ['reassigned', 'dispatcher', 'task.task.reassign'],
    ['assigned:recipient', 'first', 'task.task.assigned'],
    ['assigned', 'dispatcher', 'task.task.assign'],
  ]);
  const shift = { startedAt: '2026-01-01T09:15:00Z', expectedEndAt: '2026-01-01T11:00:00Z' };
  expect(await cache.fetchQuery(shiftTaskProgressQueryOptions(d, 'recipient', shift, [task]))).toEqual({
    total: 1,
    completed: 1,
  });
  // The first assignee no longer holds it, so it is not theirs to finish.
  expect(
    await cache.fetchQuery(
      shiftTaskProgressQueryOptions(d, 'first', { ...shift, startedAt: '2026-01-01T08:00:00Z' }, [task]),
    ),
  ).toEqual({ total: 0, completed: 0 });
  cache.clear();
});
