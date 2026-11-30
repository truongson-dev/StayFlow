import { useId } from 'react';
import { metricPlot, type MetricPoint } from '../lib/metric-plot';
import styles from './metric-chart.module.css';

export type { MetricPoint } from '../lib/metric-plot';

/** Presentation only: signed values, zero baseline and null gaps. Callers own units, labels and aggregation. */
export function MetricChart({
  label,
  points,
  formatValue,
  formatAxis = formatValue,
  mode = 'line',
  scaleMax,
  emptyMessage,
}: {
  label: string;
  points: readonly MetricPoint[];
  formatValue: (value: number) => string;
  formatAxis?: (value: number) => string;
  mode?: 'line' | 'bars';
  /** Bars only: the value a full track stands for (100 for percentages), so a bar is never longer than its value says. */
  scaleMax?: number;
  emptyMessage: string;
}) {
  const id = useId();
  const plot = metricPlot(points);
  if (!plot.positions.some(Boolean)) return <p className={styles.empty}>{emptyMessage}</p>;
  if (mode === 'bars') {
    const span = (scaleMax !== undefined ? Math.max(scaleMax, plot.max) : plot.max) - plot.min;
    const zero = (-plot.min / span) * 100;
    return (
      <ul className={styles.bars} aria-label={label}>
        {points.map((point) => {
          const value = point.value !== null && Number.isFinite(point.value) ? point.value : null;
          const end = value === null ? zero : ((value - plot.min) / span) * 100;
          return (
            <li key={point.key} className={styles.barRow}>
              <span className={styles.barLabel} title={point.label}>
                {point.label}
              </span>
              <svg viewBox="0 0 100 12" preserveAspectRatio="none" className={styles.barTrack} aria-hidden="true">
                <rect width="100" height="12" rx="2" className={styles.track} />
                {value !== null && (
                  <rect
                    x={Math.min(zero, end)}
                    width={Math.abs(end - zero)}
                    height="12"
                    rx="2"
                    className={value < 0 ? styles.negative : styles.fill}
                  />
                )}
                {plot.min < 0 && <line x1={zero} x2={zero} y1="0" y2="12" className={styles.axis} />}
              </svg>
              <span className={styles.barValue}>{value === null ? '—' : formatValue(value)}</span>
            </li>
          );
        })}
      </ul>
    );
  }
  const labelIndices = new Set(
    Array.from({ length: Math.min(7, points.length) }, (_, index) =>
      Math.round((index * (points.length - 1)) / Math.max(1, Math.min(7, points.length) - 1)),
    ),
  );
  return (
    <div className={styles.scroll} tabIndex={0} role="region" aria-label={label}>
      <svg viewBox="0 0 660 234" className={styles.line} role="img" aria-labelledby={id}>
        <title id={id}>{label}</title>
        <g transform="translate(78,12)">
          {plot.ticks.map((tick, index) => (
            <g key={index}>
              <line x1="0" x2="560" y1={tick.y} y2={tick.y} className={styles.grid} />
              <text x="-10" y={tick.y + 4} textAnchor="end" className={styles.tick}>
                {formatAxis(tick.value)}
              </text>
            </g>
          ))}
          <line x1="0" x2="560" y1={plot.zero} y2={plot.zero} className={styles.axis} />
          <path d={plot.path} className={styles.path} />
          {plot.positions.map(
            (position, index) =>
              position && (
                <g key={position.point.key}>
                  <circle cx={position.x} cy={position.y} r={points.length > 60 ? 2 : 3.5} className={styles.fill}>
                    <title>
                      {position.point.label}: {formatValue(position.point.value ?? 0)}
                    </title>
                  </circle>
                  {labelIndices.has(index) && (
                    <text
                      x={position.x}
                      y="207"
                      textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}
                      className={styles.tick}
                    >
                      {position.point.axisLabel ?? position.point.label}
                    </text>
                  )}
                </g>
              ),
          )}
        </g>
      </svg>
    </div>
  );
}
