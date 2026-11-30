/** A fresh opaque retry key; no personal data or storage is involved. */
export function createCheckinSubmissionKey(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
