import { ApiRequestError } from './http-client';

/**
 * The request field a failed request names in `params.field` (Spring binding and Jackson errors, and the contexts
 * that report one), or undefined. Callers keep only the fields their form shows: the value is a wire string.
 */
export function apiErrorField(error: unknown): string | undefined {
  if (!(error instanceof ApiRequestError) || error.error.kind !== 'http') return undefined;
  const field = error.error.params?.field;
  return typeof field === 'string' && field.trim() ? field : undefined;
}
