/**
 * 24-hour wall-clock text (`HH:mm`), the only time format shared forms show or emit, whatever the browser locale.
 * A native `<input type="time">` follows the operating system (it may show `08:15 PM`), so `TimeInput` is a text
 * field over these helpers instead.
 */
export type TimeOfDay = `${string}:${string}`;

const pattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Whether [value] is a complete `HH:mm` time from 00:00 to 23:59. */
export function isTimeOfDay(value: unknown): value is TimeOfDay {
  return typeof value === 'string' && pattern.test(value);
}

/**
 * What the field shows while someone types: digits only, a colon inserted after the hour, at most `HH:mm`. An
 * hour can only start with 0–2, so a leading 3–9 is a one-digit hour: `"8"` → `"08"`, `"815"` → `"08:15"`,
 * `"1"` → `"1"`, `"0815"` → `"08:15"`.
 */
export function timeOfDayDraft(text: string): string {
  const typed = text.replace(/\D/g, '');
  const digits = (/^[3-9]/.test(typed) ? `0${typed}` : typed).slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
}

/**
 * The complete time a typed text means, or null when it is not a time. Accepts `H`, `HH`, `HMM`, `HHMM`,
 * `H:mm` and `HH:mm` (`"8"` → `"08:00"`, `"815"` → `"08:15"`, `"20:5"` → null).
 */
export function parseTimeOfDay(text: string): TimeOfDay | null {
  const trimmed = text.trim();
  const separated = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  const digits = /^\d{1,4}$/.test(trimmed) ? trimmed : null;
  let hour: string;
  let minute: string;
  if (separated) [, hour = '', minute = ''] = separated;
  else if (digits && digits.length <= 2) [hour, minute] = [digits, '00'];
  else if (digits) [hour, minute] = [digits.slice(0, digits.length - 2), digits.slice(-2)];
  else return null;
  const value = `${hour.padStart(2, '0')}:${minute}`;
  return isTimeOfDay(value) ? value : null;
}
