import { useEffect, useId, useMemo, useRef, useState, type ComponentType } from 'react';
import type { ElkNode } from 'elkjs/lib/elk-api';
import type { IconProps } from '../icons';
import { bpmnTokenColor } from '../lib/bpmn-scene';
import { layoutBranch, NODE_WIDTH, roundedBranchPath } from '../lib/branch-layout';
import { BpmnMapMoveDot } from './bpmn-map-move';
import { GraphViewport, type GraphViewportLabels } from './graph-viewport.web';
import { HeatBadge } from './heat-badge';
import { useBpmnMapPalette } from './bpmn-map-palette';
import type { BpmnMapMove, BpmnMapTone } from './bpmn-map.types';
import styles from './branch-graph.module.css';

export interface BranchGraphNode {
  id: string;
  label: string;
  icon?: ComponentType<IconProps>;
  tone?: BpmnMapTone | null;
  selectable?: boolean;
  detail?: string;
  /** Figures under the label, one per line (value over caption). */
  metrics?: readonly { label: string; value: string; tone?: 'primary' | 'danger' | 'muted' }[];
  tokens?: readonly { id: string; label: string; hue: number; paused?: boolean }[];
}
export interface BranchGraphEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  /** Colours the edge and its label, e.g. a way that is complete or one that lacks data. */
  tone?: BpmnMapTone;
}
/** A token travelling through the nodes it visited, oldest first; nodes this graph does not draw are ignored. */
export interface BranchGraphMove {
  id: string;
  hue: number;
  nodeIds: readonly string[];
  /** An ended case fades out where it stops. */
  ending: 'completed' | 'cancelled' | null;
}

/** Heights ELK reserves and the node is drawn in; a node holds a 40px badge, up to two label lines, then its extras. */
const NODE_HEIGHT = 96;
const DETAIL_HEIGHT = 24;
const METRICS_HEIGHT = 76;

/** Where the badge sits inside a node box: its left and right edges meet the routed edges, its centre is the fallback. */
const BADGE = { left: 48, centre: 70, right: 92, middle: 24 } as const;
type Point = { x: number; y: number };

const nodeHeight = ({ metrics, detail }: Pick<BranchGraphNode, 'metrics' | 'detail'>) =>
  NODE_HEIGHT + (detail ? DETAIL_HEIGHT : 0) + (metrics?.length ? METRICS_HEIGHT : 0);

/** Layout is delegated to ELK. The SVG merely paints DiUI nodes, its routed edges and observed tokens. */
export function BranchGraph({
  label,
  viewportLabels,
  nodes,
  edges,
  selectedId,
  onSelect,
  onTokenSelect,
  moves,
  onMoveEnd,
}: {
  label: string;
  viewportLabels: GraphViewportLabels;
  nodes: readonly BranchGraphNode[];
  edges: readonly BranchGraphEdge[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  onTokenSelect?: (id: string) => void;
  /** Tokens in flight. Each is drawn along the routed edges until `onMoveEnd` reports it; one this graph cannot draw ends at once. */
  moves?: readonly BranchGraphMove[];
  onMoveEnd?: (id: string) => void;
}) {
  const palette = useBpmnMapPalette();
  const marker = useId().replaceAll(':', '');
  const structure = JSON.stringify({
    nodes: nodes.map((node) => ({ id: node.id, height: nodeHeight(node) })),
    edges: edges.map(({ id, source, target, label }) => ({ id, source, target, label })),
  });
  const [state, setState] = useState<{ structure: string; graph?: ElkNode; failed?: boolean }>();
  useEffect(() => {
    let current = true;
    void layoutBranch(JSON.parse(structure)).then(
      (graph) => {
        if (current) setState({ structure, graph });
      },
      () => {
        if (current) setState({ structure, failed: true });
      },
    );
    return () => {
      current = false;
    };
  }, [structure]);
  const graph = state?.structure === structure ? state.graph : undefined;
  const failed = state?.structure === structure && Boolean(state.failed);
  const positions = useMemo(() => new Map(graph?.children?.map((node) => [node.id, node])), [graph]);
  /** The polyline each edge is drawn along, so a travelling token follows exactly the line the eye sees. */
  const routes = useMemo(() => {
    const result = new Map<string, Point[]>();
    for (const edge of graph?.edges ?? []) {
      const model = edges.find((item) => item.id === edge.id);
      const source = model && positions.get(model.source),
        target = model && positions.get(model.target);
      const section = edge.sections?.[0];
      if (!model || !source || !target || !section || result.has(`${model.source}>${model.target}`)) continue;
      result.set(`${model.source}>${model.target}`, [
        { x: source.x! + BADGE.right, y: source.y! + BADGE.middle },
        section.startPoint,
        ...(section.bendPoints ?? []),
        section.endPoint,
        { x: target.x! + BADGE.left, y: target.y! + BADGE.middle },
      ]);
    }
    return result;
  }, [graph, edges, positions]);
  /** Moves split into those drawn here (with their route) and those with fewer than two nodes in this graph. */
  const travel = useMemo(() => {
    const drawn: { move: BpmnMapMove; color: string }[] = [];
    const skipped: string[] = [];
    if (!graph && !failed) return { drawn, skipped };
    for (const move of moves ?? []) {
      const ids = move.nodeIds.filter((id, index, list) => positions.has(id) && list[index - 1] !== id);
      const centre = (id: string) => ({
        x: positions.get(id)!.x! + BADGE.centre,
        y: positions.get(id)!.y! + BADGE.middle,
      });
      // A case that ends where it stands has nowhere to travel, but still fades out in place.
      if (ids.length < 2 && !(ids.length === 1 && move.ending)) {
        skipped.push(move.id);
        continue;
      }
      const points: Point[] = ids.length === 1 ? [centre(ids[0]!)] : [];
      ids.slice(1).forEach((id, index) => {
        const from = ids[index]!;
        const leg = routes.get(`${from}>${id}`) ?? [centre(from), centre(id)];
        points.push(...(points.length ? leg.slice(1) : leg));
      });
      drawn.push({
        move: { id: move.id, hue: move.hue, ending: move.ending, points, hops: Math.max(1, ids.length - 1) },
        color: bpmnTokenColor(palette, move.hue),
      });
    }
    return { drawn, skipped };
  }, [graph, failed, moves, positions, routes, palette]);
  const moveEnded = useRef(onMoveEnd);
  useEffect(() => {
    moveEnded.current = onMoveEnd;
  }, [onMoveEnd]);
  useEffect(() => {
    travel.skipped.forEach((id) => moveEnded.current?.(id));
  }, [travel.skipped]);
  if (failed) return <p role="status">Chưa bố trí được nhánh. Hãy chọn lại bước để thử lại.</p>;
  if (!graph) return <p role="status">Đang bố trí các bước…</p>;
  const color = (node: BranchGraphNode | undefined) =>
    node?.tone ? palette.tones[node.tone].stroke : (palette.calm?.stroke ?? palette.border);
  return (
    <GraphViewport label={label} labels={viewportLabels} width={graph.width!} height={graph.height!}>
      {(width, height) => (
        <svg width={width} height={height} viewBox={`0 0 ${graph.width} ${graph.height}`} className={styles.graph}>
          <defs>
            <marker id={marker} viewBox="0 0 8 8" refX={7} refY={4} markerWidth={6} markerHeight={6} orient="auto">
              <path d="M1 1L7 4L1 7" fill="none" stroke="context-stroke" strokeWidth={1.3} />
            </marker>
          </defs>
          {graph.edges?.flatMap((edge) => {
            const model = edges.find((item) => item.id === edge.id);
            const source = model && positions.get(model.source),
              target = model && positions.get(model.target);
            if (!source || !target) return [];
            return (
              edge.sections?.map((section, index) => {
                const points = [
                  { x: source.x! + BADGE.right, y: source.y! + BADGE.middle },
                  section.startPoint,
                  ...(section.bendPoints ?? []),
                  section.endPoint,
                  { x: target.x! + BADGE.left, y: target.y! + BADGE.middle },
                ];
                const edgeLabel = edge.labels?.[0];
                return (
                  <g key={`${edge.id}:${index}`}>
                    <path
                      d={roundedBranchPath(points)}
                      fill="none"
                      stroke={
                        model?.tone
                          ? palette.tones[model.tone].stroke
                          : color(nodes.find((node) => node.id === model!.target))
                      }
                      strokeWidth={2}
                      markerEnd={`url(#${marker})`}
                    />
                    {model?.label && edgeLabel && (
                      <text
                        x={(edgeLabel.x ?? 0) + (edgeLabel.width ?? 0) / 2}
                        y={(edgeLabel.y ?? 0) + 12}
                        textAnchor="middle"
                        className={styles.edgeLabel}
                        stroke={palette.surface}
                        strokeWidth={4}
                        paintOrder="stroke"
                        style={model.tone ? { fill: palette.tones[model.tone].stroke } : undefined}
                      >
                        <title>{model.label}</title>
                        {model.label.length > 24 ? `${model.label.slice(0, 23)}…` : model.label}
                      </text>
                    )}
                  </g>
                );
              }) ?? []
            );
          })}
          {nodes.map((node) => {
            const position = positions.get(node.id);
            if (!position) return null;
            const tokens = node.tokens?.slice(0, 4) ?? [];
            return (
              <g key={node.id}>
                <foreignObject x={position.x ?? 0} y={position.y ?? 0} width={NODE_WIDTH} height={nodeHeight(node)}>
                  <button
                    type="button"
                    className={styles.node}
                    aria-pressed={selectedId === node.id}
                    disabled={node.selectable === false}
                    onClick={() => onSelect?.(node.id)}
                  >
                    <HeatBadge icon={node.icon} tone={node.tone} size={40} />
                    <span>{node.label}</span>
                    {node.detail && <small>{node.detail}</small>}
                    {node.metrics?.map((metric) => (
                      <span className={styles.metric} key={metric.label} data-tone={metric.tone}>
                        <b>{metric.value}</b>
                        <small>{metric.label}</small>
                      </span>
                    ))}
                  </button>
                </foreignObject>
                {tokens.map((token, index) => (
                  <g
                    key={token.id}
                    role="button"
                    tabIndex={0}
                    className={styles.token}
                    aria-label={token.label}
                    onClick={() => onTokenSelect?.(token.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onTokenSelect?.(token.id);
                      }
                    }}
                    transform={`translate(${position.x! + BADGE.centre + (index - (tokens.length - 1) / 2) * 13} ${position.y! + 2})`}
                  >
                    <title>{token.label}</title>
                    <circle
                      r={6}
                      fill={palette.tokens[Math.abs(token.hue) % palette.tokens.length] ?? palette.primary}
                      stroke={palette.surface}
                      strokeWidth={2}
                    />
                    {token.paused && <path d="M-2 -3V3M2 -3V3" stroke={palette.surface} strokeWidth={1.5} />}
                  </g>
                ))}
              </g>
            );
          })}
          {travel.drawn.map(({ move, color: fill }) => (
            <BpmnMapMoveDot
              key={move.id}
              move={move}
              color={fill}
              ring={palette.surface}
              danger={palette.tones.danger.stroke}
              onEnd={onMoveEnd}
            />
          ))}
        </svg>
      )}
    </GraphViewport>
  );
}
