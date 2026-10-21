import type { ZodError } from 'zod';
import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';

/** Assigning or handing over a task: the staff list, then the reason a handover needs. */
export const taskAssignmentFieldOrder = ['staffId', 'reason'] as const;
export type TaskAssignmentField = (typeof taskAssignmentFieldOrder)[number];

/**
 * Why the assignment is refused, by field: `error` is the refusal of `assignTaskInputSchema` (a first holder) or of
 * the reassign schema (a handover, which must say why: TASK_REASON_REQUIRED) for the chosen eligible staff member,
 * empty when none is chosen or the list has nobody.
 */
export function taskAssignmentFieldErrors(error: ZodError | null | undefined): FieldErrors<TaskAssignmentField> {
  return zodFieldErrors(error, taskAssignmentFieldOrder, {
    staffId: { key: 'Chọn một nhân viên đủ điều kiện để nhận việc.' },
    reason: textFieldCopy({ key: 'Nhập lý do chuyển hoặc thu hồi việc.' }),
  });
}
