import { zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import { createTaskInputSchema, type CreateTaskInput } from './create-task-input';

/** The draft as the form holds it: no category picked yet is null. */
export type CreateTaskDraft = Omit<CreateTaskInput, 'category'> & { category: CreateTaskInput['category'] | null };

/** Internal task fields in visual order; `files` is the attachment list. */
export const createTaskFieldOrder = ['category', 'roomId', 'content', 'files'] as const;
export type CreateTaskField = (typeof createTaskFieldOrder)[number];

const copy: FieldErrorCopy<Exclude<CreateTaskField, 'files'>> = {
  category: { key: 'Chọn nhóm công việc.' },
  roomId: { key: 'Chọn lại phòng hoặc chọn không gắn phòng.' },
  content: (issue) =>
    issue.code === 'too_big' ? { key: 'Mô tả tối đa 10000 ký tự.' } : { key: 'Nhập mô tả công việc cần thực hiện.' },
};

/**
 * Problems of an internal task draft. `filesValid` says whether every attachment passes the upload rules, which the
 * attachment feature owns.
 */
export function createTaskFieldErrors(input: CreateTaskDraft, filesValid: boolean): FieldErrors<CreateTaskField> {
  const errors: FieldErrors<CreateTaskField> = zodFieldErrors(
    createTaskInputSchema.safeParse(input).error,
    ['category', 'roomId', 'content'],
    copy,
  );
  if (!filesValid)
    errors.files = { key: 'Chọn ảnh JPEG, PNG, WebP tối đa 10 MB hoặc video MP4, WebM, MOV tối đa 50 MB.' };
  return errors;
}
