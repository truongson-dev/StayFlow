import { assistCamera, qrScanRegion } from './camera-assist';
import { requestQrCamera } from './camera-access';
import { prepareQrDecoder, type QrDecoder } from './qr-decoder';
import type { QrGuidance } from './qr-quality-analysis';

export interface QrDetection {
  corners: ReadonlyArray<{ x: number; y: number }>;
  frameWidth: number;
  frameHeight: number;
  mirrored: boolean;
  accepted: boolean;
}

interface ScannerOptions {
  signal: AbortSignal;
  stream?: MediaStream;
  decoder?: Promise<QrDecoder>;
  qualityHints?: boolean;
  onQuality?: (quality: QrGuidance) => void;
  accepts: (raw: string) => boolean;
  onResult: (raw: string) => void;
  onDetection: (detection: QrDetection | null) => void;
  onError: (error: unknown) => void;
}

/** Camera and decoder lifecycle only; each caller owns its QR payload parser. */
export async function startQrScanner(video: HTMLVideoElement, options: ScannerOptions): Promise<void> {
  const { signal, accepts, onResult, onDetection, onError } = options;
  let stream = options.stream;
  let engine: QrDecoder | undefined;
  const decoderAbort = new AbortController();
  let stopped = false;
  let accepted = false;
  let finish: ReturnType<typeof setTimeout> | undefined;
  let reset: ReturnType<typeof setTimeout> | undefined;
  let next: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    decoderAbort.abort();
    clearTimeout(finish);
    clearTimeout(reset);
    clearTimeout(next);
    signal.removeEventListener('abort', stop);
    document.removeEventListener('visibilitychange', hidden);
    stream?.getVideoTracks().forEach((track) => track.removeEventListener?.('ended', interrupted));
    stream?.getTracks().forEach((track) => track.stop());
    engine?.stop();
    video.pause();
    video.srcObject = null;
  };
  const interrupted = () => {
    if (stopped) return;
    stop();
    if (!signal.aborted) onError(new Error('Camera interrupted'));
  };
  const hidden = () => {
    if (document.hidden) interrupted();
  };
  signal.addEventListener('abort', stop, { once: true });
  document.addEventListener('visibilitychange', hidden);
  if (signal.aborted) {
    stop();
    return;
  }
  try {
    const prepared = (options.decoder ?? prepareQrDecoder(decoderAbort.signal)).then((value) => {
      if (stopped) value.stop();
      else engine = value;
      return value;
    });
    // Observe initialization immediately while camera acquisition is pending.
    void prepared.catch(() => {});
    stream ??= await requestQrCamera(signal);
    if (stopped) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    stream.getVideoTracks().forEach((track) => track.addEventListener?.('ended', interrupted, { once: true }));
    const track = stream.getVideoTracks()[0];
    if (track) await assistCamera(track, signal);
    if (stopped) return;
    // Configure inline presentation before attaching a live stream: WebKit can
    // otherwise choose native video presentation as the first frame arrives.
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.controls = false;
    video.disablePictureInPicture = true;
    video.disableRemotePlayback = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.srcObject = stream;
    await video.play();
    if (stopped) return;
    engine = await prepared;
    if (stopped) {
      return;
    }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas unavailable');
    let qualitySince = 0;
    let pendingQuality: QrGuidance = 'ready';
    let frame = 0;
    const scan = async () => {
      if (stopped || accepted) return;
      const frameStarted = performance.now();
      const scheduleNext = () => {
        if (!stopped && !accepted)
          next = setTimeout(() => void scan(), Math.max(0, 100 - (performance.now() - frameStarted)));
      };
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (video.readyState >= 2 && width > 0 && height > 0) {
        // Read the current geometry for every frame, never the SDK's cached ROI.
        // Periodically include the whole frame for QR codes outside the guide.
        const region =
          ++frame % 5 === 0
            ? { x: 0, y: 0, width, height }
            : qrScanRegion(width, height, video.clientWidth || width, video.clientHeight || height);
        let result: { data: string; cornerPoints: Array<{ x: number; y: number }> } | undefined;
        const scale = Math.min(
          1,
          1920 / Math.max(region.width, region.height),
          Math.sqrt(2073600 / (region.width * region.height)),
        );
        canvas.width = Math.max(1, Math.round(region.width * scale));
        canvas.height = Math.max(1, Math.round(region.height * scale));
        let image: ImageData;
        try {
          context.drawImage(video, region.x, region.y, region.width, region.height, 0, 0, canvas.width, canvas.height);
          image = context.getImageData(0, 0, canvas.width, canvas.height);
        } catch {
          scheduleNext();
          return;
        }
        try {
          const decoded = await engine!.read(image, options.qualityHints ?? false);
          if (stopped) return;
          if (video.videoWidth !== width || video.videoHeight !== height) {
            scheduleNext();
            return;
          }
          const guidance = decoded.guidance ?? 'ready';
          if (guidance !== pendingQuality) {
            pendingQuality = guidance;
            qualitySince = performance.now();
          }
          if (performance.now() - qualitySince > 600) options.onQuality?.(guidance);
          // Keep looking through all results: an unrelated QR must not hide a valid CCCD.
          let chosen = decoded.codes[0];
          for (const code of decoded.codes) {
            if (accepts(code.data)) {
              chosen = code;
              accepted = true;
              break;
            }
          }
          if (chosen)
            result = {
              data: chosen.data,
              cornerPoints: chosen.cornerPoints.map((point) => ({
                x: point.x / scale + region.x,
                y: point.y / scale + region.y,
              })),
            };
        } catch (error) {
          if (stopped) return;
          // Worker failures are terminal and recoverable via the existing retry UI.
          stop();
          if (!signal.aborted) onError(error);
          return;
        }
        if (stopped) return;
        // A result decoded across a resolution change has obsolete coordinates.
        if (result && video.videoWidth === width && video.videoHeight === height) {
          clearTimeout(reset);
          onDetection({
            corners: result.cornerPoints,
            frameWidth: width,
            frameHeight: height,
            mirrored: false,
            accepted,
          });
          if (accepted) {
            try {
              navigator.vibrate?.(40);
            } catch {
              /* Device/browser policies may disable tactile feedback. */
            }
            video.pause();
            // Preserve the original 300 ms corner animation and a brief settled view.
            finish = setTimeout(() => {
              stop();
              if (!signal.aborted) onResult(result.data);
            }, 450);
            return;
          }
          reset = setTimeout(() => onDetection(null), 650);
        }
      }
      // At most one decode in flight; slow devices do not accumulate work.
      scheduleNext();
    };
    void scan();
  } catch (error) {
    stop();
    if (!signal.aborted) onError(error);
  }
}
