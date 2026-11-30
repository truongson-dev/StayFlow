import { expect, it } from 'vitest';
import { z } from 'zod';
import { MAX_HANDOVER_REASON } from '@repo/entities/task';
import { assignTaskInputSchema } from '../index';
import { taskAssignmentFieldErrors } from './field-errors';

// The shape of `reassignTaskInputSchema`: that slice owns it and a peer slice cannot be imported here.
const reassignTaskInputSchema = z.object({
  staffId: z.string().min(1),
  reason: z.string().trim().min(1).max(MAX_HANDOVER_REASON),
});
const assign = (staffId: string) => taskAssignmentFieldErrors(assignTaskInputSchema.safeParse({ staffId }).error);
const handover = (staffId: string, reason: string) =>
  taskAssignmentFieldErrors(reassignTaskInputSchema.safeParse({ staffId, reason }).error);

it('asks for a staff member, and a reason only for a handover', () => {
  expect(assign('')).toEqual({ staffId: { key: 'Chọn một nhân viên đủ điều kiện để nhận việc.' } });
  expect(assign('s1')).toEqual({});
  expect(Object.keys(handover('', ' '))).toEqual(['staffId', 'reason']);
  expect(handover('s1', ' ').reason).toEqual({ key: 'Nhập lý do chuyển hoặc thu hồi việc.' });
  expect(handover('s1', 'Đổi ca')).toEqual({});
});

it('caps the handover reason at the schema limit', () => {
  expect(handover('s1', 'x'.repeat(MAX_HANDOVER_REASON + 1))).toEqual({
    reason: { key: 'Tối đa {0} ký tự.', values: [MAX_HANDOVER_REASON] },
  });
});

it('never lets a schema refuse the assignment without a field error', () => {
  for (const [staffId, reason] of [
    ['', 'x'],
    ['s1', ''],
    ['s1', 'x'.repeat(MAX_HANDOVER_REASON + 1)],
  ]) {
    const error = reassignTaskInputSchema.safeParse({ staffId, reason }).error;
    expect(error).toBeDefined();
    expect(Object.keys(taskAssignmentFieldErrors(error)).length).toBeGreaterThan(0);
  }
});
