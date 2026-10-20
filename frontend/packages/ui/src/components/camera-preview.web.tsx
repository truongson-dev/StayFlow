import { useEffect, useMemo, useRef, useState, type Ref, type CSSProperties } from 'react';
import { useTheme, YStack } from 'tamagui';
import styles from './camera-preview.module.css';
import { cameraCornerPath, cameraPreviewCorners, type CameraDetection } from './camera-preview-geometry';

export type { CameraDetection } from './camera-preview-geometry';

/** Grid overlay and video share an exact viewport; scanner owns camera and payloads. */
export function CameraPreview({
  videoRef,
  label,
  detection = null,
  maxHeight = 480,
}: {
  videoRef: Ref<HTMLVideoElement>;
  label: string;
  detection?: CameraDetection | null;
  /** Shared preview geometry may adapt to a constrained modal viewport. */
  maxHeight?: CSSProperties['maxHeight'];
}) {
  const theme = useTheme();
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const target = useMemo(() => cameraPreviewCorners(detection, size.width, size.height), [detection, size]);
  const current = useRef(target);
  const [corners, setCorners] = useState(target);
  useEffect(() => {
    const from = current.current;
    const start = performance.now();
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const animate = (now: number) => {
      const progress =
        motion.matches || from.every((p) => p.x === 0 && p.y === 0) ? 1 : Math.min(1, (now - start) / 300);
      const eased = 1 - (1 - progress) ** 3;
      current.current = target.map((point, index) => ({
        x: (from[index]?.x ?? point.x) + (point.x - (from[index]?.x ?? point.x)) * eased,
        y: (from[index]?.y ?? point.y) + (point.y - (from[index]?.y ?? point.y)) * eased,
      }));
      setCorners(current.current);
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return (
    <YStack borderRadius="$radius.surface" overflow="hidden">
      <div ref={viewport} className={styles.viewport} style={{ maxHeight }}>
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          controls={false}
          disablePictureInPicture
          disableRemotePlayback
          controlsList="nodownload nofullscreen noremoteplayback"
          className={styles.video}
          aria-label={label}
        />
        <svg
          className={styles.outline}
          aria-hidden="true"
          focusable="false"
          data-qr-outline={detection ? (detection.accepted ? 'accepted' : 'rejected') : 'searching'}
          viewBox={`0 0 ${size.width || 1} ${size.height || 1}`}
          style={{ gridArea: '1 / 1', width: '100%', height: '100%', minHeight: 0, pointerEvents: 'none', zIndex: 1 }}
        >
          {corners.map((_, index) => (
            <path
              key={index}
              d={cameraCornerPath(corners, index)}
              fill="none"
              stroke={theme.primary.val}
              strokeWidth={detection?.accepted ? 4 : 3}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={detection && !detection.accepted ? '5 4' : undefined}
            />
          ))}
        </svg>
      </div>
    </YStack>
  );
}
