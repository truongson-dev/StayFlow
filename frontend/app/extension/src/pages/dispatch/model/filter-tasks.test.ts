import { expect, it } from 'vitest';
import { taskStatusSchema } from '@repo/entities/task';
import {
  defaultTaskFilters,
  dispatchTaskFilters,
  isDefaultTaskView,
  taskCreationRange,
  todayTaskFilters,
  todayTaskSummary,
} from './filter-tasks';

it.each(taskStatusSchema.options)('maps %s and source into server predicates', (status) => {
  expect(dispatchTaskFilters({ ...defaultTaskFilters, filter: 'guest', status }, '  towels  ')).toEqual({
    source: 'guest',
    status,
    search: 'towels',
  });
});
it('lists open tasks by default and omits all and empty search so automatic tasks stay listed (R5-26)', () => {
  expect(dispatchTaskFilters(defaultTaskFilters, '  ')).toEqual({ status: 'open' });
  expect(dispatchTaskFilters({ ...defaultTaskFilters, status: 'all' }, '  ')).toEqual({});
  expect(dispatchTaskFilters({ ...defaultTaskFilters, status: 'all', filter: 'internal' }, '')).toEqual({
    source: 'internal',
  });
});
it('maps inclusive local calendar days to an exclusive next-midnight upper bound', () => {
  expect(taskCreationRange('2026-09-07', '2026-09-07')).toEqual({
    createdFrom: new Date(2026, 8, 7).toISOString(),
    createdUntil: new Date(2026, 8, 8).toISOString(),
  });
  expect(taskCreationRange('2026-12-31', '2026-12-31')?.createdUntil).toBe(new Date(2027, 0, 1).toISOString());
  expect(taskCreationRange('2026-09-07', '')).toEqual({ createdFrom: new Date(2026, 8, 7).toISOString() });
  expect(taskCreationRange('', '2026-09-07')).toEqual({ createdUntil: new Date(2026, 8, 8).toISOString() });
  expect(taskCreationRange('', '')).toEqual({});
});
it('rejects reversed dates malformed values and calendar overflow', () => {
  expect(taskCreationRange('2026-09-08', '2026-09-07')).toBeUndefined();
  expect(taskCreationRange('2026-02-30', '')).toBeUndefined();
  expect(taskCreationRange('', 'invalid')).toBeUndefined();
  expect(taskCreationRange('2024-02-29', '2024-02-29')).toBeDefined();
});

it('tells the opening view apart and links a quiet desk to every task of today (R6-web-19)', () => {
  expect(isDefaultTaskView(defaultTaskFilters, '  ')).toBe(true);
  expect(isDefaultTaskView(defaultTaskFilters, 'towels')).toBe(false);
  expect(isDefaultTaskView({ ...defaultTaskFilters, status: 'all' }, '')).toBe(false);
  expect(isDefaultTaskView({ ...defaultTaskFilters, taskFrom: '2026-10-05' }, '')).toBe(false);
  const today = todayTaskFilters('2026-10-05');
  expect(isDefaultTaskView(today, '')).toBe(false);
  expect(dispatchTaskFilters(today, '')).toEqual(taskCreationRange('2026-10-05', '2026-10-05'));
  expect(
    todayTaskSummary([
      { status: 'completed' },
      { status: 'completed' },
      { status: 'cancelled_by_guest' },
      { status: 'cancelled_by_reception' },
      { status: 'claimed' },
    ]),
  ).toEqual({ created: 5, completed: 2, cancelled: 2 });
});

it('combines multiple statuses with source and dates for the server before pagination', () => {
  const result = dispatchTaskFilters(
    {
      ...defaultTaskFilters,
      filter: 'guest',
      status: ['completed', 'broadcasted'],
      taskFrom: '2026-10-13',
      taskUntil: '2026-10-13',
    },
    ' towels ',
  );
  expect(result.statuses).toEqual(['broadcasted', 'completed']);
  expect(result.status).toBeUndefined();
  expect(result.source).toBe('guest');
  expect(result.search).toBe('towels');
  expect(result.createdFrom).toBeTruthy();
  expect(result.createdUntil).toBeTruthy();
});
