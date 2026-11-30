import type { BpmnMapBounds, BpmnMapEdge, BpmnMapNode, BpmnMapToken, BpmnMapTone } from '../components/bpmn-map.types';

export interface BpmnScenePalette {
  surface: string;
  border: string;
  text: string;
  muted: string;
  primary: string;
  onPrimary: string;
  /** Label color on a toned fill; tone surfaces stay light in both themes. */
  onTone: string;
  tones: Record<BpmnMapTone, { fill: string; stroke: string }>;
  /** Quiet brand tint for steps whose heat is not available. */
  calm?: { fill: string; stroke: string };
  /** Case colors, indexed by a token's hue. */
  tokens: readonly string[];
}
interface Paint {
  fill: string;
  stroke: string;
  strokeWidth: number;
}
/** Flat paint list: both SVG renderers map one op to one element, in order. */
export type BpmnSceneOp = { key: string; targetId?: string } & (
  | ({ tag: 'rect'; x: number; y: number; width: number; height: number; rx: number } & Paint)
  | ({ tag: 'circle'; cx: number; cy: number; r: number } & Paint)
  | ({ tag: 'path'; d: string } & Paint)
  | {
      tag: 'text';
      x: number;
      y: number;
      text: string;
      fontSize: number;
      fill: string;
      anchor: 'start' | 'middle';
      weight: '400' | '600';
      rotate?: number;
    }
);
export interface BpmnScene {
  viewBox: string;
  width: number;
  height: number;
  ops: BpmnSceneOp[];
}
export interface BpmnSceneInput {
  nodes: BpmnMapNode[];
  edges: BpmnMapEdge[];
  palette: BpmnScenePalette;
  tones?: Record<string, BpmnMapTone>;
  counts?: Record<string, number>;
  tokens?: Record<string, BpmnMapToken[]>;
  selectedId?: string | null;
}

const margin = 16;
const fontSize = 11;
const lineHeight = 14;
/**
 * Least a fitted diagram is shrunk to: its 11-unit labels still read at 9 px (R7-15). Below it the diagram keeps this
 * size and scrolls sideways instead of shrinking into unreadable text.
 */
export const bpmnFitMinScale = 9 / fontSize;
const containers = new Set(['participant', 'lane']);
/** Standing tokens drawn on one node before the rest collapse into a "+N" pill. */
export const maxBpmnTokensPerNode = 5;
export const bpmnTokenRadius = 6;
const tokenGap = 15;
export function bpmnTokenColor(palette: BpmnScenePalette, hue: number): string {
  return palette.tokens[Math.abs(Math.trunc(hue)) % Math.max(1, palette.tokens.length)] ?? palette.primary;
}
export const bpmnMoveTiming = { hopMs: 400, fadeMs: 400, cancelFadeMs: 1200 } as const;
/** Route points with their share of the travel time, so a token keeps one speed over long and short segments. */
export function bpmnMoveFrames(
  points: readonly { x: number; y: number }[],
): { x: number; y: number; offset: number }[] {
  const lengths = points
    .slice(1)
    .map((point, index) =>
      Math.hypot(point.x - (points[index]?.x ?? point.x), point.y - (points[index]?.y ?? point.y)),
    );
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let run = 0;
  return points.map((point, index) => {
    if (index > 0) run += lengths[index - 1] ?? 0;
    return { ...point, offset: total === 0 ? (points.length < 2 ? 0 : index / (points.length - 1)) : run / total };
  });
}
const gatewayMarks: Record<string, string> = {
  exclusiveGateway: '×',
  parallelGateway: '+',
  inclusiveGateway: '○',
  eventBasedGateway: '◇',
  complexGateway: '✱',
};

/** SVG text does not wrap; the width estimate only has to keep labels inside their box. */
export function wrapBpmnLabel(text: string, width: number, height: number): string[] {
  const limit = Math.max(4, Math.floor(width / (fontSize * 0.56)));
  const maxLines = Math.max(1, Math.floor(height / lineHeight));
  const lines: string[] = [];
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= limit) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  const fitted = lines.map((line) => (line.length > limit ? `${line.slice(0, limit - 1)}…` : line));
  if (fitted.length <= maxLines) return fitted;
  const kept = fitted.slice(0, maxLines);
  const tail = kept[maxLines - 1] ?? '';
  kept[maxLines - 1] = `${tail.slice(0, Math.max(1, limit - 1)).replace(/…$/, '')}…`;
  return kept;
}

/** Narrowest an outside label (of an event, gateway or flow) wraps at, and the most lines it takes. */
const outsideLabelWidth = 120;
const outsideLabelLines = 4;

/**
 * Where an outside label is drawn. As in bpmn.io, the modeller's label box only anchors it: the text keeps its top
 * and centre, wraps at no less than {@link outsideLabelWidth} and grows downwards, so a short box never cuts an event,
 * gateway or flow name to "Khách chọn…" (R6-web-15).
 */
export function outsideLabelBox(text: string, anchor: BpmnMapBounds): BpmnMapBounds {
  const width = Math.max(anchor.width, outsideLabelWidth);
  const lines = wrapBpmnLabel(text, width, outsideLabelLines * lineHeight).length;
  return { x: anchor.x + anchor.width / 2 - width / 2, y: anchor.y, width, height: Math.max(1, lines) * lineHeight };
}

function labelOps(
  key: string,
  text: string,
  box: BpmnMapBounds,
  fill: string,
  weight: '400' | '600',
  targetId?: string,
): BpmnSceneOp[] {
  const lines = wrapBpmnLabel(text, box.width, box.height);
  const top = box.y + (box.height - lines.length * lineHeight) / 2 + fontSize;
  return lines.map((line, index) => ({
    key: `${key}:${index}`,
    tag: 'text',
    x: box.x + box.width / 2,
    y: top + index * lineHeight,
    text: line,
    fontSize,
    fill,
    anchor: 'middle',
    weight,
    targetId,
  }));
}

function arrowHead(edge: BpmnMapEdge): string | null {
  const tip = edge.waypoints[edge.waypoints.length - 1];
  const from = edge.waypoints[edge.waypoints.length - 2];
  if (!tip || !from) return null;
  const length = Math.hypot(tip.x - from.x, tip.y - from.y);
  if (length === 0) return null;
  const ux = (tip.x - from.x) / length,
    uy = (tip.y - from.y) / length;
  const bx = tip.x - ux * 9,
    by = tip.y - uy * 9;
  return `M${tip.x} ${tip.y}L${bx - uy * 4} ${by + ux * 4}L${bx + uy * 4} ${by - ux * 4}Z`;
}

export function buildBpmnScene({
  nodes,
  edges,
  palette,
  tones = {},
  counts = {},
  tokens = {},
  selectedId = null,
}: BpmnSceneInput): BpmnScene {
  const boxes = [
    ...nodes.flatMap((node) =>
      node.labelBounds && node.name ? [node.bounds, outsideLabelBox(node.name, node.labelBounds)] : [node.bounds],
    ),
    ...edges.flatMap((edge) => [
      ...edge.waypoints.map((point) => ({ ...point, width: 0, height: 0 })),
      ...(edge.labelBounds && edge.name ? [outsideLabelBox(edge.name, edge.labelBounds)] : []),
    ]),
  ];
  if (boxes.length === 0) return { viewBox: '0 0 0 0', width: 0, height: 0, ops: [] };
  const left = Math.min(...boxes.map((box) => box.x)),
    top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width)),
    bottom = Math.max(...boxes.map((box) => box.y + box.height));
  const ops: BpmnSceneOp[] = [];
  // Pools and lanes first, so flows and activities paint above them.
  for (const node of nodes.filter((item) => containers.has(item.type))) {
    const { x, y, width, height } = node.bounds;
    ops.push({
      key: node.id,
      tag: 'rect',
      x,
      y,
      width,
      height,
      rx: 0,
      fill: palette.surface,
      stroke: palette.border,
      strokeWidth: 1,
    });
    if (node.name) {
      const [line] = wrapBpmnLabel(node.name, height - 8, lineHeight);
      if (line)
        ops.push({
          key: `${node.id}:label`,
          tag: 'text',
          x: x + 15,
          y: y + height / 2,
          text: line,
          fontSize,
          fill: palette.muted,
          anchor: 'middle',
          weight: '600',
          rotate: -90,
        });
    }
  }
  for (const edge of edges) {
    const [first, ...rest] = edge.waypoints;
    if (!first || rest.length === 0) continue;
    const stroke = tones[edge.id] ? palette.tones[tones[edge.id] as BpmnMapTone].stroke : palette.muted;
    const strokeWidth = tones[edge.id] ? 2.5 : 1.25;
    ops.push({
      key: edge.id,
      tag: 'path',
      d: `M${first.x} ${first.y}${rest.map((point) => `L${point.x} ${point.y}`).join('')}`,
      fill: 'none',
      stroke,
      strokeWidth,
    });
    const head = arrowHead(edge);
    if (head) ops.push({ key: `${edge.id}:head`, tag: 'path', d: head, fill: stroke, stroke, strokeWidth: 1 });
    if (edge.name && edge.labelBounds)
      ops.push(
        ...labelOps(`${edge.id}:label`, edge.name, outsideLabelBox(edge.name, edge.labelBounds), palette.muted, '400'),
      );
  }
  for (const node of nodes.filter((item) => !containers.has(item.type))) {
    const { x, y, width, height } = node.bounds;
    const tone = tones[node.id]
      ? palette.tones[tones[node.id] as BpmnMapTone]
      : { fill: palette.surface, stroke: palette.text };
    const text = tones[node.id] ? palette.onTone : palette.text;
    const selected = node.id === selectedId;
    const paint: Paint = {
      fill: tone.fill,
      stroke: selected ? palette.primary : tone.stroke,
      strokeWidth: selected ? 3 : 1.5,
    };
    const below: BpmnMapBounds = outsideLabelBox(
      node.name ?? '',
      node.labelBounds ?? { x: x - 30, y: y + height + 4, width: width + 60, height: lineHeight },
    );
    if (node.type.endsWith('Event')) {
      const r = Math.min(width, height) / 2;
      ops.push({
        key: node.id,
        tag: 'circle',
        cx: x + width / 2,
        cy: y + height / 2,
        r,
        ...paint,
        strokeWidth: node.type === 'endEvent' ? Math.max(3, paint.strokeWidth) : paint.strokeWidth,
        targetId: node.id,
      });
      if (node.type !== 'startEvent' && node.type !== 'endEvent')
        ops.push({
          key: `${node.id}:inner`,
          tag: 'circle',
          cx: x + width / 2,
          cy: y + height / 2,
          r: Math.max(0, r - 3),
          fill: 'none',
          stroke: paint.stroke,
          strokeWidth: 1,
          targetId: node.id,
        });
      if (node.name) ops.push(...labelOps(`${node.id}:label`, node.name, below, palette.text, '400', node.id));
    } else if (node.type.endsWith('Gateway')) {
      const cx = x + width / 2,
        cy = y + height / 2;
      ops.push({
        key: node.id,
        tag: 'path',
        d: `M${cx} ${y}L${x + width} ${cy}L${cx} ${y + height}L${x} ${cy}Z`,
        ...paint,
        targetId: node.id,
      });
      const mark = gatewayMarks[node.type];
      if (mark)
        ops.push({
          key: `${node.id}:mark`,
          tag: 'text',
          x: cx,
          y: cy + 7,
          text: mark,
          fontSize: 20,
          fill: paint.stroke,
          anchor: 'middle',
          weight: '400',
          targetId: node.id,
        });
      if (node.name) ops.push(...labelOps(`${node.id}:label`, node.name, below, palette.text, '400', node.id));
    } else {
      ops.push({
        key: node.id,
        tag: 'rect',
        x,
        y,
        width,
        height,
        rx: node.type === 'textAnnotation' ? 0 : 10,
        ...paint,
        targetId: node.id,
      });
      if (node.name)
        ops.push(
          ...labelOps(
            `${node.id}:label`,
            node.name,
            { x: x + 6, y: y + 4, width: width - 12, height: height - 8 },
            text,
            '600',
            node.id,
          ),
        );
    }
    const standing = tokens[node.id] ?? [];
    if (standing.length > 0) {
      // Tokens sit on the top edge, so they never cover the label inside or below the shape.
      const shown = standing.slice(0, maxBpmnTokensPerNode);
      const extra = standing.length - shown.length;
      const slots = shown.length + (extra > 0 ? 2 : 0);
      const first = x + width / 2 - ((slots - 1) * tokenGap) / 2;
      shown.forEach((token, index) => {
        ops.push({
          key: `${node.id}:token:${token.id}`,
          tag: 'circle',
          cx: first + index * tokenGap,
          cy: y,
          r: bpmnTokenRadius,
          fill: bpmnTokenColor(palette, token.hue),
          stroke: palette.surface,
          strokeWidth: 1.5,
          targetId: node.id,
        });
        if (token.paused) {
          const cx = first + index * tokenGap;
          ops.push({
            key: `${node.id}:token:${token.id}:pause`,
            tag: 'path',
            d: `M ${cx - 2} ${y - 3} V ${y + 3} M ${cx + 2} ${y - 3} V ${y + 3}`,
            fill: 'none',
            stroke: palette.surface,
            strokeWidth: 1.5,
            targetId: node.id,
          });
        }
      });
      if (extra > 0) {
        const pill = extra > 99 ? '+99' : `+${extra}`;
        const pillX = first + shown.length * tokenGap - bpmnTokenRadius;
        ops.push({
          key: `${node.id}:token-more`,
          tag: 'rect',
          x: pillX,
          y: y - 7,
          width: 28,
          height: 14,
          rx: 7,
          fill: palette.primary,
          stroke: palette.surface,
          strokeWidth: 1.5,
          targetId: node.id,
        });
        ops.push({
          key: `${node.id}:token-more-text`,
          tag: 'text',
          x: pillX + 14,
          y: y + 3.5,
          text: pill,
          fontSize: 9,
          fill: palette.onPrimary,
          anchor: 'middle',
          weight: '600',
          targetId: node.id,
        });
      }
    }
    const count = standing.length > 0 ? 0 : (counts[node.id] ?? 0);
    if (count > 0) {
      const badge = count > 99 ? '99+' : String(count);
      ops.push({
        key: `${node.id}:count`,
        tag: 'circle',
        cx: x + width - 2,
        cy: y + 2,
        r: 11,
        fill: palette.primary,
        stroke: palette.surface,
        strokeWidth: 2,
        targetId: node.id,
      });
      ops.push({
        key: `${node.id}:count-text`,
        tag: 'text',
        x: x + width - 2,
        y: y + 6,
        text: badge,
        fontSize: badge.length > 2 ? 9 : 11,
        fill: palette.onPrimary,
        anchor: 'middle',
        weight: '600',
        targetId: node.id,
      });
    }
  }
  const width = right - left + margin * 2,
    height = bottom - top + margin * 2;
  return { viewBox: `${left - margin} ${top - margin} ${width} ${height}`, width, height, ops };
}
