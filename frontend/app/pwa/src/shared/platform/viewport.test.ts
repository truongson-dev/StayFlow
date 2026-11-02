import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const hook = vi.hoisted(() => ({ cleanup: undefined as undefined | (() => void), size: undefined as unknown }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [
    initial,
    vi.fn((next: unknown) => {
      hook.size = typeof next === 'function' ? next(initial) : next;
    }),
  ],
  useEffect: (effect: () => undefined | (() => void)) => {
    hook.cleanup = effect() ?? undefined;
  },
}));

import { useGuestViewport } from './viewport';

const listener = () => ({ addEventListener: vi.fn(), removeEventListener: vi.fn() });
let page: ReturnType<typeof listener> & {
  innerWidth: number;
  innerHeight: number;
  visualViewport: ReturnType<typeof listener> & { width: number; height: number };
};
beforeEach(() => {
  // iOS Safari with the keyboard open: the layout viewport keeps the full screen, the visual one is shrunk.
  page = {
    ...listener(),
    innerWidth: 390,
    innerHeight: 844,
    visualViewport: { ...listener(), width: 390, height: 508 },
  };
  vi.stubGlobal('window', page);
});
afterEach(() => {
  hook.cleanup?.();
  vi.unstubAllGlobals();
});

it('reports the layout viewport and ignores the keyboard-shrunk visual viewport', () => {
  useGuestViewport();
  expect(hook.size).toEqual({ width: 390, height: 844 });
});

it('follows real window changes only, never the visual viewport that a keyboard resizes', () => {
  useGuestViewport();
  expect(page.addEventListener.mock.calls.map(([type]) => type).sort()).toEqual(['orientationchange', 'resize']);
  expect(page.visualViewport.addEventListener).not.toHaveBeenCalled();
  hook.cleanup?.();
  expect(page.removeEventListener.mock.calls.map(([type]) => type).sort()).toEqual(['orientationchange', 'resize']);
});
