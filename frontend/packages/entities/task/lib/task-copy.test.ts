import { describe, expect, it } from 'vitest';
import { taskCategorySchema, taskStatusSchema } from '../model/task.schema';
import {
  guestTaskActivityLabel,
  guestTaskStatusLabels,
  taskActivityLabel,
  taskCategoryLabels,
  taskStatusLabels,
  taskStatusLabel,
  taskTitleLabel,
  taskStatusTones,
} from './task-copy';

const step = (action: string, details: Record<string, string> = {}) => ({ action, details });
const unknown = { key: 'Cập nhật công việc' };

describe('task copy', () => {
  it('names every status and category once, with distinct status labels', () => {
    expect(Object.keys(taskStatusLabels).sort()).toEqual([...taskStatusSchema.options].sort());
    expect(Object.keys(taskCategoryLabels).sort()).toEqual([...taskCategorySchema.options].sort());
    const keys = Object.values(taskStatusLabels).map((label) => label.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('colours waiting, handled, done and withdrawn tasks apart, a force-assigned task as being handled', () => {
    expect(Object.keys(taskStatusTones).sort()).toEqual([...taskStatusSchema.options].sort());
    expect(taskStatusTones.broadcasted).toBe('pending');
    expect(taskStatusTones.claimed).toBe('active');
    expect(taskStatusTones.force_assigned).toBe('active');
    expect(taskStatusTones.completed).toBe('success');
    expect(taskStatusTones.cancelled_by_guest).toBe('neutral');
    expect(new Set(Object.values(taskStatusTones)).size).toBe(4);
  });

  it('gives guests their own distinct status for every task status, ending the same way staff read it', () => {
    expect(Object.keys(guestTaskStatusLabels).sort()).toEqual([...taskStatusSchema.options].sort());
    const keys = Object.values(guestTaskStatusLabels).map((label) => label.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(guestTaskStatusLabels.completed).toEqual(taskStatusLabels.completed);
    expect(guestTaskStatusLabels.cancelled_by_reception).toEqual(taskStatusLabels.cancelled_by_reception);
  });

  it('labels every timeline action, including reception withdrawing a task', () => {
    const actions = ['created', 'edited', 'claim', 'assign', 'reassign', 'complete', 'cancel', 'withdraw'];
    for (const action of [...actions, 'escalated', 'reminded', 'release'])
      expect(taskActivityLabel(step(action))).not.toEqual(unknown);
    expect(taskActivityLabel(step('withdraw'))).toEqual({ key: 'Lễ tân đã hủy' });
  });

  it('names who released a task and never shows an unknown action code', () => {
    expect(taskActivityLabel(step('release', { trigger: 'shift_ended' }))).toEqual({ key: 'Hết ca, việc tự trả về' });
    expect(taskActivityLabel(step('release', { trigger: 'access_revoked' }))).toEqual({
      key: 'Mất quyền xử lý, việc tự trả về',
    });
    expect(taskActivityLabel(step('release', { trigger: 'dispatcher' }))).toEqual({ key: 'Lễ tân thu hồi việc' });
    expect(taskActivityLabel(step('future_action'))).toEqual(unknown);
    expect(taskActivityLabel(step('constructor'))).toEqual(unknown);
  });

  it('gives guests their own words for every step of a request, never staff terms', () => {
    const actions = ['created', 'claim', 'assign', 'reassign', 'complete', 'cancel', 'withdraw', 'escalated'];
    const steps = [...actions, 'reminded', 'release', 'room_moved'];
    const guestUnknown = { key: 'Yêu cầu được cập nhật' };
    for (const action of steps) {
      expect(guestTaskActivityLabel(step(action)), action).not.toEqual(guestUnknown);
      expect(taskActivityLabel(step(action)), action).not.toEqual(unknown);
    }
    // A reception close reads as its badge, and a return or hand-over never says who or why.
    expect(guestTaskActivityLabel(step('withdraw'))).toEqual(guestTaskStatusLabels.cancelled_by_reception);
    expect(guestTaskActivityLabel(step('release'))).toEqual({ key: 'Đang tìm nhân viên khác' });
    expect(guestTaskActivityLabel(step('reassign'))).not.toEqual(taskActivityLabel(step('reassign')));
    expect(guestTaskActivityLabel(step('future_action'))).toEqual(guestUnknown);
    expect(guestTaskActivityLabel(step('constructor'))).toEqual(guestUnknown);
  });

  it('names the check-out inspection as an inspection, not a cleaning', () => {
    expect(taskTitleLabel({ category: 'house-keeping', origin: 'checkout_inspection' })).toEqual({
      key: 'Kiểm tra trả phòng',
    });
    expect(taskTitleLabel({ category: 'house-keeping', origin: 'manual' })).toEqual(
      taskCategoryLabels['house-keeping'],
    );
  });
});

it('explains inspection decisions without calling a failed check an approval or receptionist cancellation', () => {
  expect(taskStatusLabel({ origin: 'housekeeping_inspection', status: 'cancelled_by_reception' })).toEqual({
    key: 'Đã dừng kiểm tra',
  });
  expect(taskActivityLabel(step('inspection_requested'))).toEqual({ key: 'Đã yêu cầu kiểm tra sau dọn' });
  expect(taskActivityLabel(step('inspection_rejected'))).toEqual({ key: 'Kiểm tra chưa đạt, đã yêu cầu dọn lại' });
  expect(taskStatusLabel({ origin: 'manual', status: 'cancelled_by_reception' })).toEqual(
    taskStatusLabels.cancelled_by_reception,
  );
});
