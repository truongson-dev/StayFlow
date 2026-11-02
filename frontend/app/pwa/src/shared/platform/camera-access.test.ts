import { afterEach, expect, it, vi } from 'vitest';
import { cameraIssue, requestQrCamera } from './camera-access';

afterEach(() => vi.unstubAllGlobals());
function camera() {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  vi.stubGlobal('window', { isSecureContext: true });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  return { stop, stream, getUserMedia };
}
it('requests video directly in the tap call, without a microphone or mandatory camera resolution', async () => {
  const f = camera();
  const abort = new AbortController();
  const opening = requestQrCamera(abort.signal);
  expect(f.getUserMedia).toHaveBeenCalledExactlyOnceWith({
    audio: false,
    video: { facingMode: { exact: 'environment' } },
  });
  expect(await opening).toBe(f.stream);
  abort.abort();
  expect(f.stop).toHaveBeenCalledOnce();
});
it('preserves the browser permission error and can ask again after another tap', async () => {
  const f = camera();
  const denied = new DOMException('Permission denied', 'NotAllowedError');
  f.getUserMedia.mockRejectedValueOnce(denied);
  await expect(requestQrCamera(new AbortController().signal)).rejects.toBe(denied);
  expect(cameraIssue(denied)).toBe('blocked');
  await expect(requestQrCamera(new AbortController().signal)).resolves.toBe(f.stream);
  expect(f.getUserMedia).toHaveBeenCalledTimes(2);
});
it('releases a stream whose permission resolves after the guest leaves', async () => {
  const f = camera();
  let allow!: (stream: MediaStream) => void;
  f.getUserMedia.mockReturnValueOnce(
    new Promise<MediaStream>((resolve) => {
      allow = resolve;
    }),
  );
  const abort = new AbortController();
  const opening = requestQrCamera(abort.signal);
  abort.abort();
  allow(f.stream);
  await expect(opening).rejects.toMatchObject({ name: 'AbortError' });
  expect(f.stop).toHaveBeenCalledOnce();
});
it('offers a browser fallback when camera access is unavailable without calling the device API', async () => {
  const f = camera();
  vi.stubGlobal('window', { isSecureContext: false });
  await expect(requestQrCamera(new AbortController().signal)).rejects.toMatchObject({ name: 'CameraUnsupported' });
  expect(f.getUserMedia).not.toHaveBeenCalled();
  expect(cameraIssue(new DOMException('Capture unsupported', 'NotSupportedError'))).toBe('unsupported');
  expect(cameraIssue(new DOMException('No device', 'NotFoundError'))).toBe('unavailable');
  expect(cameraIssue(new DOMException('In use', 'NotReadableError'))).toBe('busy');
});
it('switches an ultrawide default to the identified rear main sensor', async () => {
  const f = camera();
  const mainStop = vi.fn();
  const main = {
    getTracks: () => [{ stop: mainStop }],
    getVideoTracks: () => [{ getSettings: () => ({ deviceId: 'main' }) }],
  } as unknown as MediaStream;
  Object.assign(f.stream, { getVideoTracks: () => [{ getSettings: () => ({ deviceId: 'ultra' }) }] });
  Object.assign(navigator.mediaDevices, {
    enumerateDevices: vi.fn().mockResolvedValue([
      { kind: 'videoinput', deviceId: 'ultra', label: 'Back Ultra Wide Camera' },
      { kind: 'videoinput', deviceId: 'main', label: 'Back Wide Camera' },
    ]),
  });
  f.getUserMedia.mockResolvedValueOnce(f.stream).mockResolvedValueOnce(main);
  const abort = new AbortController();
  expect(await requestQrCamera(abort.signal)).toBe(main);
  expect(f.getUserMedia).toHaveBeenLastCalledWith({ audio: false, video: { deviceId: { exact: 'main' } } });
  expect(f.stop).toHaveBeenCalledOnce();
  abort.abort();
  expect(mainStop).toHaveBeenCalledOnce();
});
it('falls back when an exact environment camera is unavailable, but never retries denied permission', async () => {
  const f = camera();
  f.getUserMedia.mockRejectedValueOnce(new DOMException('No rear device', 'OverconstrainedError'));
  await expect(requestQrCamera(new AbortController().signal)).resolves.toBe(f.stream);
  expect(f.getUserMedia).toHaveBeenLastCalledWith({ audio: false, video: { facingMode: { ideal: 'environment' } } });
});
it('keeps the granted camera if device enumeration is unavailable', async () => {
  const f = camera();
  Object.assign(navigator.mediaDevices, { enumerateDevices: vi.fn().mockRejectedValue(new Error('unavailable')) });
  const abort = new AbortController();
  await expect(requestQrCamera(abort.signal)).resolves.toBe(f.stream);
  abort.abort();
  expect(f.stop).toHaveBeenCalledOnce();
});
