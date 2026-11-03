import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';

const script = readFileSync(new URL('../../../../public/landing-page/boot-intro.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../landing-document/index.tsx', import.meta.url), 'utf8');
const KEY = 'stayflow:intro-completed';

function start({ reduced = false, storage = new Map<string, string>(), blocked = false, referrer = '' } = {}) {
  vi.useFakeTimers();
  const classes = new Set<string>();
  const intro = { hidden: true, classList: { add: (name: string) => classes.add(name) }, remove: vi.fn() };
  const events = new EventTarget();
  runInNewContext(script, {
    URL,
    document: { getElementById: () => intro, referrer },
    window: {
      location: { origin: 'https://stayflow.example' },
      sessionStorage: {
        getItem: (key: string) => {
          if (blocked) throw new Error('Storage blocked');
          return storage.get(key) ?? null;
        },
        setItem: (key: string, value: string) => {
          if (blocked) throw new Error('Storage blocked');
          storage.set(key, value);
        },
      },
      matchMedia: () => ({ matches: reduced }),
      setTimeout,
      clearTimeout,
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
    },
  });
  return {
    intro,
    classes,
    storage,
    ready: () => events.dispatchEvent(new Event('stayflow:ready')),
    restore: () => events.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })),
  };
}

afterEach(() => vi.useRealTimers());

describe('brand opening lifecycle', () => {
  it('skips the animation when the application is already ready', () => {
    const boot = start();
    vi.advanceTimersByTime(100);
    boot.ready();
    vi.advanceTimersByTime(9000);
    expect(boot.classes.has('is-visible')).toBe(false);
    expect(boot.intro.remove).toHaveBeenCalledOnce();
    expect(boot.storage.get(KEY)).toBe('1');
  });

  it('releases a visible intro immediately on readiness without waiting for the letter reveal', () => {
    const boot = start();
    vi.advanceTimersByTime(350);
    expect(boot.intro.hidden).toBe(false);
    boot.ready();
    expect(boot.classes.has('is-leaving')).toBe(true);
    vi.advanceTimersByTime(300);
    expect(boot.intro.remove).toHaveBeenCalledOnce();
  });

  it('keeps loading beyond the former timeout and releases only when ready', () => {
    const boot = start();
    vi.advanceTimersByTime(60000);
    expect(boot.classes.has('is-visible')).toBe(true);
    expect(boot.classes.has('is-leaving')).toBe(false);
    expect(boot.intro.remove).not.toHaveBeenCalled();
    expect(boot.storage.has(KEY)).toBe(false);
    boot.ready();
    vi.advanceTimersByTime(300);
    expect(boot.intro.remove).toHaveBeenCalledOnce();
  });

  it('skips later documents/reloads in a completed tab but permits a new session', () => {
    const storage = new Map<string, string>();
    start({ storage }).ready();
    const next = start({ storage });
    vi.advanceTimersByTime(9000);
    expect(next.intro.remove).toHaveBeenCalledOnce();
    expect(next.intro.hidden).toBe(true);
    expect(next.classes.size).toBe(0);
    const fresh = start();
    vi.advanceTimersByTime(350);
    expect(fresh.classes.has('is-visible')).toBe(true);
    expect(fresh.intro.remove).not.toHaveBeenCalled();
  });

  it('skips same-origin navigation even when storage is blocked', () => {
    const boot = start({ blocked: true, referrer: 'https://stayflow.example/huong-dan' });
    vi.advanceTimersByTime(9000);
    expect(boot.intro.remove).toHaveBeenCalledOnce();
    expect(boot.classes.size).toBe(0);
  });

  it('shows the intro for an external entry and tolerates blocked storage', () => {
    const boot = start({ blocked: true, referrer: 'https://search.example/results' });
    vi.advanceTimersByTime(350);
    expect(boot.classes.has('is-visible')).toBe(true);
    boot.ready();
    vi.advanceTimersByTime(300);
    expect(boot.intro.remove).toHaveBeenCalledOnce();
  });

  it('ignores duplicate readiness events and leaves no scheduled work', () => {
    const boot = start();
    vi.advanceTimersByTime(350);
    boot.ready();
    boot.ready();
    vi.advanceTimersByTime(300);
    boot.ready();
    expect(boot.intro.remove).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('removes the intro without a transition for reduced motion', () => {
    const boot = start({ reduced: true });
    vi.advanceTimersByTime(350);
    boot.ready();
    expect(boot.intro.remove).toHaveBeenCalledOnce();
    expect(boot.classes.has('is-leaving')).toBe(false);
  });

  it('retains a pending intro after a BFCache restore', () => {
    const boot = start();
    vi.advanceTimersByTime(350);
    boot.restore();
    expect(boot.intro.remove).not.toHaveBeenCalled();
    boot.ready();
    vi.advanceTimersByTime(300);
    expect(boot.intro.remove).toHaveBeenCalledOnce();
  });

  it('cleans up an interrupted exit on BFCache restore', () => {
    const boot = start();
    vi.advanceTimersByTime(350);
    boot.ready();
    boot.restore();
    vi.advanceTimersByTime(300);
    expect(boot.intro.remove).toHaveBeenCalledOnce();
  });

  it('does not ship the removed recovery screen', () => {
    expect(html).not.toContain('Luồng vận hành rõ ràng cho cơ sở lưu trú');
    expect(html).not.toContain('boot-fallback');
    expect(html).not.toContain('Trang đang tải lâu hơn dự kiến');
    expect(html).toContain('<noscript>Vui lòng bật JavaScript');
  });
});
