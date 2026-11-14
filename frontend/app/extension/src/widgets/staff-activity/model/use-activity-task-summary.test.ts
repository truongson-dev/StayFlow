import { beforeEach, expect, it, vi } from 'vitest';
import type { CreateTaskDependencies } from '@repo/features/create-task';

const state = vi.hoisted(() => ({
  tasks: { isError: false, isPending: false, data: undefined as unknown, error: null as unknown, refetch: vi.fn() },
  rooms: [] as { isError: boolean; isLoading: boolean; data: unknown; error: unknown; refetch(): void }[],
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQueries: () => state.rooms,
}));
vi.mock('./use-activity-tasks', () => ({ useActivityTasks: () => state.tasks }));
// The root runner has no `@/` alias; the slice index stands in for it.
vi.mock('@/shared/lib', async () => import('../../../shared/lib'));

import { useActivityTaskSummary } from './use-activity-task-summary';

const d = { sessionScope: 's', accommodationId: 'a' } as unknown as CreateTaskDependencies;
const task = { id: 't', status: 'claimed', ownerStaffId: 'staff', roomId: 'room', updatedAt: '2026-10-05T00:00:00Z' };
const failure = new Error('refresh failed');

beforeEach(() => {
  state.rooms = [{ isError: false, isLoading: false, data: { code: '101' }, error: null, refetch: vi.fn() }];
});

it('keeps the summary and asks for no status line when a refresh fails over loaded tasks (R7-console-02)', () => {
  state.tasks = { isError: true, isPending: false, data: [task], error: failure, refetch: vi.fn() };
  const summary = useActivityTaskSummary(d, 'staff', {}, true, true);
  expect(summary.error).toBe(failure);
  expect(summary.available).toBe(true);
  expect(summary.loaded).toBe(true);
  expect(summary.roomCodes).toEqual(['101']);
});

it('asks for the status line when the first load fails', () => {
  state.tasks = { isError: true, isPending: false, data: undefined, error: failure, refetch: vi.fn() };
  const summary = useActivityTaskSummary(d, 'staff', {}, true, true);
  expect(summary.available).toBe(false);
  expect(summary.loaded).toBe(false);
});
