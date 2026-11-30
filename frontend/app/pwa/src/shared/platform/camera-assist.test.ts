import { afterEach, expect, it, vi } from 'vitest';
import { assistCamera, qrScanRegion } from './camera-assist';

afterEach(() => vi.useRealTimers());
function track(capabilities: Record<string, unknown> = {}) {
  const applyConstraints = vi.fn<(constraints: MediaTrackConstraints) => Promise<void>>(async () => undefined);
  return {
    value: { getCapabilities: () => capabilities, applyConstraints, readyState: 'live' } as unknown as MediaStreamTrack,
    applyConstraints,
  };
}
it('maps the portrait preview guide into both portrait and landscape camera frames without resampling', () => {
  for (const [width, height] of [
    [1920, 1080],
    [1080, 1920],
  ] as const) {
    const vw = 390,
      vh = 520;
    const region = qrScanRegion(width, height, vw, vh);
    const scale = Math.max(vw / width, vh / height);
    const dx = (vw - width * scale) / 2;
    const dy = (vh - height * scale) / 2;
    const guide = Math.min(vw, vh) * 0.8;
    expect(region.x * scale + dx).toBeLessThan((vw - guide) / 2);
    expect(region.y * scale + dy).toBeLessThan((vh - guide) / 2);
    expect((region.x + region.width) * scale + dx).toBeGreaterThan((vw + guide) / 2);
    expect((region.y + region.height) * scale + dy).toBeGreaterThan((vh + guide) / 2);
    expect(region).not.toHaveProperty('downScaledWidth');
  }
});
it('requests continuous focus and default 2x zoom separately on capable hardware', async () => {
  vi.useFakeTimers();
  const f = track({ zoom: { min: 1, max: 3 }, focusMode: ['continuous'] });
  await assistCamera(f.value, new AbortController().signal);
  expect(f.applyConstraints.mock.calls[0]?.[0]).toEqual({
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 24, max: 30 },
  });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(f.applyConstraints).toHaveBeenCalledTimes(2);
  expect(f.applyConstraints.mock.calls[1]?.[0]).toEqual({ advanced: [{ zoom: 2, focusMode: 'continuous' }] });
});
it('retains the stream when ideal resolution is rejected or focus is unavailable', async () => {
  const f = track();
  f.applyConstraints.mockRejectedValueOnce(new Error('OverconstrainedError'));
  await expect(assistCamera(f.value, new AbortController().signal)).resolves.toBeUndefined();
  expect(f.applyConstraints.mock.calls[0]?.[0]).not.toHaveProperty('focusMode');
  expect(f.applyConstraints.mock.calls[0]?.[0]).not.toHaveProperty('advanced');
});
it('does not touch a cancelled camera', async () => {
  const f = track();
  const controller = new AbortController();
  controller.abort();
  await assistCamera(f.value, controller.signal);
  expect(f.applyConstraints).not.toHaveBeenCalled();
});

it('keeps the requested zoom within the supported device range and step', async () => {
  for (const [zoom, expected] of [
    [{ min: 1, max: 1.2, step: 0.1 }, 1.2],
    [{ min: 1, max: 3, step: 0.3 }, 1.9],
  ] as const) {
    const f = track({ zoom });
    await assistCamera(f.value, new AbortController().signal);
    expect(f.applyConstraints.mock.calls[1]?.[0]).toHaveProperty('advanced', [{ zoom: expected }]);
  }
});

it('still applies zoom when the device rejects resolution changes', async () => {
  const f = track({ zoom: { min: 1, max: 4 } });
  f.applyConstraints.mockRejectedValueOnce(new Error('OverconstrainedError'));
  await assistCamera(f.value, new AbortController().signal);
  expect(f.applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ zoom: 2 }] });
});
it('does not apply zoom after closing the camera during resolution setup', async () => {
  const f = track({ zoom: { min: 1, max: 4 } });
  const controller = new AbortController();
  f.applyConstraints.mockImplementationOnce(async () => {
    controller.abort();
  });
  await assistCamera(f.value, controller.signal);
  expect(f.applyConstraints).toHaveBeenCalledOnce();
});
