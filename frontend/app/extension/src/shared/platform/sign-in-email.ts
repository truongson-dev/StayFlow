import { createBrowserSessionStorage } from './storage';

const key = 'stayflow:auth:global';
const maxLength = 254;
const storage = createBrowserSessionStorage();

function parseEmail(value: string | null): string {
  if (!value) return '';
  try {
    const data: unknown = JSON.parse(value);
    if (typeof data === 'object' && data !== null && 'email' in data && typeof data.email === 'string') {
      return data.email.slice(0, maxLength);
    }
  } catch {
    /* A malformed value is the same as none. */
  }
  return '';
}

/** Before this lived in `chrome.storage.local`, the page's own `localStorage` held it. */
function readLegacyEmail(): string {
  try {
    return parseEmail(localStorage.getItem(key));
  } catch {
    return '';
  }
}

function dropLegacyEmail() {
  try {
    localStorage.removeItem(key);
  } catch {
    /* Nothing more to clean up. */
  }
}

/**
 * The email the person asked this device to remember on the sign-in screen, or '' when there is none. A value still in
 * the old `localStorage` location is carried over once and removed there only after the new location holds it.
 * Storage that cannot be read never blocks signing in.
 */
export async function readRememberedSignInEmail(): Promise<string> {
  const legacy = readLegacyEmail();
  try {
    const saved = parseEmail(await storage.get(key));
    if (!saved && legacy) await storage.set(key, JSON.stringify({ email: legacy }));
    dropLegacyEmail();
    return saved || legacy;
  } catch {
    return legacy;
  }
}

/** Remembers the email on this device, or forgets it when empty. Rejects when the browser storage refuses the write. */
export async function saveRememberedSignInEmail(email: string): Promise<void> {
  if (email) await storage.set(key, JSON.stringify({ email }));
  else await storage.remove(key);
}
