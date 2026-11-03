import { expect, it } from 'vitest';
import { taskCategorySchema, taskStatusSchema } from '@repo/entities/task';
import { translateGuest } from '../../shared/lib';
import { activityLabel, categoryLabel, statusLabel } from './labels';

// Every timeline step a guest can read (REQ-08), plus one this client does not know yet.
const steps = ['created', 'claim', 'assign', 'reassign', 'complete', 'cancel', 'withdraw', 'escalated', 'reminded'];
const actions = [...steps, 'release', 'room_moved', 'future_action'];

it('translates every shared task category, guest status and timeline step the request screens show', () => {
  const keys = [
    ...taskCategorySchema.options.map(categoryLabel),
    ...taskStatusSchema.options.map(statusLabel),
    ...actions.map(activityLabel),
  ];
  for (const key of keys) {
    // Every key is Vietnamese source copy, so a missing catalog entry would come back unchanged.
    expect(translateGuest('en', key), key).not.toBe(key);
    expect(translateGuest('ko', key), key).not.toBe(key);
  }
});

it('names categories as staff do, so guest and hotel talk about the same request', () => {
  expect(categoryLabel('maintenance')).toBe('Bảo trì');
  expect(categoryLabel('supplies')).toBe('Bổ sung vật dụng');
  expect(statusLabel('broadcasted')).toBe('Đang tìm nhân viên');
});

it('tells the guest a reception close, a room move and a return instead of a bare update', () => {
  expect(activityLabel('withdraw')).toBe(statusLabel('cancelled_by_reception'));
  expect(activityLabel('room_moved')).toBe('Yêu cầu chuyển theo phòng mới của bạn');
  expect(activityLabel('release')).toBe('Đang tìm nhân viên khác');
  expect(activityLabel('reassign')).toBe('Đã chuyển cho nhân viên khác');
  expect(activityLabel('future_action')).toBe('Yêu cầu được cập nhật');
});
