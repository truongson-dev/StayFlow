import { useEffect, useRef, useState } from 'react';
import { useConsoleText } from '@/shared/i18n';
import styles from './process-report.module.css';

export interface LineSeries {
  key: string;
  label: string;
  /** CSS colour, such as `var(--primary)`. */
  color: string;
  values: (number | null)[];
  /** Dashed stroke without markers, for a reference line such as a standard. */
  dashed?: boolean;
}

const DEFAULT_WIDTH = 640;
const HEIGHT = 220;
const PAD = { left: 64, right: 12, top: 10, bottom: 26 };
const STEPS = [1, 2, 5, 10, 20, 25, 50, 100];
const MAX_TICKS = 5;
const MAX_LABELS = 7;

/** A round tick step that keeps the axis to a handful of gridlines. */
const tickStep = (max: number) => STEPS.find((step) => max / step <= MAX_TICKS) ?? Math.ceil(max / MAX_TICKS);

/** Lines over a shared axis; a null value breaks the line instead of drawing zero. */
export function ProcessLineChart({
  label,
  labels,
  series,
  area = false,
  markers = false,
  unit = '',
  tips,
  flagged,
}: {
  label: string;
  labels: string[];
  series: LineSeries[];
  /** Fill under the first series. */
  area?: boolean;
  markers?: boolean;
  unit?: string;
  /** Hover text per label for the first series; null or missing leaves that point without one. */
  tips?: (string | null)[];
  /** Days to mark as needing attention: shaded band behind them and an accented point on the first series. */
  flagged?: { label: string; days: boolean[] };
}) {
  const { t } = useConsoleText();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => setWidth(Math.max(240, Math.round(element.clientWidth)) || DEFAULT_WIDTH);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const known = series.flatMap((item) => item.values.filter((value): value is number => value != null));
  if (!labels.length || !known.length) return <p className={styles.muted}>{t('Chưa có số liệu để vẽ biểu đồ.')}</p>;
  const step = tickStep(Math.max(...known));
  const top = Math.ceil(Math.max(...known) / step) * step || step;
  const ticks = Array.from({ length: top / step + 1 }, (_, index) => index * step);
  const plotWidth = width - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (index: number) =>
    PAD.left + (labels.length === 1 ? plotWidth / 2 : (index / (labels.length - 1)) * plotWidth);
  const y = (value: number) => PAD.top + plotHeight - (value / top) * plotHeight;
  const every = Math.ceil(labels.length / MAX_LABELS);
  const runs = (values: (number | null)[]) => {
    const parts: { index: number; value: number }[][] = [[]];
    values.forEach((value, index) => {
      if (value == null) parts.push([]);
      else parts[parts.length - 1]!.push({ index, value });
    });
    return parts.filter((part) => part.length);
  };
  return (
    <div className={styles.chartBox} ref={box}>
      <ul className={styles.chartLegend} aria-label={t('Chú thích')}>
        {series.map((item) => (
          <li key={item.key}>
            <i style={{ background: item.color }} />
            {item.label}
          </li>
        ))}
        {flagged?.days.some(Boolean) && (
          <li>
            <i className={styles.flaggedSwatch} />
            {flagged.label}
          </li>
        )}
      </ul>
      <svg className={styles.lineChart} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={label}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} className={styles.gridLine} />
            <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" className={styles.axisText}>
              {unit ? `${tick} ${unit}` : tick}
            </text>
          </g>
        ))}
        {flagged?.days.map((slow, index) => {
          if (!slow) return null;
          const half = plotWidth / Math.max(labels.length - 1, 1) / 2;
          const left = Math.max(PAD.left, x(index) - half);
          const right = Math.min(width - PAD.right, x(index) + half);
          return (
            <rect
              key={`flag-${index}`}
              x={left}
              y={PAD.top}
              width={right - left}
              height={plotHeight}
              className={styles.flaggedBand}
            />
          );
        })}
        {labels.map((text, index) =>
          index % every === 0 || index === labels.length - 1 ? (
            <text
              key={`${text}-${index}`}
              x={x(index)}
              y={HEIGHT - 6}
              textAnchor={index === labels.length - 1 && index > 0 ? 'end' : 'middle'}
              className={styles.axisText}
            >
              {text}
            </text>
          ) : null,
        )}
        {series.map((item, position) =>
          runs(item.values).map((part) => {
            const points = part.map((point) => `${x(point.index)},${y(point.value)}`).join(' ');
            return (
              <g key={`${item.key}-${part[0]!.index}`} style={{ color: item.color }}>
                {area && position === 0 && (
                  <polygon
                    points={`${x(part[0]!.index)},${y(0)} ${points} ${x(part[part.length - 1]!.index)},${y(0)}`}
                    fill="currentColor"
                    opacity={0.1}
                  />
                )}
                <polyline
                  points={points}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeDasharray={item.dashed ? '6 4' : undefined}
                />
                {markers &&
                  !item.dashed &&
                  part.map((point) =>
                    position === 0 && flagged?.days[point.index] ? (
                      <circle
                        key={point.index}
                        cx={x(point.index)}
                        cy={y(point.value)}
                        r={4}
                        className={styles.flaggedPoint}
                      />
                    ) : (
                      <circle key={point.index} cx={x(point.index)} cy={y(point.value)} r={2.5} fill="currentColor" />
                    ),
                  )}
              </g>
            );
          }),
        )}
        {tips &&
          series[0]?.values.map((value, index) =>
            value == null || !tips[index] ? null : (
              <circle key={`tip-${index}`} cx={x(index)} cy={y(value)} r={9} fill="transparent">
                <title>{tips[index]}</title>
              </circle>
            ),
          )}
      </svg>
    </div>
  );
}
