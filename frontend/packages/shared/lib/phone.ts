/**
 * A phone number grouped for reading, as Vietnamese numbers are written: a mobile "0905 123 456", a landline with its
 * area code "0236 3555 068", an international one "+84 905 123 456". Anything else (extensions, letters, short codes,
 * other countries) is returned as typed, so a number is never changed beyond its spacing.
 */
export function formatPhone(text: string): string {
  const trimmed = text.trim();
  if (!/^\+?[\d\s.()-]+$/.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+84') && /^84\d{9}$/.test(digits))
    return `+84 ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  if (trimmed.startsWith('+')) return trimmed;
  // Landlines: 0, a three-digit area code starting with 2, then eight digits.
  if (/^02\d{9}$/.test(digits)) return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
  if (/^0\d{9}$/.test(digits)) return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  return trimmed;
}

/** Whether two phone texts are the same number, whatever their spacing or punctuation. */
export function samePhone(left: string, right: string): boolean {
  return left.replace(/[\s.()-]/g, '') === right.replace(/[\s.()-]/g, '');
}
