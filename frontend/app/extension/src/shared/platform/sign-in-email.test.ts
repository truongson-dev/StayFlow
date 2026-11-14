import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const local = vi.hoisted(() => new Map<string, string>());
const refuse = vi.hoisted(() => ({ writes: false }));
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      session: {},
      local: {
        setAccessLevel: async () => undefined,
        get: async (key: string) => (local.has(key) ? { [key]: local.get(key) } : {}),
        set: async (items: Record<string, string>) => {
          if (refuse.writes) throw new Error('quota');
          for (const [key, value] of Object.entries(items)) local.set(key, value);
        },
        remove: async (key: string) => void local.delete(key),
      },
      onChanged: { addListener: () => undefined, removeListener: () => undefined },
    },
  },
}));
import { readRememberedSignInEmail, saveRememberedSignInEmail } from './sign-in-email';

const key = 'stayflow:auth:global';
const page = new Map<string, string>();
beforeEach(() => {
  local.clear();
  page.clear();
  refuse.writes = false;
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => page.get(name) ?? null,
    removeItem: (name: string) => void page.delete(name),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('remembered sign-in email', () => {
  it('reads nothing when nothing was remembered', async () => {
    expect(await readRememberedSignInEmail()).toBe('');
  });

  it('saves to and forgets from the extension storage', async () => {
    await saveRememberedSignInEmail('a@example.test');
    expect(local.get(key)).toBe(JSON.stringify({ email: 'a@example.test' }));
    expect(await readRememberedSignInEmail()).toBe('a@example.test');
    await saveRememberedSignInEmail('');
    expect(local.has(key)).toBe(false);
  });

  it('carries the old page storage value over once and removes it there', async () => {
    page.set(key, JSON.stringify({ email: 'old@example.test' }));
    expect(await readRememberedSignInEmail()).toBe('old@example.test');
    expect(local.get(key)).toBe(JSON.stringify({ email: 'old@example.test' }));
    expect(page.has(key)).toBe(false);
  });

  it('prefers the extension storage value over an old one', async () => {
    local.set(key, JSON.stringify({ email: 'new@example.test' }));
    page.set(key, JSON.stringify({ email: 'old@example.test' }));
    expect(await readRememberedSignInEmail()).toBe('new@example.test');
    expect(page.has(key)).toBe(false);
  });

  it('keeps the old value when the extension storage cannot take it', async () => {
    page.set(key, JSON.stringify({ email: 'old@example.test' }));
    refuse.writes = true;
    expect(await readRememberedSignInEmail()).toBe('old@example.test');
    expect(page.has(key)).toBe(true);
  });

  it('ignores malformed values and trims to the email length limit', async () => {
    page.set(key, '{not json');
    expect(await readRememberedSignInEmail()).toBe('');
    local.set(key, JSON.stringify({ email: 'a'.repeat(300) }));
    expect((await readRememberedSignInEmail()).length).toBe(254);
  });
});
