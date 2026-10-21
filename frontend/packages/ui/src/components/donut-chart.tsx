import type { CSSProperties } from 'react';
import { donutArcs } from '../lib/chart-scene';
import { useChartPaint } from './chart-palette';
import type { DonutChartProps } from './chart.types';
import { DonutChartFrame } from './donut-chart-frame';
import styles from './donut-chart.module.css';
import { useCountUp } from './use-count-up';

const radius = 42;
const stroke = 14;
const circumference = 2 * Math.PI * radius;

/**
 * Dependency-free SVG donut with the total in its centre and a legend of count and share.
 * The centre text is drawn inside the SVG, so no element is stacked over another.
 */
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
        <svg
          className={styles.figure}
          viewBox="0 0 100 100"
          width={size}
          height={size}
          role="img"
          aria-label={`${totalLabel}: ${total}`}
        >
          <g transform="rotate(-90 50 50)">
            <circle cx="50" cy="50" r={radius} fill="none" stroke={paint('$desktopGrid')} strokeWidth={stroke} />
            {arcs.map((arc) => (
              <circle
                key={arc.key}
                className={styles.segment}
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={colors.get(arc.key)}
                strokeWidth={stroke}
                strokeDasharray={`${arc.length} ${circumference - arc.length}`}
                strokeDashoffset={-arc.offset}
                style={
                  {
                    '--seg-len': arc.length,
                    '--seg-gap': circumference - arc.length,
                    '--seg-circ': circumference,
                    animationDelay: `${arc.delay}ms`,
                    animationDuration: `${arc.duration}ms`,
                  } as CSSProperties
                }
              />
            ))}
          </g>
          <text
            x="50"
            y="50"
            textAnchor="middle"
            fontSize="16"
            fontWeight="700"
            fill={paint('$color')}
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {shown}
          </text>
          <text x="50" y="60" textAnchor="middle" fontSize="6.5" fill={paint('$muted')}>
            {totalLabel}
          </text>
        </svg>
      }
    />
  );
}
