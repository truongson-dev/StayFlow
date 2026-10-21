/** Reception comparison is advisory: a changed contact never prohibits check-in. */
export interface ArrivalContact {
  fullName?: string | null;
  phone?: string | null;
}

/** Canonical comparison key only; preserve the person's display phone. Vietnamese +84 and 0 are equivalent. */
export function bookingPhoneKey(value: string | null | undefined): string {
  const text = value?.trim() ?? '';
  if (!/^\+?[\d\s().-]+$/.test(text)) return '';
  const compact = text.replace(/[\s().-]/g, '');
  if (/^\+84\d{9,10}$/.test(compact)) return '0' + compact.slice(3);
  if (/^0084\d{9,10}$/.test(compact)) return '0' + compact.slice(4);
  return compact;
}

const nameKey = (value: string | null | undefined) =>
  value?.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi') ?? '';

/** Compare the expected contact with the declared group, including companions of a group booking. */
export function arrivalContactMatch(
  expected: ArrivalContact,
  declared: readonly ArrivalContact[],
): 'match' | 'mismatch' | 'unknown' {
  const phone = bookingPhoneKey(expected.phone);
  const name = nameKey(expected.fullName);
  if (!phone || !name || declared.length === 0) return 'unknown';
  if (declared.some((person) => bookingPhoneKey(person.phone) === phone && nameKey(person.fullName) === name))
    return 'match';
  return declared.some((person) => bookingPhoneKey(person.phone) && nameKey(person.fullName)) ? 'mismatch' : 'unknown';
}
