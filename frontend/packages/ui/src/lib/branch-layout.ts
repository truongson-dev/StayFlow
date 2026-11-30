import type { ELK, ElkNode } from 'elkjs/lib/elk-api';

export interface BranchLayoutInput {
  nodes: readonly { id: string; height?: number }[];
  edges: readonly { id: string; source: string; target: string; label?: string }[];
}
let engine: Promise<ELK> | undefined;

/** A node's whole box with its label, so routed edges pass beside the text and never through it. */
export const NODE_WIDTH = 140;

/** ELK owns ordering, crossing minimization and edge routing. Only graph structure triggers this work. */
export async function layoutBranch(input: BranchLayoutInput): Promise<ElkNode> {
  const ids = new Set(input.nodes.map((node) => node.id));
  if (
    !ids.size ||
    ids.size !== input.nodes.length ||
    ids.size > 120 ||
    input.edges.length > 400 ||
    new Set(input.edges.map((edge) => edge.id)).size !== input.edges.length ||
    input.edges.some((edge) => !ids.has(edge.source) || !ids.has(edge.target))
  )
    throw new Error('Invalid branch graph');
  engine ??= import('elkjs/lib/elk.bundled.js').then(({ default: ELK }) => new ELK());
  return (await engine).layout({
    id: 'branch',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.padding': '[top=24,left=16,bottom=16,right=16]',
      'elk.layered.spacing.nodeNodeBetweenLayers': '56',
      'elk.spacing.nodeNode': '24',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
    },
    children: input.nodes.map(({ id, height = 96 }) => ({
      id,
      width: NODE_WIDTH,
      height,
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
      ports: [
        { id: `west:${id}`, x: 0, y: 24, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'WEST' } },
        { id: `east:${id}`, x: NODE_WIDTH, y: 24, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'EAST' } },
      ],
    })),
    edges: input.edges.map((edge) => ({
      id: edge.id,
      sources: [`east:${edge.source}`],
      targets: [`west:${edge.target}`],
      ...(edge.label
        ? { labels: [{ text: edge.label, width: Math.min(160, edge.label.length * 6.5), height: 18 }] }
        : {}),
    })),
  });
}

/** Round ELK's orthogonal bends without changing the routed topology or node positions. */
export function roundedBranchPath(points: readonly { x: number; y: number }[]) {
  const first = points[0];
  if (!first) return '';
  let path = `M${first.x} ${first.y}`;
  for (let index = 1; index < points.length - 1; index++) {
    const a = points[index - 1]!,
      b = points[index]!,
      c = points[index + 1]!;
    const before = Math.hypot(b.x - a.x, b.y - a.y),
      after = Math.hypot(c.x - b.x, c.y - b.y);
    if (!before || !after) continue;
    const radius = Math.min(14, before / 2, after / 2);
    const x1 = b.x - ((b.x - a.x) * radius) / before,
      y1 = b.y - ((b.y - a.y) * radius) / before;
    const x2 = b.x + ((c.x - b.x) * radius) / after,
      y2 = b.y + ((c.y - b.y) * radius) / after;
    path += `L${x1} ${y1}Q${b.x} ${b.y} ${x2} ${y2}`;
  }
  const last = points.at(-1)!;
  return `${path}L${last.x} ${last.y}`;
}
