import type * as ReactModule from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Slot = { deps?: readonly unknown[]; cleanup?: void | (() => void) };
const hooks = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  refCursor: 0,
  effectCursor: 0,
  queued: [] as { index: number; effect: () => void | (() => void); deps?: readonly unknown[] }[],
  slots: [] as Slot[],
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useRef: (initial: unknown) => ((hooks.refs[hooks.refCursor] ??= { current: initial }), hooks.refs[hooks.refCursor++]),
  useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) =>
    hooks.queued.push({ index: hooks.effectCursor++, effect, deps }),
}));
import { mediaLoadBudgetMs, useMediaLoadBudget } from './media-load-budget';

/** One render of a component using the hook: its effects run, like React's, only when their dependencies changed. */
function render(settled: boolean, onExpire: () => void) {
  hooks.refCursor = 0;
  hooks.effectCursor = 0;
  hooks.queued = [];
  useMediaLoadBudget(settled, onExpire);
  for (const { index, effect, deps } of hooks.queued) {
    const slot = (hooks.slots[index] ??= {});
    const unchanged = deps && slot.deps && deps.every((dep, at) => Object.is(dep, slot.deps?.[at]));
    if (unchanged) continue;
    slot.cleanup?.();
    slot.cleanup = effect();
    slot.deps = deps;
  }
}
const unmount = () => hooks.slots.forEach((slot) => slot.cleanup?.());

beforeEach(() => {
  vi.useFakeTimers();
  hooks.refs = [];
  hooks.slots = [];
});
afterEach(() => {
  unmount();
  vi.useRealTimers();
});

describe('the budget of a media load', () => {
  it('is 20 seconds', () => {
    expect(mediaLoadBudgetMs).toBe(20_000);
  });

  it('expires a load that has not settled in time, once', () => {
    const onExpire = vi.fn();
    render(false, onExpire);
    vi.advanceTimersByTime(mediaLoadBudgetMs - 1);
    expect(onExpire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onExpire).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(5 * mediaLoadBudgetMs);
    expect(onExpire).toHaveBeenCalledOnce();
  });

  it('never expires a load that settled in time', () => {
    const onExpire = vi.fn();
    render(false, onExpire);
    vi.advanceTimersByTime(mediaLoadBudgetMs - 1);
    render(true, onExpire);
    vi.advanceTimersByTime(5 * mediaLoadBudgetMs);
    expect(onExpire).not.toHaveBeenCalled();
  });

  it('does not run for media nobody is waiting for', () => {
    const onExpire = vi.fn();
    render(true, onExpire);
    vi.advanceTimersByTime(5 * mediaLoadBudgetMs);
    expect(onExpire).not.toHaveBeenCalled();
  });

  it('gives a load that starts again its own fresh budget', () => {
    const onExpire = vi.fn();
    render(false, onExpire);
    vi.advanceTimersByTime(mediaLoadBudgetMs);
    expect(onExpire).toHaveBeenCalledOnce();
    render(true, onExpire);
    render(false, onExpire);
    vi.advanceTimersByTime(mediaLoadBudgetMs - 1);
    expect(onExpire).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1);
    expect(onExpire).toHaveBeenCalledTimes(2);
  });

  it('is not postponed by the component rendering again while it waits', () => {
    const onExpire = vi.fn();
    render(false, onExpire);
    vi.advanceTimersByTime(mediaLoadBudgetMs / 2);
    render(false, () => onExpire());
    vi.advanceTimersByTime(mediaLoadBudgetMs / 2);
    expect(onExpire).toHaveBeenCalledOnce();
  });

  it('calls the latest handler, not the one the budget started with', () => {
    const first = vi.fn();
    const latest = vi.fn();
    render(false, first);
    render(false, latest);
    vi.advanceTimersByTime(mediaLoadBudgetMs);
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledOnce();
  });

  it('stops with the component', () => {
    const onExpire = vi.fn();
    render(false, onExpire);
    unmount();
    vi.advanceTimersByTime(5 * mediaLoadBudgetMs);
    expect(onExpire).not.toHaveBeenCalled();
  });
});
