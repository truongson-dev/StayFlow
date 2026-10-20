/** The values the backend attaches to an error code (`error.params`), such as a limit or a retry delay. */
export type ApiErrorParams = Readonly<Record<string, string | number | boolean>>;

/** A param that is a number above zero, else null. A zero or missing value carries no slot. */
export const positiveNumber = (value: unknown) => (typeof value === 'number' && value > 0 ? value : null);

/** A param that is a text with something in it, else null. */
export const nonBlankText = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);

/** A param that is a clock time `HH:mm`, else null. */
export const clockTime = (value: unknown) => (typeof value === 'string' && /^\d{2}:\d{2}$/.test(value) ? value : null);

/** A byte count as megabytes, with one decimal only when needed. */
export const toMegabytes = (bytes: number) => Math.round((bytes / (1024 * 1024)) * 10) / 10;

/** The upload size limit in megabytes when the backend sends `maxBytes`, else null. */
export function uploadLimitMegabytes(params: ApiErrorParams): number | null {
  const bytes = positiveNumber(params.maxBytes);
  return bytes === null ? null : toMegabytes(bytes);
}

/** The seconds to wait before asking again when the backend sends `retryAfterSeconds`, else null. */
export function retryAfterSeconds(params: ApiErrorParams): number | null {
  return positiveNumber(params.retryAfterSeconds);
}

/** The accepted password length when the backend sends both `min` and `max`, else null. */
export function passwordLengthRange(params: ApiErrorParams): { min: number; max: number } | null {
  const min = positiveNumber(params.min);
  const max = positiveNumber(params.max);
  return min !== null && max !== null ? { min, max } : null;
}
