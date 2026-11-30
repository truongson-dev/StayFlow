const saltKey = 'stayflow:push-prompt-salt';
const decisionsKey = 'stayflow:push-prompt-decisions';
const memory = new Map<string, number>();
const cooldown = 24 * 60 * 60 * 1000;

/** Salted technical scope only: no stay identifier, credential or personal content is persisted. */
export async function guestPushPreferenceScope(accommodationId: string, reservationId: string) {
  let salt: string;
  try {
    salt = localStorage.getItem(saltKey) ?? crypto.randomUUID();
    localStorage.setItem(saltKey, salt);
  } catch {
    salt = 'memory-only';
  }
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify([salt, accommodationId, reservationId])),
  );
  return Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, '0')).join('');
}
export function hasGuestPushDecision(scope: string) {
  if ((memory.get(scope) ?? 0) > Date.now()) return true;
  try {
    const values: unknown = JSON.parse(localStorage.getItem(decisionsKey) ?? '[]');
    return (
      Array.isArray(values) &&
      values.some((entry) => entry?.scope === scope && typeof entry.until === 'number' && entry.until > Date.now())
    );
  } catch {
    return false;
  }
}
export function rememberGuestPushDecision(scope: string) {
  const until = Date.now() + cooldown;
  memory.set(scope, until);
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(decisionsKey) ?? '[]');
    const values = Array.isArray(raw)
      ? raw.filter(
          (entry) =>
            typeof entry?.scope === 'string' &&
            /^[a-f0-9]{64}$/.test(entry.scope) &&
            typeof entry.until === 'number' &&
            entry.until > Date.now() &&
            entry.scope !== scope,
        )
      : [];
    localStorage.setItem(decisionsKey, JSON.stringify([...values, { scope, until }].slice(-32)));
  } catch {
    /* The current page still remembers the user's decision if storage is unavailable. */
  }
}
