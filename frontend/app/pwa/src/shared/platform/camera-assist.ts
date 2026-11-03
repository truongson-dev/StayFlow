type CameraCapabilities = MediaTrackCapabilities & {
  focusMode?: string[];
  zoom?: { min: number; max: number; step?: number };
};
type CameraConstraints = MediaTrackConstraintSet & { focusMode?: string; zoom?: number };

/** Keep original pixels and map CameraPreview's centered object-fit: cover guide back to the video. */
export function qrScanRegion(width: number, height: number, viewportWidth = width, viewportHeight = height) {
  // The visible guide is 80% of the viewport; keep some quiet-zone margin around it.
  const scale = Math.max(viewportWidth / width, viewportHeight / height);
  const size = Math.max(1, Math.round((Math.min(viewportWidth, viewportHeight) * 0.88) / scale));
  return { x: Math.round((width - size) / 2), y: Math.round((height - size) / 2), width: size, height: size };
}

/** Keep the granted rear camera. Request the default 2x zoom when the device exposes zoom control. */
export async function assistCamera(track: MediaStreamTrack, signal: AbortSignal): Promise<void> {
  const stopped = () => signal.aborted || track.readyState === 'ended';
  if (stopped()) return;
  const capabilities: CameraCapabilities = track.getCapabilities?.() ?? {};
  const constraints: CameraConstraints = {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 24, max: 30 },
  };
  try {
    await track.applyConstraints(constraints);
  } catch {
    /* Retain the granted resolution; image controls can still be applied. */
  }
  if (stopped()) return;
  // Image-capture controls must not be mixed with resolution/frame-rate constraints.
  const controls: CameraConstraints = {};
  if (capabilities.focusMode?.includes('continuous')) controls.focusMode = 'continuous';
  const zoom = capabilities.zoom;
  if (zoom && Number.isFinite(zoom.min) && Number.isFinite(zoom.max) && zoom.max >= zoom.min) {
    const target = Math.min(zoom.max, Math.max(zoom.min, 2));
    const value =
      zoom.step && zoom.step > 0 ? zoom.min + Math.round((target - zoom.min) / zoom.step) * zoom.step : target;
    controls.zoom = Math.min(zoom.max, Math.max(zoom.min, value));
  }
  if (!Object.keys(controls).length) return;
  try {
    await track.applyConstraints({ advanced: [controls] });
  } catch {
    /* Unsupported image controls must not close a functioning camera. */
  }
}
