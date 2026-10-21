import { useId, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import type { IconProps } from '../icons';
import type { BpmnMapTone } from './bpmn-map.types';
import { HeatBadge } from './heat-badge';
import { useBpmnMapPalette } from './bpmn-map-palette';
import { BpmnMapMoveDot } from './bpmn-map-move';
import styles from './activity-rail.module.css';

export interface ActivityRailToken {
  id: string;
  label: string;
  hue?: number;
  paused?: boolean;
}
export interface ActivityRailItem {
  id: string;
  label: string;
  icon?: ComponentType<IconProps>;
  tone?: BpmnMapTone | null;
  value?: string;
  detail?: string;
  /** Figures shown under the stage instead of `value`; `tone` colours the figure. */
  metrics?: readonly { label: string; value: string; tone?: 'primary' | 'danger' }[];
  /** Short tag under the figures, e.g. a stage that runs slow. */
  badge?: string;
  tokens?: readonly ActivityRailToken[];
}
/** The line from a stage to the next one, painted by what happens between them instead of by the two stages. */
export interface ActivityRailConnector {
  /** Colour of the line; null paints it neutral. */
  tone: BpmnMapTone | null;
  /** Plain words saying what the colour means, shown as tooltip and read aloud so the colour never stands alone. */
  label: string;
}
export interface ActivityRailMove {
  id: string;
  hue: number;
  stageIds: string[];
  ending: 'completed' | 'cancelled' | null;
}
interface RailGeometry {
  width: number;
  height: number;
  centers: Record<string, { x: number; y: number }>;
}

/** A reading line with the existing BPMN token renderer. Motion is supplied by actual snapshot transitions. */
export function ActivityRail({
  label,
  items,
  selectedId,
  onSelect,
  onActivate,
  onTokenSelect,
  renderExtra,
  connectors,
  moves = [],
  onMoveEnd,
}: {
  label: string;
  items: readonly ActivityRailItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  /** Double click or Enter on a stage; the stage is selected first, so the host can open its detail for `id`. */
  onActivate?: (id: string) => void;
  onTokenSelect?: (id: string) => void;
  renderExtra?: (item: ActivityRailItem) => ReactNode;
  /** Lines by the id of the stage they leave; a stage without an entry keeps the blend of its two neighbours. */
  connectors?: Readonly<Record<string, ActivityRailConnector>>;
  moves?: readonly ActivityRailMove[];
  onMoveEnd?: (id: string) => void;
}) {
  const palette = useBpmnMapPalette();
  const railId = useId().replaceAll(':', '');
  const canvas = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<RailGeometry | null>(null);
  const order = items.map((item) => item.id).join('|');
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const measure = () => {
      const bounds = element.getBoundingClientRect();
      const centers: RailGeometry['centers'] = {};
      element.querySelectorAll<HTMLElement>('[data-stage-face]').forEach((face) => {
        const id = face.dataset.stageFace;
        if (!id) return;
        const rect = face.getBoundingClientRect();
        centers[id] = { x: rect.left - bounds.left + rect.width / 2, y: rect.top - bounds.top + rect.height / 2 };
      });
      const next = { width: bounds.width, height: bounds.height, centers };
      setGeometry((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [order]);
  useEffect(() => {
    if (geometry)
      moves.filter((move) => !move.stageIds.some((id) => geometry.centers[id])).forEach((move) => onMoveEnd?.(move.id));
  }, [moves, geometry, onMoveEnd]);
  const activate = (id: string) => {
    if (id !== selectedId) onSelect(id);
    onActivate?.(id);
  };
  const ink = (item: ActivityRailItem) =>
    item.tone ? palette.tones[item.tone].stroke : (palette.calm?.stroke ?? palette.border);
  const color = (hue = 0) => palette.tokens[Math.abs(hue) % Math.max(1, palette.tokens.length)] ?? palette.primary;
  return (
    <div className={styles.viewport} role="region" aria-label={label} tabIndex={0}>
      <div className={styles.canvas} ref={canvas}>
        <div className={styles.rail}>
          {items.map((item) => (
            <div className={styles.stage} key={item.id}>
              <button
                type="button"
                className={styles.select}
                onClick={() => onSelect(item.id)}
                onDoubleClick={onActivate && (() => activate(item.id))}
                onKeyDown={
                  onActivate &&
                  ((event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    activate(item.id);
                  })
                }
                aria-pressed={item.id === selectedId}
              >
                <span className={styles.face} data-stage-face={item.id} data-tone={item.tone ?? 'unknown'}>
                  <HeatBadge icon={item.icon} tone={item.tone} size={48} glow />
                </span>
                <strong>{item.label}</strong>
                {item.metrics ? (
                  <span className={styles.metrics}>
                    {item.metrics.map((metric) => (
                      <span className={styles.metric} key={metric.label} data-tone={metric.tone}>
                        <b>{metric.value}</b>
                        <small>{metric.label}</small>
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className={styles.value}>
                    {item.value}
                    {item.detail && <em> · {item.detail}</em>}
                  </span>
                )}
                {item.badge && <span className={styles.badge}>{item.badge}</span>}
              </button>
              {renderExtra?.(item)}
            </div>
          ))}
        </div>
        {geometry && (
          <svg
            className={styles.motion}
            width={geometry.width}
            height={geometry.height}
            viewBox={`0 0 ${geometry.width} ${geometry.height}`}
            aria-label="Vị trí lượt xử lý"
          >
            {items.slice(0, -1).map((item, index) => {
              const next = items[index + 1]!;
              const from = geometry.centers[item.id],
                to = geometry.centers[next.id];
              if (!from || !to) return null;
              const id = `${railId}-${index}`;
              const middle = (from.x + to.x) / 2;
              const connector = connectors?.[item.id];
              const line = `M${from.x + 25} ${from.y}L${to.x - 25} ${to.y}`;
              return (
                <g key={id} role={connector ? 'img' : undefined} aria-label={connector?.label}>
                  {connector ? (
                    <>
                      <title>{connector.label}</title>
                      <path d={line} className={styles.connectorHit} fill="none" strokeWidth={16} />
                    </>
                  ) : (
                    <defs>
                      <linearGradient
                        id={id}
                        x1={from.x}
                        x2={to.x}
                        y1={from.y}
                        y2={to.y}
                        gradientUnits="userSpaceOnUse"
                      >
                        <stop offset="0%" stopColor={ink(item)} />
                        <stop offset="100%" stopColor={ink(next)} />
                      </linearGradient>
                    </defs>
                  )}
                  <path
                    d={line}
                    fill="none"
                    stroke={connector ? ink({ ...item, tone: connector.tone }) : `url(#${id})`}
                    strokeWidth={4}
                    strokeLinecap="round"
                  />
                  <path
                    d={`M${middle - 3} ${from.y - 3}L${middle + 1} ${from.y}L${middle - 3} ${from.y + 3}`}
                    fill="none"
                    stroke={palette.surface}
                    strokeWidth={1.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              );
            })}
            {items.flatMap((item) => {
              const center = geometry.centers[item.id];
              if (!center) return [];
              const shown = item.tokens?.slice(0, 5) ?? [];
              return shown.map((token, index) => (
                <g
                  key={`${item.id}:${token.id}`}
                  role="button"
                  tabIndex={0}
                  aria-label={token.label}
                  className={styles.standingToken}
                  transform={`translate(${center.x + (index - (shown.length - 1) / 2) * 13} ${center.y - 25})`}
                  onClick={() => onTokenSelect?.(token.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onTokenSelect?.(token.id);
                    }
                  }}
                >
                  <title>{token.label}</title>
                  <circle r={6} fill={color(token.hue)} stroke={palette.surface} strokeWidth={2} />
                  {token.paused && <path d="M-2 -3V3M2 -3V3" stroke={palette.surface} strokeWidth={1.5} />}
                </g>
              ));
            })}
            {moves.map((move) => (
              <BpmnMapMoveDot
                key={move.id}
                move={{
                  ...move,
                  points: move.stageIds.flatMap((id) => (geometry.centers[id] ? [geometry.centers[id]!] : [])),
                  hops: Math.max(1, move.stageIds.length - 1),
                }}
                color={color(move.hue)}
                ring={palette.surface}
                danger={palette.tones.danger.stroke}
                onEnd={onMoveEnd}
              />
            ))}
          </svg>
        )}
      </div>
    </div>
  );
}
