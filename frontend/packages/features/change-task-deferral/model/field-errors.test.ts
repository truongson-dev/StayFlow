import { expect, it } from 'vitest';
import { MAX_HANDOVER_REASON } from '@repo/entities/task';
import { changeTaskDeferralSchema } from '../change-task-deferral';
import { taskDeferralFieldErrors } from './field-errors';

it('asks for a reason before a deferral changes', () => {
  expect(taskDeferralFieldErrors({ reason: ' ' })).toEqual({ reason: { key: 'Nhập lý do trước khi xác nhận.' } });
  expect(taskDeferralFieldErrors({ reason: 'Khách đang ngủ' })).toEqual({});
});

it('caps the reason at the schema limit', () => {
  expect(taskDeferralFieldErrors({ reason: 'x'.repeat(MAX_HANDOVER_REASON + 1) })).toEqual({
    reason: { key: 'Tối đa {0} ký tự.', values: [MAX_HANDOVER_REASON] },
  });
});

it('never lets the schema refuse the typed reason without a field error', () => {
  for (const reason of ['', '  ', 'x'.repeat(MAX_HANDOVER_REASON + 1)]) {
    const input = { id: 't1', until: null, expectedUpdatedAt: '2026-10-29T04:00:00Z', reason };
    expect(changeTaskDeferralSchema.safeParse(input).success).toBe(false);
    expect(Object.keys(taskDeferralFieldErrors({ reason }))).toEqual(['reason']);
  }
});
