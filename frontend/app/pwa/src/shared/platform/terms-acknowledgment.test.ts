import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const key = 'stayflow-guest:terms-acknowledgment';
const revision = 'guest-terms-acknowledgment-1';
const timestamp = '2026-10-13T05:00:00.000Z';

function browser(saved: string | null = null, blocked = false) {
  const store = new Map<string, string>(saved ? [[key, saved]] : []);
  const handlers = new Map<string, EventListener>();
  vi.stubGlobal('window', {
    addEventListener: (name: string, listener: EventListener) => handlers.set(name, listener),
    removeEventListener: (name: string) => handlers.delete(name),
  });
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => {
      if (blocked) throw new Error('Storage unavailable');
      return store.get(name) ?? null;
    },
    setItem: (name: string, value: string) => {
      if (blocked) throw new Error('Storage unavailable');
      store.set(name, value);
    },
  });
  return { store, handlers };
}

beforeEach(() => vi.resetModules());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('local guest terms acknowledgment', () => {
  it('starts unacknowledged on the server and on a fresh device', async () => {
    const terms = await import('./terms-acknowledgment');
    expect(terms.getGuestTermsAcknowledged()).toBe(false);
    browser();
    expect(terms.getGuestTermsAcknowledged()).toBe(false);
  });

  it('remembers an explicit acknowledgment with only its local UI revision and timestamp', async () => {
    const { store } = browser();
    const terms = await import('./terms-acknowledgment');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(timestamp));
    terms.acknowledgeGuestTerms();
    expect(terms.getGuestTermsAcknowledged()).toBe(true);
    expect(JSON.parse(store.get(key)!)).toEqual({ uiRevision: revision, acknowledgedAt: timestamp });
    vi.resetModules();
    expect((await import('./terms-acknowledgment')).getGuestTermsAcknowledged()).toBe(true);
  });

  it.each([
    'not-json',
    JSON.stringify({ uiRevision: 'older-ui', acknowledgedAt: timestamp }),
    JSON.stringify({ uiRevision: revision }),
    JSON.stringify({ uiRevision: revision, acknowledgedAt: 'invalid-date' }),
    JSON.stringify({ uiRevision: revision, acknowledgedAt: null }),
  ])('rejects stale or damaged preferences instead of accepting by default: %s', async (saved) => {
    browser(saved);
    expect((await import('./terms-acknowledgment')).getGuestTermsAcknowledged()).toBe(false);
  });

  it('keeps acknowledgment in memory while storage is blocked, without inventing persistence', async () => {
    browser(null, true);
    const terms = await import('./terms-acknowledgment');
    expect(terms.getGuestTermsAcknowledged()).toBe(false);
    expect(() => terms.acknowledgeGuestTerms()).not.toThrow();
    expect(terms.getGuestTermsAcknowledged()).toBe(true);
    vi.resetModules();
    expect((await import('./terms-acknowledgment')).getGuestTermsAcknowledged()).toBe(false);
  });

  it('updates subscribers and honors removal from another tab', async () => {
    const { store, handlers } = browser();
    const terms = await import('./terms-acknowledgment');
    const listener = vi.fn();
    const stop = terms.subscribeGuestTermsAcknowledgment(listener);
    terms.acknowledgeGuestTerms();
    expect(listener).toHaveBeenCalledOnce();
    store.delete(key);
    handlers.get('storage')!({ key } as unknown as Event);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(terms.getGuestTermsAcknowledged()).toBe(false);
    stop();
    expect(handlers.has('storage')).toBe(false);
  });
});
