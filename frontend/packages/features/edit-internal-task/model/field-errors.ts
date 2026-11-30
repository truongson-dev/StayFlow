import { taskAttachmentInputSchema } from '@repo/entities/task';
import { zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { editInternalTaskSchema } from './input';

/** Editable internal request fields in visual order; `files` is the list of newly added files. */
export const editInternalTaskFieldOrder = ['content', 'files'] as const;
export type EditInternalTaskField = (typeof editInternalTaskFieldOrder)[number];

// The typed content; the task version and the kept attachments come from the opened task, not from typing.
const contentSchema = editInternalTaskSchema.pick({ content: true });

/**
 * Why the save refuses the edit, by field: `editInternalTaskSchema` on the content and `taskAttachmentInputSchema`
 * on each added file.
 */
export function editInternalTaskFieldErrors(input: {
  content: string;
  files: readonly { mediaType: string; size: number }[];
}): FieldErrors<EditInternalTaskField> {
  const errors: FieldErrors<EditInternalTaskField> = zodFieldErrors(
    contentSchema.safeParse({ content: input.content }).error,
    ['content'],
    {
      content: (issue) =>
        issue.code === 'too_big' ? { key: 'Nội dung tối đa 10000 ký tự.' } : { key: 'Nhập nội dung yêu cầu.' },
    },
  );
  if (
    !input.files.every(
      (file) =>
        taskAttachmentInputSchema.safeParse({ purpose: 'request', mediaType: file.mediaType, size: file.size }).success,
    )
  )
    errors.files = { key: 'Chọn ảnh tối đa 10 MB hoặc video tối đa 50 MB.' };
  return errors;
}
