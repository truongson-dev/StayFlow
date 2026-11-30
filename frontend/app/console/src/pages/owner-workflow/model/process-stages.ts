import { processLanes } from './process-lanes';
import type { ProcessMap, ProcessMapNode } from '@repo/entities/process-map';

export interface ProcessStage {
  /** Reading-order position, shared by every step occupying the same BPMN column. */
  steps: { node: ProcessMapNode; number: number }[];
}

/** Work steps in drawing columns, preserving parallel lanes as one stage. */
export function processStages(map: Pick<ProcessMap, 'nodes'>): ProcessStage[] {
  const { lanes, columns } = processLanes(map);
  let number = 0;
  return Array.from({ length: columns }, (_, column) =>
    lanes.flatMap((lane) => lane.steps.filter((step) => step.column === column).map((step) => step.node)),
  )
    .filter((nodes) => nodes.length > 0)
    .map((nodes) => ({ steps: nodes.map((node) => ({ node, number: ++number })) }));
}
