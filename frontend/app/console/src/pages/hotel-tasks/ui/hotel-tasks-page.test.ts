import { describe, expect, it } from 'vitest';
import {
  searchDraftAfterUrlChange,
  taskEmptyStateKey,
  taskIsOverdue,
  taskListSort,
  taskOverdueApplies,
  taskSource,
  taskStatusFilters,
  taskStatusOptions,
  taskStatusTab,
} from '../model/task-list-view';

describe('hotel task list presentation', () => {
  it.each([
    ['open', 'Không có công việc đang mở.'],
    ['history', 'Chưa có công việc đã hoàn thành hoặc bị hủy.'],
    ['all', 'Chưa có công việc nào.'],
  ] as const)('uses the empty message for the %s tab', (status, expected) => {
    expect(taskEmptyStateKey(status, false)).toBe(expected);
  });

  it.each(['open', 'history', 'all', 'completed'] as const)('uses the filtered empty message for %s', (status) => {
    expect(taskEmptyStateKey(status, true)).toBe('Không tìm thấy công việc phù hợp với bộ lọc.');
  });

  it('explains an empty later page instead of claiming the list is empty', () => {
    expect(taskEmptyStateKey('open', false, 2)).toBe('Trang này không còn công việc.');
    expect(taskEmptyStateKey('history', true, 1)).toBe('Trang này không còn công việc.');
    expect(taskEmptyStateKey('open', false, 0)).toBe('Không có công việc đang mở.');
  });

  it('offers overdue only where open work can match it', () => {
    expect(taskOverdueApplies('open')).toBe(true);
    expect(taskOverdueApplies('all')).toBe(true);
    expect(taskOverdueApplies('claimed')).toBe(true);
    expect(taskOverdueApplies('history')).toBe(false);
    expect(taskOverdueApplies('completed')).toBe(false);
    expect(taskOverdueApplies('cancelled_by_reception')).toBe(false);
  });

  it('never shows deferred or closed work as overdue', () => {
    const now = Date.parse('2026-11-18T10:00:00Z');
    const late = { status: 'claimed', processingDeadlineAt: '2026-11-18T09:00:00Z', deferredUntil: null } as const;
    expect(taskIsOverdue(late, now)).toBe(true);
    expect(taskIsOverdue({ ...late, processingDeadlineAt: '2026-11-18T11:00:00Z' }, now)).toBe(false);
    expect(taskIsOverdue({ ...late, deferredUntil: '2026-11-18T12:00:00Z' }, now)).toBe(false);
    expect(taskIsOverdue({ ...late, status: 'completed' }, now)).toBe(false);
    expect(taskIsOverdue({ ...late, processingDeadlineAt: null }, now)).toBe(false);
  });

  it('attributes work like the reception extension and the API source filter', () => {
    expect(taskSource({ reservationId: 'r', createdByStaffId: null, origin: 'manual' })).toBe('guest');
    expect(taskSource({ reservationId: null, createdByStaffId: 's', origin: 'manual' })).toBe('internal');
    expect(taskSource({ reservationId: 'r', createdByStaffId: 's', origin: 'housekeeping_inspection' })).toBe(
      'internal',
    );
    expect(taskSource({ reservationId: null, createdByStaffId: 's', origin: 'housekeeping_rework' })).toBe('internal');
    expect(taskSource({ reservationId: 'r', createdByStaffId: null, origin: 'checkout_finalized' })).toBe('system');
    expect(taskSource({ reservationId: null, createdByStaffId: null, origin: 'room_status_changed' })).toBe('system');
  });

  it('keeps typing over the echo of its own search and follows every other URL change', () => {
    expect(searchDraftAfterUrlChange('ho', 'h', 'h')).toBe('ho');
    expect(searchDraftAfterUrlChange('house', 'room', 'h')).toBe('room');
    expect(searchDraftAfterUrlChange('house', '', undefined)).toBe('');
  });

  it('limits exact status choices to the active tab', () => {
    expect(taskStatusOptions('open')).toEqual(['broadcasted', 'escalated_to_reception', 'claimed', 'force_assigned']);
    expect(taskStatusOptions('history')).toEqual(['completed', 'cancelled_by_guest', 'cancelled_by_reception']);
    expect(taskStatusOptions('all')).toHaveLength(7);
  });

  it('keeps an exact status inside its matching tab', () => {
    expect(taskStatusTab('claimed')).toBe('open');
    expect(taskStatusTab('completed')).toBe('history');
    expect(taskStatusTab('all')).toBe('all');
  });

  it('sends the matching status contract to the API', () => {
    expect(taskStatusFilters('open')).toEqual({ status: 'open' });
    expect(taskStatusFilters('history')).toEqual({
      statuses: ['completed', 'cancelled_by_guest', 'cancelled_by_reception'],
    });
    expect(taskStatusFilters('all')).toEqual({});
  });

  it('sorts only closed work by its terminal update', () => {
    expect(taskListSort('history')).toBe('updated_desc');
    expect(taskListSort('completed')).toBe('updated_desc');
    expect(taskListSort('open')).toBe('created_desc');
    expect(taskListSort('all')).toBe('created_desc');
  });
});
