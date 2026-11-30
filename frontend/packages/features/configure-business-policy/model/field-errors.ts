import { businessPolicyValueSchemas, type BusinessPolicyKey } from '@repo/entities/configuration';
import type { Message } from '@repo/shared/i18n';
import { zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import type { ZodError } from 'zod';

type Issue = ZodError['issues'][number];

/** Cross-field rules of the policies, worded on the field the backend rule names. */
const ruleCopy: Readonly<Record<string, Message>> = {
  escalationMinutes: { key: 'Báo quá hạn phải sau thời điểm nhắc xử lý. Nhập số phút lớn hơn.' },
  end: { key: 'Giờ trả phòng qua đêm phải sớm hơn giờ bắt đầu nhận qua đêm (vì là giờ của hôm sau).' },
  fullDayAfterHours: { key: 'Mốc tính cả ngày phải sau mốc tính nửa ngày. Nhập số giờ lớn hơn.' },
  extensionRequiredAfterHours: { key: 'Mốc bắt buộc gia hạn không được trước mốc tính cả ngày.' },
  sellerEmail: { key: 'Nhập email hợp lệ, ví dụ ketoan@khachsan.vn.' },
};
/** Fields written in a fixed pattern. */
const formatCopy: Readonly<Record<string, Message>> = {
  businessDayClosesAt: { key: 'Nhập giờ buổi sáng từ 00:00 đến 11:59.' },
  sellerTaxCode: { key: 'Mã số thuế chỉ gồm chữ số và dấu gạch ngang.' },
  sellerPhone: { key: 'Số điện thoại chỉ gồm chữ số, dấu cách và các ký tự + ( ) . -' },
};
const clockCopy: Message = { key: 'Nhập giờ theo định dạng 24 giờ, ví dụ 14:00.' };
const fallback: Message = { key: 'Giá trị chưa hợp lệ, kiểm tra lại ô này.' };

function issueCopy(field: string, issue: Issue): Message {
  if (issue.code === 'custom') return ruleCopy[field] ?? fallback;
  if (issue.code === 'invalid_format') return formatCopy[field] ?? clockCopy;
  if (issue.code === 'invalid_type') return { key: 'Nhập một số nguyên.' };
  if (issue.code === 'too_small') return { key: 'Nhập số không nhỏ hơn {0}.', values: [Number(issue.minimum)] };
  if (issue.code === 'too_big')
    return issue.origin === 'string'
      ? { key: 'Tối đa {0} ký tự.', values: [Number(issue.maximum)] }
      : { key: 'Nhập số không lớn hơn {0}.', values: [Number(issue.maximum)] };
  if (issue.code === 'invalid_value') return { key: 'Chọn một giá trị trong danh sách.' };
  return fallback;
}

/**
 * Why the policy's schema refuses its value as it is sent (`raw`, built from the form), on the field each rule
 * names. `fields` are the section's form fields in visual order: a refusal on a value the form does not show lands
 * on the first one, so a refused value is never saved silently.
 */
export function businessPolicyFieldErrors(
  key: BusinessPolicyKey,
  raw: Record<string, unknown>,
  fields: readonly string[],
): FieldErrors<string> {
  const copy: Record<string, (issue: Issue) => Message> = {};
  for (const field of fields) copy[field] = (issue) => (issue.path[0] === field ? issueCopy(field, issue) : fallback);
  return zodFieldErrors(businessPolicyValueSchemas[key].safeParse(raw).error, fields, copy, (path) => {
    const field = path[0];
    return fields.find((name) => name === field) ?? fields[0];
  });
}

const slaFields = ['reminderMinutes', 'escalationMinutes'] as const;
export type TaskSlaField = (typeof slaFields)[number];

/** `task.sla` wording on this form's labels: whole minutes above zero, the hand-over to the desk after the reminder. */
const slaCopy = (field: TaskSlaField) => (issue: Issue) => {
  if (issue.code === 'too_small') return { key: 'Nhập số phút lớn hơn 0.' };
  if (issue.code === 'custom')
    return { key: 'Thời gian chuyển lễ tân phải sau thời gian nhắc nhận việc. Nhập số phút lớn hơn.' };
  return issueCopy(field, issue);
};

/**
 * Problems of the task SLA minutes as typed: each one written in digits only (text the schema never sees), then
 * the refusals of the `task.sla` schema.
 */
export function taskSlaFieldErrors(reminder: string, escalation: string): FieldErrors<TaskSlaField> {
  const typed = { reminderMinutes: reminder, escalationMinutes: escalation };
  const errors = zodFieldErrors(
    businessPolicyValueSchemas['task.sla'].safeParse({
      reminderMinutes: Number(reminder),
      escalationMinutes: Number(escalation),
    }).error,
    slaFields,
    { reminderMinutes: slaCopy('reminderMinutes'), escalationMinutes: slaCopy('escalationMinutes') },
  );
  for (const field of slaFields)
    if (!/^\d+$/.test(typed[field])) errors[field] = { key: 'Nhập số phút bằng chữ số, ví dụ 15.' };
  return errors;
}
