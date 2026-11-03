import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  cursor: 0,
  hooks: [] as unknown[],
  effects: [] as (() => (() => void) | void)[],
  watch: [] as { marker: unknown; root: unknown; visible: () => void; stop: () => void }[],
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = initial;
    return [
      state.hooks[index],
      (next: unknown) => {
        state.hooks[index] = next;
      },
    ];
  },
  useRef: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = { current: initial };
    return state.hooks[index];
  },
  useEffect: (effect: () => (() => void) | void) => {
    state.effects.push(effect);
  },
}));
vi.mock('../lib/observe-visibility', () => ({
  observeVisibility: (marker: unknown, root: unknown, visible: () => void) => {
    const stop = vi.fn();
    state.watch.push({ marker, root, visible, stop });
    return stop;
  },
}));

import { useLoadMore } from './use-load-more';

const scroller = { current: {} as Element };
const marker = {} as Element;
const onLoadMore = vi.fn();
/** One render of the hook; its effects run after it, as React does. */
const render = (props: { enabled: boolean; itemCount: number }) => {
  state.cursor = 0;
  state.effects = [];
  const setMarker = useLoadMore({ root: scroller, onLoadMore, ...props });
  for (const effect of state.effects) effect();
  return setMarker;
};

beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  state.watch = [];
  onLoadMore.mockReset();
});

it('watches nothing until the end-of-list marker is mounted', () => {
  render({ enabled: true, itemCount: 30 });
  expect(state.watch).toEqual([]);
});

it('asks for the next page once when the marker comes into view', () => {
  render({ enabled: true, itemCount: 30 })(marker);
  render({ enabled: true, itemCount: 30 });
  expect(state.watch).toHaveLength(1);
  expect(state.watch[0]?.root).toBe(scroller.current);
  state.watch[0]?.visible();
  expect(onLoadMore).toHaveBeenCalledOnce();
});

it('does not watch while a page is loading, a load failed or nothing is left', () => {
  render({ enabled: true, itemCount: 30 })(marker);
  render({ enabled: false, itemCount: 30 });
  expect(state.watch).toEqual([]);
});

it('watches again for the next page once the new items arrive', () => {
  render({ enabled: true, itemCount: 30 })(marker);
  render({ enabled: true, itemCount: 30 });
  state.watch[0]?.visible();
  render({ enabled: false, itemCount: 30 });
  render({ enabled: true, itemCount: 60 });
  expect(state.watch).toHaveLength(2);
  state.watch[1]?.visible();
  expect(onLoadMore).toHaveBeenCalledTimes(2);
});

it('calls the latest callback, not the one from when the watch started', () => {
  render({ enabled: true, itemCount: 30 })(marker);
  render({ enabled: true, itemCount: 30 });
  const next = vi.fn();
  state.cursor = 0;
  useLoadMore({ enabled: true, root: scroller, itemCount: 30, onLoadMore: next });
  state.watch[0]?.visible();
  expect(next).toHaveBeenCalledOnce();
  expect(onLoadMore).not.toHaveBeenCalled();
});

it('returns the cleanup that stops watching', () => {
  render({ enabled: true, itemCount: 30 })(marker);
  state.cursor = 0;
  state.effects = [];
  useLoadMore({ enabled: true, root: scroller, itemCount: 30, onLoadMore });
  const cleanup = state.effects[0]?.();
  expect(typeof cleanup).toBe('function');
  (cleanup as () => void)();
  expect(state.watch[0]?.stop).toHaveBeenCalled();
});
