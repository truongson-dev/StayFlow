import { describe, expect, it } from 'vitest';
import {
  dashboardAttentionFromSearch,
  taskAttentionPage,
  taskAttentionPath,
  taskListPresetFromSearch,
} from './dashboard-attention-navigation';

const read = (path: string, attention: string, hotel = 'hotel/a', current = 'hotel/a') =>
  dashboardAttentionFromSearch(path, new URLSearchParams({ attention, accommodationId: hotel }), current);

describe('hotel-scoped dashboard presets', () => {
  it('parses direct links and refreshed URLs without requiring navigation state', () => {
    expect(read('/hotel/bookings', 'reserved')).toEqual({ kind: 'booking', state: 'RESERVED' });
    expect(read('/hotel/bookings', 'arriving')).toEqual({ kind: 'booking', state: 'ARRIVING' });
    expect(read('/hotel/finance/debts', 'unsettled')).toEqual({ kind: 'debt' });
    const params = new URLSearchParams({ attention: 'low-stock', accommodationId: 'hotel/a', date: '2026-11-11' });
    expect(dashboardAttentionFromSearch('/hotel/inventory', params, 'hotel/a')).toEqual({
      kind: 'stock',
      date: '2026-11-11',
    });
  });

  it('does not carry presets to another hotel or another screen', () => {
    expect(read('/hotel/bookings', 'reserved', 'hotel/a', 'hotel/b')).toBeUndefined();
    expect(read('/hotel/finance', 'reserved')).toBeUndefined();
    expect(read('/hotel/bookings/a-booking', 'arriving')).toBeUndefined();
    expect(read('/hotel/bookings', 'unsettled')).toBeUndefined();
    expect(read('/hotel/bookings', 'unknown')).toBeUndefined();
  });

  it('leaves ordinary visits alone and fails closed for ambiguous or unscoped links', () => {
    expect(dashboardAttentionFromSearch('/hotel/bookings', null, 'hotel/a')).toBeUndefined();
    for (const query of [
      'attention=reserved',
      'accommodationId=hotel%2Fa',
      'attention=reserved&attention=arriving&accommodationId=hotel%2Fa',
      'attention=reserved&accommodationId=hotel%2Fa&accommodationId=hotel%2Fb',
    ])
      expect(dashboardAttentionFromSearch('/hotel/bookings', new URLSearchParams(query), 'hotel/a')).toBeUndefined();
  });

  it('preserves stale or missing stock dates for the destination limitation instead of defaulting to today', () => {
    expect(read('/hotel/inventory', 'low-stock')).toEqual({ kind: 'stock', date: '' });
    expect(
      dashboardAttentionFromSearch(
        '/hotel/inventory',
        new URLSearchParams('attention=low-stock&accommodationId=hotel%2Fa&date=2020-01-01'),
        'hotel/a',
      ),
    ).toEqual({ kind: 'stock', date: '2020-01-01' });
  });
});

it('keeps task categories, pages and selected records addressable without carrying a foreign hotel preset', () => {
  expect(read('/hotel/tasks', 'housekeeping-open')).toEqual({ kind: 'task', category: 'house-keeping' });
  expect(read('/hotel/tasks', 'maintenance-open')).toEqual({ kind: 'task', category: 'maintenance' });
  expect(read('/hotel/tasks', 'maintenance-open', 'other')).toBeUndefined();
  expect(taskAttentionPath('hotel/a', { category: 'maintenance', status: 'open' }, 2, 'task/b')).toBe(
    '/hotel/tasks?accommodationId=hotel%2Fa&category=maintenance&status=open&page=2&taskId=task%2Fb',
  );
  const native = new URLSearchParams('accommodationId=hotel%2Fa&category=house-keeping&status=open');
  expect(taskListPresetFromSearch(native, 'hotel/a')).toEqual({ category: 'house-keeping', status: 'open' });
  expect(dashboardAttentionFromSearch('/hotel/tasks', native, 'hotel/a')).toEqual({
    kind: 'task',
    category: 'house-keeping',
  });
  expect(taskListPresetFromSearch(native, 'hotel/b')).toEqual({ status: 'open' });
  expect(
    taskListPresetFromSearch(new URLSearchParams('accommodationId=hotel%2Fa&status=completed'), 'hotel/a'),
  ).toEqual({ status: 'completed' });
  expect(taskListPresetFromSearch(new URLSearchParams('accommodationId=hotel%2Fa&status=history'), 'hotel/a')).toEqual({
    status: 'history',
  });
  for (const page of ['-1', '100001', 'NaN', '1&page=2'])
    expect(taskAttentionPage(new URLSearchParams('page=' + page))).toBe(0);
  expect(taskAttentionPage(new URLSearchParams('page=2'))).toBe(2);
});

it('round-trips every task filter through a bookmarkable URL', () => {
  const filters = {
    status: 'history' as const,
    category: 'house-keeping' as const,
    search: 'khăn tắm',
    source: 'system' as const,
    ownerStaffId: 'staff/a',
    roomId: 'room/b',
    createdFrom: '2026-11-01',
    createdUntil: '2026-11-17',
    overdue: true,
  };
  const path = taskAttentionPath('hotel/a', filters, 3, 'task/c');
  const params = new URLSearchParams(path.slice(path.indexOf('?') + 1));
  expect(taskListPresetFromSearch(params, 'hotel/a')).toEqual(filters);
  expect(taskAttentionPage(params)).toBe(3);
  expect(params.get('taskId')).toBe('task/c');
});

it('drops incomplete or reversed task date ranges instead of applying a hidden half-filter', () => {
  expect(
    taskListPresetFromSearch(
      new URLSearchParams('accommodationId=hotel%2Fa&from=2026-11-17&until=2026-11-01'),
      'hotel/a',
    ),
  ).toEqual({ status: 'open' });
  expect(taskListPresetFromSearch(new URLSearchParams('accommodationId=hotel%2Fa&from=2026-11-01'), 'hotel/a')).toEqual(
    { status: 'open' },
  );
});
it('pins a historical low-stock report to its exact date and never defaults malformed dates to today', () => {
  for (const [date, expected] of [
    ['2026-10-01', '2026-10-01'],
    ['2026-02-30', ''],
    ['', ''],
  ]) {
    expect(
      dashboardAttentionFromSearch(
        '/hotel/reports',
        new URLSearchParams({ accommodationId: 'hotel/a', attention: 'low-stock', date: date! }),
        'hotel/a',
      ),
    ).toEqual({ kind: 'stock-report', date: expected });
  }
});
