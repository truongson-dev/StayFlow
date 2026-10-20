import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { trialCancelBodySchema } from './actions';

/** Cancel dialog fields in visual order. */
export const trialCancelFieldOrder = ['reason', 'note'] as const;
export type TrialCancelField = (typeof trialCancelFieldOrder)[number];

/** The cancel body the dialog sends: a blank description is sent as none. */
function trialCancelBody({ reason, note }: { reason: string; note: string }) {
  return { status: 'CANCELLED', cancelReason: reason, cancelNote: note.trim() || null };
}

/**
 * Why `trialCancelBodySchema` refuses the cancel the dialog sends, by field: a reason is required, OTHER also needs a
 * description, and a description stays within the limit.
 */
export function trialCancelFieldErrors(input: { reason: string; note: string }): FieldErrors<TrialCancelField> {
  return zodFieldErrors(
    trialCancelBodySchema.safeParse(trialCancelBody(input)).error,
    trialCancelFieldOrder,
    {
      reason: { key: 'Chọn lý do hủy.' },
      note: textFieldCopy({ key: 'Nhập mô tả khi chọn Lý do khác.' }),
    },
    (path) => (path[0] === 'cancelReason' ? 'reason' : path[0] === 'cancelNote' ? 'note' : undefined),
  );
}

/** A custom time filter needs both days, the end on or after the start. */
export function trialRangeFieldErrors(range: { start?: string | null; end?: string | null }): FieldErrors<'range'> {
  return !range.start || !range.end || range.start > range.end
    ? { range: { key: 'Chọn ngày bắt đầu và ngày kết thúc; ngày kết thúc từ ngày bắt đầu trở đi.' } }
    : {};
}
