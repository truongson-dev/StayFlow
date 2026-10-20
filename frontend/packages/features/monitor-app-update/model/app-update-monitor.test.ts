import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppUpdateMonitor, storedAppUpdateDismissal } from './app-update-monitor';
import type { AppUpdatePort } from './app-update-port';
function fixture(poll = true, extra: Partial<AppUpdatePort> = {}) {
  let active = true;
  let event: (force?: boolean) => void = () => undefined;
  const port: AppUpdatePort = {
    poll,
    active: () => active,
    subscribe: (listener) => {
      event = listener;
      return vi.fn();
    },
    check: vi.fn().mockResolvedValue({ id: '2', action: 'reload' }),
    apply: vi.fn().mockResolvedValue('started'),
    ...extra,
  };
  const monitor = createAppUpdateMonitor(
    port,
    () => Date.now(),
    () => 0.5,
  );
  return {
    monitor,
    port,
    event: (force = false) => event(force),
    hide: () => {
      active = false;
      event();
    },
    show: () => {
      active = true;
      event();
    },
  };
}
afterEach(() => vi.useRealTimers());
describe('safe update monitoring', () => {
  it('checks on start, throttles foreground, polls only while visible and never applies automatically', async () => {
    vi.useFakeTimers();
    const f = fixture();
    const stop = f.monitor.connect();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.port.check).toHaveBeenCalledTimes(1);
    f.event();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.port.check).toHaveBeenCalledTimes(1);
    f.hide();
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    expect(f.port.check).toHaveBeenCalledTimes(1);
    f.show();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.port.check).toHaveBeenCalledTimes(2);
    expect(f.port.apply).not.toHaveBeenCalled();
    stop();
  });
  it('Store ready events refresh immediately even after a recent successful check', async () => {
    vi.useFakeTimers();
    const f = fixture(false);
    const stop = f.monitor.connect();
    await vi.advanceTimersByTimeAsync(0);
    f.event(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(f.port.check).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    expect(f.port.check).toHaveBeenCalledTimes(2);
    stop();
  });
  it('retains state on transient failures but removes withdrawn notices after successful read', async () => {
    vi.useFakeTimers();
    const f = fixture();
    const stop = f.monitor.connect();
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(f.port.check).mockRejectedValueOnce(new Error('offline'));
    f.event(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(f.monitor.getSnapshot().notice?.id).toBe('2');
    expect(f.monitor.getSnapshot().error).toBeNull();
    vi.mocked(f.port.check).mockResolvedValue(null);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.monitor.getSnapshot().notice).toBeNull();
    stop();
  });
  it('busy and canceled actions cannot silently clear notices or claim installation', async () => {
    vi.useFakeTimers();
    const f = fixture();
    const stop = f.monitor.connect();
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(f.port.apply).mockResolvedValueOnce('busy');
    await f.monitor.apply();
    expect(f.monitor.getSnapshot().error).toBe('busy');
    vi.mocked(f.port.apply).mockResolvedValueOnce('cancelled');
    await f.monitor.apply();
    expect(f.monitor.getSnapshot().notice?.id).toBe('2');
    await f.monitor.apply();
    expect(f.monitor.getSnapshot().notice?.id).toBe('2');
    stop();
  });
  it('ignores late completion after unmount and aborts the request', async () => {
    vi.useFakeTimers();
    const f = fixture();
    let finish!: (value: null) => void;
    vi.mocked(f.port.check).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const stop = f.monitor.connect();
    stop();
    finish(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(f.monitor.getSnapshot().notice).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('a hung native check times out and can retry without accepting its stale response', async () => {
  vi.useFakeTimers();
  const f = fixture(false);
  let finish!: (value: { id: string; action: 'reload' }) => void;
  vi.mocked(f.port.check).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const stop = f.monitor.connect();
  await vi.advanceTimersByTimeAsync(70_000);
  expect(f.port.check).toHaveBeenCalledTimes(2);
  expect(f.monitor.getSnapshot().notice?.id).toBe('2');
  finish({ id: 'stale', action: 'reload' });
  await vi.advanceTimersByTimeAsync(0);
  expect(f.monitor.getSnapshot().notice?.id).toBe('2');
  stop();
});
it('remount owns a new request and ignores the previous mount completion', async () => {
  vi.useFakeTimers();
  const f = fixture();
  let finish!: (value: { id: string; action: 'reload' }) => void;
  vi.mocked(f.port.check).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const stop = f.monitor.connect();
  stop();
  const stopNext = f.monitor.connect();
  await vi.advanceTimersByTimeAsync(0);
  finish({ id: 'old', action: 'reload' });
  await vi.advanceTimersByTimeAsync(0);
  expect(f.monitor.getSnapshot().notice?.id).toBe('2');
  expect(f.port.check).toHaveBeenCalledTimes(2);
  stopNext();
});

it('rechecks a Store event received during a pending read after returning to foreground', async () => {
  vi.useFakeTimers();
  const f = fixture(false);
  let finish!: (value: null) => void;
  vi.mocked(f.port.check).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const stop = f.monitor.connect();
  f.event(true);
  f.hide();
  finish(null);
  await vi.advanceTimersByTimeAsync(0);
  expect(f.port.check).toHaveBeenCalledTimes(1);
  f.show();
  await vi.advanceTimersByTimeAsync(0);
  expect(f.port.check).toHaveBeenCalledTimes(2);
  expect(f.monitor.getSnapshot().notice?.id).toBe('2');
  stop();
});

describe('visible check outcome', () => {
  it('reports checking, then done or failed, and keeps the last notice through a failure', async () => {
    vi.useFakeTimers();
    const f = fixture();
    const stop = f.monitor.connect();
    expect(f.monitor.getSnapshot().check).toBe('checking');
    await vi.advanceTimersByTimeAsync(0);
    expect(f.monitor.getSnapshot()).toMatchObject({ check: 'done', notice: { id: '2' } });
    vi.mocked(f.port.check).mockRejectedValueOnce(new Error('offline'));
    await f.monitor.check({ manual: true });
    expect(f.monitor.getSnapshot()).toMatchObject({ check: 'failed', notice: { id: '2' } });
    vi.mocked(f.port.check).mockResolvedValueOnce(null);
    await f.monitor.check({ manual: true });
    expect(f.monitor.getSnapshot()).toMatchObject({ check: 'done', notice: null });
    stop();
  });
  it('a timed-out read is reported as failed, never as up to date', async () => {
    vi.useFakeTimers();
    const f = fixture(false);
    vi.mocked(f.port.check).mockImplementationOnce(() => new Promise(() => undefined));
    const stop = f.monitor.connect();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(f.monitor.getSnapshot()).toMatchObject({ check: 'failed', notice: null });
    stop();
  });
  it('a manual check skips the throttle but never doubles an in-flight read', async () => {
    vi.useFakeTimers();
    const f = fixture();
    const stop = f.monitor.connect();
    await vi.advanceTimersByTimeAsync(0);
    await f.monitor.check();
    expect(f.port.check).toHaveBeenCalledTimes(1);
    let finish!: (value: null) => void;
    vi.mocked(f.port.check).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const manual = f.monitor.check({ manual: true });
    void f.monitor.check({ manual: true });
    expect(f.port.check).toHaveBeenCalledTimes(2);
    finish(null);
    await manual;
    expect(f.monitor.getSnapshot()).toMatchObject({ check: 'done', notice: null });
    stop();
  });
  it('reads once at start, then at most once per 5 minutes however often the app returns, never two at once', async () => {
    vi.useFakeTimers();
    const reads: number[] = [];
    let inFlight = 0,
      overlap = 0;
    const f = fixture(true, {
      pollInterval: 30 * 60_000,
      check: vi.fn(async () => {
        reads.push(Date.now());
        overlap = Math.max(overlap, ++inFlight);
        await new Promise((resolve) => setTimeout(resolve, 2_000));
        inFlight--;
        return null;
      }),
    });
    const stop = f.monitor.connect();
    // The side panel comes back to the foreground every 30 seconds for an hour.
    for (let step = 0; step < 120; step++) {
      f.event();
      f.event();
      await vi.advanceTimersByTimeAsync(30_000);
    }
    expect(overlap).toBe(1);
    expect(reads.length).toBeGreaterThanOrEqual(10);
    expect(reads.length).toBeLessThanOrEqual(13);
    for (let index = 1; index < reads.length; index++)
      expect(reads[index]! - reads[index - 1]!).toBeGreaterThanOrEqual(5 * 60_000);
    // Hidden, it never reads, not even on the 30-minute poll.
    const before = reads.length;
    f.hide();
    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000);
    expect(reads).toHaveLength(before);
    stop();
  });
  it('polls at the port interval while visible', async () => {
    vi.useFakeTimers();
    const f = fixture(true, { pollInterval: 30 * 60_000 });
    const stop = f.monitor.connect();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(29 * 60_000);
    expect(f.port.check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(f.port.check).toHaveBeenCalledTimes(2);
    stop();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(f.port.check).toHaveBeenCalledTimes(2);
  });
  it('exposes the running build and the download progress of the current mount only', async () => {
    vi.useFakeTimers();
    let report: (fraction: number | null) => void = () => undefined;
    const unsubscribe = vi.fn();
    const f = fixture(false, {
      installed: vi.fn().mockResolvedValue({ version: '0.1.12', build: '1905' }),
      progress: (listener) => {
        report = listener;
        return unsubscribe;
      },
    });
    const stop = f.monitor.connect();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.monitor.getSnapshot().installed).toEqual({ version: '0.1.12', build: '1905' });
    report(0.45);
    expect(f.monitor.getSnapshot().progress).toBe(0.45);
    stop();
    expect(unsubscribe).toHaveBeenCalled();
    report(0.9);
    expect(f.monitor.getSnapshot().progress).toBe(0.45);
  });
  it('closes the banner of one release only and remembers it', async () => {
    vi.useFakeTimers();
    const write = vi.fn().mockResolvedValue(undefined);
    const f = fixture(true, { dismissal: { read: vi.fn().mockResolvedValue('1'), write } });
    const stop = f.monitor.connect();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.monitor.getSnapshot()).toMatchObject({ dismissed: '1', notice: { id: '2' } });
    f.monitor.dismiss();
    expect(f.monitor.getSnapshot().dismissed).toBe('2');
    expect(write).toHaveBeenCalledWith('2');
    f.monitor.dismiss();
    expect(write).toHaveBeenCalledOnce();
    stop();
  });

  it('keeps the closed release in the app storage under one key', async () => {
    const values = new Map<string, string>();
    const storage = {
      get: async (key: string) => values.get(key) ?? null,
      set: async (key: string, value: string) => void values.set(key, value),
      remove: async (key: string) => void values.delete(key),
    };
    const dismissal = storedAppUpdateDismissal(storage);
    await expect(dismissal.read()).resolves.toBeNull();
    await dismissal.write('ANDROID:3294');
    await expect(dismissal.read()).resolves.toBe('ANDROID:3294');
    expect([...values.keys()]).toEqual(['stayflow.app-update.dismissed.v1']);
  });
});
