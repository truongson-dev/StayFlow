import type { CSSProperties } from 'react';
import { donutArcs } from '../lib/chart-scene';
import { useChartPaint } from './chart-palette';
import type { DonutChartProps } from './chart.types';
import { DonutChartFrame } from './donut-chart-frame';
import styles from './donut-chart.module.css';
import { useCountUp } from './use-count-up';

/**
 * Dependency-free SVG donut with the total in its centre and a legend of count and share.
 * The centre text is drawn inside the SVG, so no element is stacked over another.
 */
export function DonutChart({
  slices,
  total,
  totalLabel,
  totalDisplay,
  showTotal = true,
  showLegend = true,
  showSlicePercentage = false,
  strokeWidth,
  emptyLabel,
  size = 180,
}: DonutChartProps) {
  const paint = useChartPaint();
  const shown = useCountUp(total);
  const stroke = strokeWidth ?? 14;
  const radius = strokeWidth ? Math.max(10, 50 - stroke / 2 - 2) : 42;
  const circumference = 2 * Math.PI * radius;
  const arcs = donutArcs(slices, circumference);
  const colors = new Map(slices.map((slice) => [slice.key, paint(slice.color)]));
  const sliceMap = new Map(slices.map((slice) => [slice.key, slice]));
  const sum = slices.reduce((acc, s) => acc + Math.max(0, s.value), 0);

  const sliceLabels =
    showSlicePercentage && sum > 0
      ? arcs.flatMap((arc) => {
          const slice = sliceMap.get(arc.key);
          if (!slice || slice.value <= 0) return [];
          const ratio = slice.value / sum;
          if (ratio < 0.05) return [];
          const midDistance = arc.offset + arc.length / 2;
          const angle = (midDistance / circumference) * 2 * Math.PI - Math.PI / 2;
          const textX = 50 + radius * Math.cos(angle);
          const textY = 50 + radius * Math.sin(angle);
          const text =
            slice.sliceLabel ?? `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(ratio * 100)}%`;
          return [{ key: arc.key, x: textX, y: textY, text }];
        })
      : [];

  return (
    <DonutChartFrame
      slices={slices}
      emptyLabel={emptyLabel}
      size={size}
      showLegend={showLegend}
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
          {sliceLabels.map((lbl) => (
            <text
              key={lbl.key}
              x={lbl.x}
              y={lbl.y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={stroke >= 22 ? '7.5' : '5.5'}
              fontWeight="700"
              fill="#ffffff"
            >
              {lbl.text}
            </text>
          ))}
          {showTotal && (
            <>
              <text
                x="50"
                y="50"
                textAnchor="middle"
                fontSize="16"
                fontWeight="700"
                fill={paint('$color')}
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {totalDisplay ?? shown}
              </text>
              <text x="50" y="60" textAnchor="middle" fontSize="6.5" fill={paint('$muted')}>
                {totalLabel}
              </text>
            </>
          )}
        </svg>
      }
    />
  );
}
