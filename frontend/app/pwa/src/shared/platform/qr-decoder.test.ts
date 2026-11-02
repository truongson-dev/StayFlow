import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { prepareQrDecoder } from './qr-decoder';
class TestWorker {
  static last: TestWorker;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() {
    TestWorker.last = this;
  }
  respond(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Worker', TestWorker);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('transfers frames, limits in-flight work and releases the worker on abort', async () => {
  const abort = new AbortController();
  const ready = prepareQrDecoder(abort.signal);
  const worker = TestWorker.last;
  worker.respond({ id: 1 });
  const decoder = await ready;
  const image = { width: 4, height: 4, data: new Uint8ClampedArray(64) } as ImageData;
  const reading = decoder.read(image, true);
  expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'frame', qualityHints: true }), [
    image.data.buffer,
  ]);
  await expect(decoder.read(image, true)).rejects.toThrow('already in flight');
  worker.respond({ id: 2, result: { codes: [], guidance: 'dark' } });
  await expect(reading).resolves.toEqual({ codes: [], guidance: 'dark' });
  abort.abort();
  decoder.stop();
  expect(worker.terminate).toHaveBeenCalledOnce();
  await expect(decoder.read(image, true)).rejects.toMatchObject({ name: 'AbortError' });
});
it('cancels initialization and ignores late replies', async () => {
  const abort = new AbortController();
  const ready = prepareQrDecoder(abort.signal);
  const worker = TestWorker.last;
  abort.abort();
  await expect(ready).rejects.toMatchObject({ name: 'AbortError' });
  worker.respond({ id: 1 });
  expect(worker.terminate).toHaveBeenCalledOnce();
});
it('terminates a hung initialization without retaining a WASM worker', async () => {
  const ready = prepareQrDecoder(new AbortController().signal);
  const assertion = expect(ready).rejects.toThrow('timed out');
  await vi.advanceTimersByTimeAsync(30000);
  await assertion;
  expect(TestWorker.last.terminate).toHaveBeenCalledOnce();
});
