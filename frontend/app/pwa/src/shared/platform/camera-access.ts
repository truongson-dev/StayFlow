import { selectMainCamera } from './main-camera';
export type CameraIssue = 'blocked' | 'unavailable' | 'busy' | 'unsupported' | 'interrupted' | 'decoder';

export function cameraIssue(error: unknown): CameraIssue {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'blocked';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'unavailable';
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy';
  if (name === 'CameraUnsupported' || name === 'NotSupportedError') return 'unsupported';
  if (error instanceof Error && error.message === 'Camera interrupted') return 'interrupted';
  return 'decoder';
}

/** Invoke directly from the user's tap, before imports or any other async work. */
export function requestQrCamera(signal: AbortSignal): Promise<MediaStream> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(
      Object.assign(new Error('Camera unavailable in this browser'), { name: 'CameraUnsupported' }),
    );
  }
  const media = navigator.mediaDevices;
  let remembered: string | undefined;
  try {
    remembered = window.localStorage?.getItem('stayflow-main-camera') ?? undefined;
  } catch {
    /* Storage may be disabled. */
  }
  let stream: MediaStream | undefined;
  const released = new WeakSet<MediaStream>();
  const release = () => {
    if (stream && !released.has(stream)) {
      released.add(stream);
      stream.getTracks().forEach((track) => track.stop());
    }
  };
  const cancelled = () => {
    if (signal.aborted) {
      release();
      throw new DOMException('Camera request cancelled', 'AbortError');
    }
  };
  // The initial request stays synchronous with the tap, including Safari retries.
  const request = media.getUserMedia({
    audio: false,
    video: remembered ? { deviceId: { exact: remembered } } : { facingMode: { exact: 'environment' } },
  });
  const opening = request.catch((error) => {
    if (!['NotFoundError', 'OverconstrainedError'].includes(error?.name)) throw error;
    cancelled();
    return media.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
  });
  return opening.then(async (granted) => {
    stream = granted;
    cancelled();
    signal.addEventListener('abort', release, { once: true });
    try {
      const devices = (await media.enumerateDevices?.().catch(() => [])) ?? [];
      cancelled();
      const current = stream.getVideoTracks?.()[0]?.getSettings?.().deviceId;
      const main = selectMainCamera(devices, current);
      if (main && main.deviceId !== current) {
        release();
        stream = undefined;
        try {
          stream = await media.getUserMedia({ audio: false, video: { deviceId: { exact: main.deviceId } } });
        } catch (error) {
          if (
            !(error instanceof Error) ||
            !['NotFoundError', 'OverconstrainedError', 'NotReadableError'].includes(error.name)
          )
            throw error;
          cancelled();
          stream = await media.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
        }
        cancelled();
      }
      const selected = stream.getVideoTracks?.()[0]?.getSettings?.().deviceId;
      if (selected && main?.deviceId === selected) {
        try {
          window.localStorage?.setItem('stayflow-main-camera', selected);
        } catch {
          /* Best effort. */
        }
      }
      return stream;
    } catch (error) {
      release();
      signal.removeEventListener('abort', release);
      throw error;
    }
  });
}
