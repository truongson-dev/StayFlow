import Svg, { Circle, G, Text as SvgText } from 'react-native-svg';
import { donutArcs } from '../lib/chart-scene';
import { useChartPaint } from './chart-palette';
import type { DonutChartProps } from './chart.types';
import { DonutChartFrame } from './donut-chart-frame';
import { useCountUp } from './use-count-up';

const radius = 42;
const stroke = 14;
const circumference = 2 * Math.PI * radius;

/** Native drawing of the same donut through react-native-svg; the total still counts up. */
export function DonutChart({ slices, total, totalLabel, emptyLabel, size = 180 }: DonutChartProps) {
  const paint = useChartPaint();
  const shown = useCountUp(total);
  const arcs = donutArcs(slices, circumference);
  const colors = new Map(slices.map((slice) => [slice.key, paint(slice.color)]));
  return (
    <DonutChartFrame
      slices={slices}
      emptyLabel={emptyLabel}
      size={size}
      figure={
        <Svg viewBox="0 0 100 100" width={size} height={size} accessible accessibilityLabel={`${totalLabel}: ${total}`}>
          <G rotation={-90} origin="50, 50">
            <Circle cx="50" cy="50" r={radius} fill="none" stroke={paint('$desktopGrid')} strokeWidth={stroke} />
            {arcs.map((arc) => (
              <Circle
                key={arc.key}
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={colors.get(arc.key)}
                strokeWidth={stroke}
                strokeDasharray={`${arc.length} ${circumference - arc.length}`}
                strokeDashoffset={-arc.offset}
              />
            ))}
          </G>
          <SvgText x="50" y="50" textAnchor="middle" fontSize="16" fontWeight="700" fill={paint('$color')}>
            {String(shown)}
          </SvgText>
          <SvgText x="50" y="60" textAnchor="middle" fontSize="6.5" fill={paint('$muted')}>
            {totalLabel}
          </SvgText>
        </Svg>
      }
    />
  );
}
