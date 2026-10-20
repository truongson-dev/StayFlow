import Svg, { Circle } from 'react-native-svg';
import { RING_STROKE, ringDash, ringGeometry } from '../lib/countdown-ring';
import { useChartPaint } from './chart-palette';
import type { CountdownRingProps } from './countdown-ring.types';
import { CountdownRingFrame } from './countdown-ring-frame';

/** Native drawing of the same ring through react-native-svg; the text and its frame are shared with the web one. */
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
        <Svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
          <Circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={paint('$operationsTrackThemed')}
            strokeWidth={RING_STROKE}
          />
          {arc && (
            <Circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={paint('$actionTextThemed')}
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={`${arc.dash} ${arc.gap}`}
              rotation={-90}
              origin={`${center}, ${center}`}
            />
          )}
        </Svg>
      }
    />
  );
}
