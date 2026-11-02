import type { ProcessMap, ProcessMapNode } from '@repo/entities/process-map';

export interface ProcessLaneStep {
  node: ProcessMapNode;
  /** Zero-based column shared by every lane, so a hand-over reads left to right across lanes. */
  column: number;
}
export interface ProcessLane {
  /** The BPMN lane id; `null` gathers steps drawn outside every lane, or a diagram without lanes. */
  id: string | null;
  name: string | null;
  steps: ProcessLaneStep[];
}
export interface ProcessLaneLayout {
  lanes: ProcessLane[];
  columns: number;
}

type Bounds = ProcessMapNode['bounds'];
const isStep = (node: ProcessMapNode) =>
  /task|activity/i.test(node.type) || node.type.toLowerCase().includes('subprocess');
const centerOf = (bounds: Bounds) => ({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 });
const contains = (outer: Bounds, point: { x: number; y: number }) =>
  point.x >= outer.x && point.x <= outer.x + outer.width && point.y >= outer.y && point.y <= outer.y + outer.height;

/**
 * Work steps grouped by the BPMN lane that geometrically contains them (the innermost one when lanes nest), lanes top to
 * bottom. Columns follow the drawing left to right: steps that overlap horizontally share a column unless they sit in
 * the same lane, so no two steps of a lane ever share a cell and the order of the drawing is never reversed.
 */
export function processLanes(map: Pick<ProcessMap, 'nodes'>): ProcessLaneLayout {
  const lanes = map.nodes
    .filter((node) => node.type === 'lane')
    .sort((left, right) => left.bounds.y - right.bounds.y || left.bounds.x - right.bounds.x);
  const steps = map.nodes
    .filter(isStep)
    .sort((left, right) => left.bounds.x - right.bounds.x || left.bounds.y - right.bounds.y);
  const laneOf = new Map<string, string | null>();
  for (const step of steps) {
    const center = centerOf(step.bounds);
    const owner = lanes
      .filter((lane) => contains(lane.bounds, center))
      .sort((left, right) => left.bounds.width * left.bounds.height - right.bounds.width * right.bounds.height)[0];
    laneOf.set(step.id, owner?.id ?? null);
  }
  const columnOf = new Map<string, number>();
  let column = -1;
  let right = -Infinity;
  let used = new Set<string | null>();
  for (const step of steps) {
    const lane = laneOf.get(step.id) ?? null;
    if (step.bounds.x >= right || used.has(lane)) {
      column += 1;
      right = -Infinity;
      used = new Set();
    }
    right = Math.max(right, step.bounds.x + step.bounds.width);
    used.add(lane);
    columnOf.set(step.id, column);
  }
  const grouped: ProcessLane[] = [...lanes.map((lane) => ({ id: lane.id, name: lane.name })), { id: null, name: null }]
    .map((lane) => ({
      ...lane,
      steps: steps
        .filter((step) => (laneOf.get(step.id) ?? null) === lane.id)
        .map((node) => ({ node, column: columnOf.get(node.id) ?? 0 })),
    }))
    .filter((lane) => lane.steps.length > 0);
  return { lanes: grouped, columns: column + 1 };
}
