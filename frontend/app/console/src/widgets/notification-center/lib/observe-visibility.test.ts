import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { observeVisibility } from './observe-visibility';

/** Like the browser's: a disconnected observer reports nothing more. */
class FakeObserver {
  static all: FakeObserver[] = [];
  observed: Element[] = [];
  disconnected = false;
  constructor(
    private readonly report: (entries: { isIntersecting: boolean }[]) => void,
    readonly options: IntersectionObserverInit,
  ) {
    FakeObserver.all.push(this);
  }
  callback(entries: { isIntersecting: boolean }[]) {
    if (!this.disconnected) this.report(entries);
  }
  observe(target: Element) {
    this.observed.push(target);
  }
  disconnect() {
    this.disconnected = true;
  }
}
const target = {} as Element;
const root = {} as Element;

beforeEach(() => {
  FakeObserver.all = [];
  vi.stubGlobal('IntersectionObserver', FakeObserver);
});
afterEach(() => vi.unstubAllGlobals());

it('watches the target inside its scrolling root and reports nothing while it is out of view', () => {
  const onVisible = vi.fn();
  observeVisibility(target, root, onVisible);
  const [observer] = FakeObserver.all;
  expect(observer?.observed).toEqual([target]);
  expect(observer?.options.root).toBe(root);
  observer?.callback([{ isIntersecting: false }]);
  expect(onVisible).not.toHaveBeenCalled();
});

it('reports the first sighting once and stops watching', () => {
  const onVisible = vi.fn();
  observeVisibility(target, root, onVisible);
  const [observer] = FakeObserver.all;
  observer?.callback([{ isIntersecting: true }]);
  observer?.callback([{ isIntersecting: true }]);
  expect(onVisible).toHaveBeenCalledOnce();
  expect(observer?.disconnected).toBe(true);
});

it('stops watching when the caller cleans up', () => {
  const stop = observeVisibility(target, null, vi.fn());
  stop();
  expect(FakeObserver.all[0]?.disconnected).toBe(true);
});
