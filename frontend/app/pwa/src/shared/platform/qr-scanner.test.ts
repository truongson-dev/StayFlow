import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const sdk = vi.hoisted(() => ({ engine: vi.fn(), scan: vi.fn(), terminate: vi.fn(), draw: vi.fn(), pixels: vi.fn() }));
vi.mock('./qr-decoder', () => ({ prepareQrDecoder: sdk.engine }));
import { startQrScanner } from './qr-scanner';
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 16),
  );
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  sdk.engine.mockResolvedValue({ stop: sdk.terminate, read: sdk.scan });
  sdk.scan.mockResolvedValue({ codes: [], guidance: 'ready' });
  sdk.pixels.mockReturnValue({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), {
      hidden: false,
      createElement: () => ({ getContext: () => ({ drawImage: sdk.draw, getImageData: sdk.pixels }) }),
    }),
  );
  vi.stubGlobal('navigator', { vibrate: vi.fn() });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function fixture() {
  const controller = new AbortController();
  const track = Object.assign(new EventTarget(), {
    stop: vi.fn(),
    readyState: 'live',
    applyConstraints: vi.fn(async () => undefined),
  });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  const video = {
    videoWidth: 640,
    videoHeight: 480,
    clientWidth: 390,
    clientHeight: 520,
    readyState: 4,
    pause: vi.fn(),
    play: vi.fn(async () => undefined),
    srcObject: null,
    setAttribute: vi.fn(),
  } as unknown as HTMLVideoElement;
  const onResult = vi.fn(),
    onError = vi.fn(),
    onDetection = vi.fn();
  const options = {
    signal: controller.signal,
    stream,
    accepts: vi.fn((raw: string) => raw === 'demo'),
    onResult,
    onError,
    onDetection,
  };
  return { controller, video, track, onResult, onError, onDetection, options };
}
it('recomputes the original frame region after resolution and orientation changes', async () => {
  const f = fixture();
  await startQrScanner(f.video, f.options);
  await vi.advanceTimersByTimeAsync(1);
  const initial = sdk.draw.mock.calls[0]?.slice(1, 5);
  Object.assign(f.video, { videoWidth: 1920, videoHeight: 1080 });
  await vi.advanceTimersByTimeAsync(101);
  const landscape = sdk.draw.mock.calls[1]?.slice(1, 5);
  expect(landscape).not.toEqual(initial);
  expect(landscape![0] * 2 + landscape![2]).toBeCloseTo(1920, -1);
  Object.assign(f.video, { videoWidth: 1080, videoHeight: 1920 });
  await vi.advanceTimersByTimeAsync(101);
  const portrait = sdk.draw.mock.calls[2]?.slice(1, 5);
  expect(portrait![1] * 2 + portrait![3]).toBeCloseTo(1920, -1);
  expect(sdk.draw.mock.calls[0]?.slice(1, 5)).toEqual(initial);
  f.controller.abort();
});
it('periodically scans outside the guide without stopping on unreadable frames', async () => {
  const f = fixture();
  await startQrScanner(f.video, f.options);
  await vi.advanceTimersByTimeAsync(410);
  expect(sdk.draw.mock.calls[4]?.slice(1, 5)).toEqual([0, 0, 640, 480]);
  expect(f.onError).not.toHaveBeenCalled();
  expect(f.track.stop).not.toHaveBeenCalled();
  f.controller.abort();
});
it('keeps capture alive after transient frame errors and delivers a valid code once', async () => {
  const f = fixture();
  sdk.draw.mockImplementationOnce(() => {
    throw new DOMException('Frame not ready', 'InvalidStateError');
  });
  sdk.scan.mockResolvedValueOnce({ codes: [{ data: 'demo', cornerPoints: [] }], guidance: 'ready' });
  await startQrScanner(f.video, f.options);
  await vi.advanceTimersByTimeAsync(700);
  expect(f.onResult).toHaveBeenCalledExactlyOnceWith('demo');
  expect(f.onError).not.toHaveBeenCalled();
  expect(f.track.stop).toHaveBeenCalledOnce();
  expect(sdk.terminate).toHaveBeenCalledOnce();
  expect(f.video.srcObject).toBeNull();
});
it('applies backpressure and suppresses results and new work after abort', async () => {
  const f = fixture();
  let complete!: (value: { codes: Array<{ data: string; cornerPoints: [] }>; guidance: 'ready' }) => void;
  sdk.scan.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  await startQrScanner(f.video, f.options);
  await vi.advanceTimersByTimeAsync(1000);
  expect(sdk.scan).toHaveBeenCalledOnce();
  f.controller.abort();
  complete({ codes: [{ data: 'demo', cornerPoints: [] }], guidance: 'ready' });
  await vi.advanceTimersByTimeAsync(1000);
  expect(f.onResult).not.toHaveBeenCalled();
  expect(f.onDetection).not.toHaveBeenCalled();
  expect(sdk.scan).toHaveBeenCalledOnce();
  expect(f.track.stop).toHaveBeenCalledOnce();
});
it('drops a decode crossing a resolution change and reads the next frame', async () => {
  const f = fixture();
  let complete!: (value: { codes: Array<{ data: string; cornerPoints: [] }>; guidance: 'ready' }) => void;
  sdk.scan.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  await startQrScanner(f.video, f.options);
  Object.assign(f.video, { videoWidth: 1920, videoHeight: 1080 });
  complete({ codes: [{ data: 'demo', cornerPoints: [] }], guidance: 'ready' });
  await vi.advanceTimersByTimeAsync(120);
  expect(f.onDetection).not.toHaveBeenCalled();
  expect(f.options.accepts).not.toHaveBeenCalled();
  expect(sdk.scan).toHaveBeenCalledTimes(2);
  f.controller.abort();
});
it('releases a worker resolving after the camera was closed', async () => {
  const f = fixture();
  let complete!: (value: { stop: typeof sdk.terminate; read: typeof sdk.scan }) => void;
  let engineStarted!: () => void;
  const waitingForEngine = new Promise<void>((resolve) => {
    engineStarted = resolve;
  });
  sdk.engine.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
        engineStarted();
      }),
  );
  const starting = startQrScanner(f.video, f.options);
  await waitingForEngine;
  f.controller.abort();
  complete({ stop: sdk.terminate, read: sdk.scan });
  await starting;
  expect(sdk.terminate).toHaveBeenCalledOnce();
  expect(sdk.scan).not.toHaveBeenCalled();
});
it('releases capture and notifies interruption when the browser hides the page', async () => {
  const f = fixture();
  await startQrScanner(f.video, f.options);
  Object.assign(document, { hidden: true });
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(1000);
  expect(f.onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: 'Camera interrupted' }));
  expect(f.track.stop).toHaveBeenCalledOnce();
  expect(sdk.terminate).toHaveBeenCalledOnce();
});

it('stops decoding and offers recovery when the device ends its camera track while the page stays visible', async () => {
  const f = fixture();
  await startQrScanner(f.video, f.options);
  f.track.dispatchEvent(new Event('ended'));
  await vi.advanceTimersByTimeAsync(1000);
  expect(f.onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: 'Camera interrupted' }));
  expect(f.track.stop).toHaveBeenCalledOnce();
  expect(sdk.terminate).toHaveBeenCalledOnce();
  expect(f.video.srcObject).toBeNull();
  expect(sdk.scan).toHaveBeenCalledOnce();
  f.track.dispatchEvent(new Event('ended'));
  expect(f.onError).toHaveBeenCalledOnce();
});

it('configures an inline silent viewfinder before a stream can trigger native video presentation', async () => {
  const f = fixture();
  let source: MediaProvider | null = null;
  Object.defineProperty(f.video, 'srcObject', {
    get: () => source,
    set: (value: MediaProvider | null) => {
      if (value) {
        expect(f.video.playsInline).toBe(true);
        expect(f.video.muted).toBe(true);
        expect(f.video.defaultMuted).toBe(true);
        expect(f.video.controls).toBe(false);
        expect(f.video.disablePictureInPicture).toBe(true);
        expect(f.video.setAttribute).toHaveBeenCalledWith('webkit-playsinline', '');
      }
      source = value;
    },
  });
  await startQrScanner(f.video, f.options);
  expect(f.video.play).toHaveBeenCalledOnce();
  f.controller.abort();
});

it('accepts a valid QR among multiple unrelated codes without duplicate parser calls', async () => {
  const f = fixture();
  const accepts = vi.fn((raw: string) => raw === 'demo');
  sdk.scan.mockResolvedValueOnce({
    codes: [
      { data: 'unrelated', cornerPoints: [] },
      { data: 'demo', cornerPoints: [] },
    ],
    guidance: 'ready',
  });
  await startQrScanner(f.video, { ...f.options, accepts, qualityHints: true });
  await vi.advanceTimersByTimeAsync(450);
  expect(accepts.mock.calls).toEqual([['unrelated'], ['demo']]);
  expect(f.onResult).toHaveBeenCalledExactlyOnceWith('demo');
  expect(sdk.scan.mock.calls[0]?.[1]).toBe(true);
});
it('surfaces a decoder failure once and releases capture', async () => {
  const f = fixture();
  sdk.scan.mockRejectedValueOnce(new Error('Worker failed'));
  await startQrScanner(f.video, f.options);
  await vi.advanceTimersByTimeAsync(1000);
  expect(f.onError).toHaveBeenCalledOnce();
  expect(f.track.stop).toHaveBeenCalledOnce();
  expect(sdk.terminate).toHaveBeenCalledOnce();
});

it('releases an already initialized decoder when video playback fails', async () => {
  const f = fixture();
  vi.mocked(f.video.play).mockRejectedValueOnce(new Error('Playback blocked'));
  await startQrScanner(f.video, f.options);
  expect(sdk.terminate).toHaveBeenCalledOnce();
  expect(f.track.stop).toHaveBeenCalledOnce();
  expect(f.onError).toHaveBeenCalledOnce();
});

it('starts the next frame immediately after a decode longer than the target interval', async () => {
  const f = fixture();
  let now = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  sdk.scan.mockImplementationOnce(async () => {
    now = 180;
    return { codes: [] };
  });
  try {
    await startQrScanner(f.video, f.options);
    await vi.advanceTimersByTimeAsync(1);
    expect(sdk.scan).toHaveBeenCalledTimes(2);
    expect(f.onError).not.toHaveBeenCalled();
  } finally {
    f.controller.abort();
    clock.mockRestore();
  }
});

it('keeps accepted QR feedback visible for its animation before delivering the result', async () => {
  const f = fixture();
  sdk.scan.mockResolvedValueOnce({ codes: [{ data: 'demo', cornerPoints: [] }] });
  await startQrScanner(f.video, f.options);
  await vi.advanceTimersByTimeAsync(300);
  expect(f.onDetection).toHaveBeenCalledWith(expect.objectContaining({ accepted: true }));
  expect(f.video.pause).toHaveBeenCalled();
  expect(f.onResult).not.toHaveBeenCalled();
  expect(f.track.stop).not.toHaveBeenCalled();
  expect(sdk.scan).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(150);
  expect(f.onResult).toHaveBeenCalledExactlyOnceWith('demo');
  expect(f.track.stop).toHaveBeenCalledOnce();
});
it('cancels pending acceptance feedback when the scanner closes during animation', async () => {
  const f = fixture();
  sdk.scan.mockResolvedValueOnce({ codes: [{ data: 'demo', cornerPoints: [] }] });
  await startQrScanner(f.video, f.options);
  await vi.advanceTimersByTimeAsync(100);
  f.controller.abort();
  await vi.advanceTimersByTimeAsync(500);
  expect(f.onResult).not.toHaveBeenCalled();
  expect(f.track.stop).toHaveBeenCalledOnce();
});
