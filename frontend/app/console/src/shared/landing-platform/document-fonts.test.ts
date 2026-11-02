import { afterEach, expect, it, vi } from 'vitest';
import { documentFontsReady } from './document-fonts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function pageFonts(load: () => Promise<unknown>) {
  const stylesheet = new EventTarget();
  const page = {};
  vi.stubGlobal('document', {
    querySelector: (selector: string) => (selector.startsWith('link') ? stylesheet : page),
    fonts: { load, ready: Promise.resolve() },
  });
  vi.stubGlobal('getComputedStyle', () => ({ font: '16px TestFont' }));
  return stylesheet;
}

it('waits for the asynchronous boot stylesheet before loading the mounted page font', async () => {
  const load = vi.fn().mockResolvedValue([]);
  const stylesheet = pageFonts(load);
  const ready = documentFontsReady();
  await Promise.resolve();
  expect(load).not.toHaveBeenCalled();
  stylesheet.dispatchEvent(new Event('load'));
  await ready;
  expect(load).toHaveBeenCalledWith('16px TestFont');
});

it('allows anchor positioning with fallback fonts when the provider fails', async () => {
  const stylesheet = pageFonts(() => Promise.reject(new Error('Font provider unavailable')));
  const ready = documentFontsReady();
  stylesheet.dispatchEvent(new Event('error'));
  await expect(ready).resolves.toBeUndefined();
});

it('bounds both a stalled stylesheet and a stalled font request', async () => {
  vi.useFakeTimers();
  pageFonts(() => new Promise(() => {}));
  const ready = documentFontsReady();
  await vi.advanceTimersByTimeAsync(20_000);
  await expect(ready).resolves.toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});
