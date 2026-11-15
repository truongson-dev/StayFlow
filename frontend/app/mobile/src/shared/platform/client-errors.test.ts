import { afterEach, expect, it, vi } from 'vitest';
import { observeNativeErrors } from './client-errors';

afterEach(() => vi.unstubAllGlobals());

function stubErrorUtils(initial: (error: unknown, isFatal?: boolean) => void) {
  let handler = initial;
  const utils = {
    getGlobalHandler: () => handler,
    setGlobalHandler: (next: typeof handler) => {
      handler = next;
    },
  };
  vi.stubGlobal('ErrorUtils', utils);
  return { current: () => handler, install: utils.setGlobalHandler };
}

it('counts a global JavaScript error and still hands it to the previous handler', () => {
  const previous = vi.fn();
  const { current } = stubErrorUtils(previous);
  const reports: string[] = [];
  const stop = observeNativeErrors({ report: (kind) => reports.push(kind) });
  const failure = new Error('boom');
  current()(failure, true);
  expect(reports).toEqual(['js_error']);
  expect(previous).toHaveBeenCalledWith(failure, true);
  stop();
  expect(current()).toBe(previous);
});

it('leaves a handler installed later by someone else in place on cleanup', () => {
  const previous = vi.fn();
  const { current, install } = stubErrorUtils(previous);
  const stop = observeNativeErrors({ report: () => undefined });
  const later = vi.fn();
  install(later);
  stop();
  expect(current()).toBe(later);
});
