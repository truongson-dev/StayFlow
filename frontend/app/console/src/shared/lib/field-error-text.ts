import type { Message } from '@repo/shared/i18n';
import { requestError } from './request-error';

/**
 * A refused request shown on the field the feature mapped it to (`field`), worded by the Console error copy; null
 * when the failure names no field and stays a form-level toast.
 */
export function serverFieldError<Field extends string>(
  error: unknown,
  field: Field | undefined,
  message: (value: Message) => string,
): { field: Field; message: string } | null {
  return error && field ? { field, message: message(requestError(error)) } : null;
}
