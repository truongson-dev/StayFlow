import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { changeTaskDeferralSchema } from '../change-task-deferral';

/** Deferring or resuming a task asks only for the reason; the duration always has a chosen value. */
export const taskDeferralFieldOrder = ['reason'] as const;
export type TaskDeferralField = (typeof taskDeferralFieldOrder)[number];

// Only the reason is typed: the task version is the one the dialog opened with, the end time is taken on send.
const reasonSchema = changeTaskDeferralSchema.pick({ reason: true });

/** Why `changeTaskDeferralSchema` refuses the typed reason: the change must say why (TASK_REASON_REQUIRED). */
export function taskDeferralFieldErrors(input: { reason: string }): FieldErrors<TaskDeferralField> {
  return zodFieldErrors(reasonSchema.safeParse(input).error, taskDeferralFieldOrder, {
    reason: textFieldCopy({ key: 'Nhập lý do trước khi xác nhận.' }),
  });
}
