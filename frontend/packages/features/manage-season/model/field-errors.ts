import type { FieldErrors } from '@repo/shared/lib';
import { seasonInputSchema, type SeasonInput } from './input';

/**
 * Season editor fields that can be refused, in visual order: `dates` is the one range picker for `fromDate` and
 * `toDate`. The price change is a stepper held inside its allowed range.
 */
export const seasonFieldOrder = ['name', 'roomTypeId', 'dates'] as const;
export type SeasonField = (typeof seasonFieldOrder)[number];

/** Problems of a season draft, worded per field (Zod's own messages are never shown). */
export function seasonFieldErrors(input: SeasonInput): FieldErrors<SeasonField> {
  const errors: FieldErrors<SeasonField> = {};
  for (const issue of seasonInputSchema.safeParse(input).error?.issues ?? []) {
    const path = issue.path[0];
    if (path === 'name') errors.name ??= { key: 'Tên cần từ 2 đến 120 ký tự.' };
    else if (path === 'roomTypeId') errors.roomTypeId ??= { key: 'Chọn hạng phòng áp dụng.' };
    else if (path === 'fromDate' || (path === 'toDate' && issue.code !== 'custom'))
      errors.dates ??= { key: 'Chọn ngày bắt đầu và ngày kết thúc của giá mùa.' };
    else if (path === 'toDate') errors.dates ??= { key: 'Ngày kết thúc không được trước ngày bắt đầu.' };
  }
  return errors;
}
