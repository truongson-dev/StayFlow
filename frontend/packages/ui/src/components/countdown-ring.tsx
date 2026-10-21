import { RING_STROKE, ringDash, ringGeometry } from '../lib/countdown-ring';
import { useChartPaint } from './chart-palette';
import type { CountdownRingProps } from './countdown-ring.types';
import { CountdownRingFrame } from './countdown-ring-frame';

/**
 * Circular progress with the time left in its middle: a soft track and an arc for the share already used, clockwise
 * from the top. Presentation only; the caller formats the time, owns the clock and supplies every label.
 * The figure is DOM SVG on web; `.native.tsx` draws the same through `react-native-svg`.
 */
export function CountdownRing({ remaining, progress, label, accessibleLabel, size = 150 }: CountdownRingProps) {
  const paint = useChartPaint();
  const { center, radius, circumference } = ringGeometry(size);
  const arc = ringDash(progress, circumference);
  return (
    <CountdownRingFrame
      size={size}
      remaining={remaining}
      label={label}
      accessibleLabel={accessibleLabel}
      figure={
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true" style={{ display: 'block' }}>
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={paint('$operationsTrackThemed')}
            strokeWidth={RING_STROKE}
          />
          {arc && (
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={paint('$actionTextThemed')}
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={`${arc.dash} ${arc.gap}`}
              transform={`rotate(-90 ${center} ${center})`}
            />
          )}
        </svg>
      }
    />
  );
}
