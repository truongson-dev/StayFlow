import { appBuildPattern } from '@repo/entities/app-update';
import type { FieldErrors } from '@repo/shared/lib';

/** App update policy fields that can be refused, in visual order. */
export const appUpdateFieldOrder = ['version', 'build'] as const;
export type AppUpdateField = (typeof appUpdateFieldOrder)[number];

/** Problems of an update notice: a dotted numeric version (3 or 4 parts) and the numeric build devices compare. */
export function appUpdateFieldErrors(input: { version: string; build: string }): FieldErrors<AppUpdateField> {
  const errors: FieldErrors<AppUpdateField> = {};
  if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}(?:\.\d{1,6})?$/.test(input.version))
    errors.version = { key: 'Nhập phiên bản dạng số có dấu chấm, ví dụ 0.1.11.' };
  if (!appBuildPattern.test(input.build)) errors.build = { key: 'Nhập mã bản dựng dạng số, ví dụ 3294 hoặc 12.3294.' };
  return errors;
}
