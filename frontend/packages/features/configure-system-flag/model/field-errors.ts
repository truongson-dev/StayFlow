import { zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { systemFlagInputSchema } from './configure';

/**
 * Why `systemFlagInputSchema` refuses the flag: one without a stored or default value (`null`) must be switched on
 * or off before it is saved.
 */
export function systemFlagFieldErrors(enabled: boolean | null): FieldErrors<'enabled'> {
  return zodFieldErrors(systemFlagInputSchema.safeParse({ enabled }).error, ['enabled'], {
    enabled: { key: 'Chọn bật hoặc tắt trước khi lưu.' },
  });
}
