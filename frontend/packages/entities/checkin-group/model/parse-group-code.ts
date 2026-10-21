/**
 * A group code typed at the desk or read from the guest's pre-check-in QR, which carries
 * `{"accommodationId","code"}`. A QR of another accommodation is refused rather than looked up here.
 */
export function parseCheckinGroupCode(
  text: string,
  accommodationId: string,
): { code: string } | { problem: 'empty' | 'other-accommodation' | 'unreadable' } {
  const value = text.trim();
  if (!value) return { problem: 'empty' };
  if (!value.startsWith('{'))
    return /^[A-Z0-9]{6}$/i.test(value) ? { code: value.toUpperCase() } : { problem: 'unreadable' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return { problem: 'unreadable' };
  }
  const record = parsed as { accommodationId?: unknown; code?: unknown } | null;
  if (!record || typeof record.code !== 'string' || !record.code.trim()) return { problem: 'unreadable' };
  if (record.accommodationId !== undefined && record.accommodationId !== accommodationId)
    return { problem: 'other-accommodation' };
  const code = record.code.trim().toUpperCase();
  return /^[A-Z0-9]{6}$/.test(code) ? { code } : { problem: 'unreadable' };
}
