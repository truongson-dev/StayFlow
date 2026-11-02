import { useConsoleText } from '@/shared/i18n';
import type { StaffPerformanceItem } from '@repo/entities/process-map';
import { useEffect, useId, useRef, useState } from 'react';
import { areaPath, smoothPath } from '../model/chart-curve';
import { peakPoint } from '../model/staff-performance-view';
import styles from './staff-performance.module.css';

const HEIGHT = 200;
const PAD = { left: 38, right: 12, top: 34, bottom: 24 };
const LABELS = 6;
const TICKS = [100, 50, 0];
const CALLOUT = { width: 120, height: 22 };

/** Width of an element, kept current as its container resizes. */
function useWidth() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry?.contentRect.width ?? 0)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * The capacity over the window as a smooth area. The busiest moment carries a callout; pointing at the chart reads
 * any other moment.
 */
export function StaffLoadChart({
  person,
  label,
  formatTick,
  formatPoint,
}: {
  person: StaffPerformanceItem;
  label: string;
  formatTick: (instant: string) => string;
  formatPoint: (instant: string) => string;
}) {
  const { t } = useConsoleText();
  const [ref, width] = useWidth();
  const [hovered, setHovered] = useState<number | null>(null);
  const gradient = `load-${useId().replace(/:/g, '')}`;
  const { series } = person;
  if (!series.length) return <p className={styles.muted}>{t('Chưa có số liệu công suất trong khoảng này.')}</p>;
  const peak = peakPoint(person);
  const plotWidth = Math.max(width - PAD.left - PAD.right, 0);
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const xAt = (index: number) =>
    PAD.left + (series.length === 1 ? plotWidth / 2 : (index / (series.length - 1)) * plotWidth);
  const yAt = (percent: number) => PAD.top + (1 - Math.min(Math.max(percent, 0), 100) / 100) * plotHeight;
  const points = series.map((point, index) => ({ x: xAt(index), y: yAt(point.loadPercent) }));
  const baseline = yAt(0);
  const peakIndex = peak ? series.indexOf(peak) : -1;
  const active = hovered ?? (peakIndex >= 0 ? peakIndex : null);
  const activePoint = active == null ? undefined : series[active];
  const every = Math.max(1, Math.ceil(series.length / LABELS));
  const callout = activePoint && active != null && points[active];
  const calloutX = callout ? Math.min(Math.max(callout.x - CALLOUT.width / 2, 2), width - CALLOUT.width - 2) : 0;

  return (
    <figure className={styles.chart} aria-label={label}>
      <div ref={ref} className={styles.plot}>
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            viewBox={`0 0 ${width} ${HEIGHT}`}
            onPointerLeave={() => setHovered(null)}
            onPointerMove={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              const ratio = plotWidth > 0 ? (event.clientX - box.left - PAD.left) / plotWidth : 0;
              setHovered(Math.min(Math.max(Math.round(ratio * (series.length - 1)), 0), series.length - 1));
            }}
          >
            <defs>
              <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" className={styles.areaTop} />
                <stop offset="100%" className={styles.areaBottom} />
              </linearGradient>
            </defs>
            {TICKS.map((tick) => (
              <text key={tick} className={styles.tick} x={PAD.left - 8} y={yAt(tick) + 4} textAnchor="end">
                {tick}%
              </text>
            ))}
            {series.length > 1 && (
              <>
                <path className={styles.area} d={areaPath(points, baseline)} fill={`url(#${gradient})`} />
                <path className={styles.line} d={smoothPath(points)} pathLength={1} />
              </>
            )}
            {callout && activePoint && active != null && (
              <g>
                <line className={styles.cursor} x1={callout.x} x2={callout.x} y1={PAD.top} y2={baseline} />
                <circle className={styles.focus} cx={callout.x} cy={callout.y} r={5} />
                <g transform={`translate(${calloutX} ${PAD.top - CALLOUT.height - 8})`}>
                  <rect className={styles.callout} width={CALLOUT.width} height={CALLOUT.height} rx={11} />
                  <text
                    className={styles.calloutText}
                    x={CALLOUT.width / 2}
                    y={CALLOUT.height / 2 + 4}
                    textAnchor="middle"
                  >
                    {t('{0}% lúc {1}', activePoint.loadPercent, formatPoint(activePoint.at))}
                  </text>
                </g>
              </g>
            )}
            {series.length > 1 && <circle className={styles.live} cx={points.at(-1)!.x} cy={points.at(-1)!.y} r={4} />}
            {series.map((point, index) =>
              index % every === 0 ? (
                <text
                  key={point.at}
                  className={styles.tick}
                  x={points[index]!.x}
                  y={HEIGHT - 6}
                  textAnchor={index === 0 ? 'start' : points[index]!.x > width - 36 ? 'end' : 'middle'}
                >
                  {formatTick(point.at)}
                </text>
              ) : null,
            )}
          </svg>
        )}
      </div>
    </figure>
  );
}
