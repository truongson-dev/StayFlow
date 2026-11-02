import type { ProcessFlow, ProcessFlowBlock, ProcessFlowSplit, ProcessFlowStep, ProcessFlowWay } from './process-flow';
import type { ProcessPhase } from './process-phase';

/** Steps of other stages in a row on the way, told as one block the reader can open. */
export interface ProcessStageOther {
  kind: 'other';
  id: string;
  /** The stage they belong to; `null` when they belong to more than one. */
  phase: ProcessPhase | null;
  count: number;
}
export interface ProcessStageWay extends Omit<ProcessFlowWay, 'blocks'> {
  blocks: ProcessStageBlock[];
}
export interface ProcessStageSplit extends Omit<ProcessFlowSplit, 'ways'> {
  ways: ProcessStageWay[];
}
export type ProcessStageBlock = ProcessFlowStep | ProcessStageOther | ProcessStageSplit;
/** One stage cut out of the flow: its blocks, and the stages it is entered from and left for (`null`: start, end). */
export interface ProcessStageFlow {
  from: ProcessPhase | null;
  to: ProcessPhase | null;
  blocks: ProcessStageBlock[];
}

const stepsOf = (block: ProcessFlowBlock): ProcessFlowStep[] =>
  block.kind === 'step' ? [block] : block.ways.flatMap((way) => way.blocks.flatMap(stepsOf));
const holds = (block: ProcessStageBlock): boolean =>
  block.kind === 'step' || (block.kind === 'split' && block.ways.some((way) => way.blocks.some(holds)));

/**
 * One stage of the flow with its choices kept whole: its own steps, each choice that touches it with every way, and the
 * steps of other stages on those ways shrunk to one block per run. What lies before its first step and after its last
 * belongs to the stages around it.
 */
export function processStageFlow(
  flow: ProcessFlow,
  phases: readonly ProcessPhase[],
  phaseId: string,
): ProcessStageFlow {
  const at = phases.findIndex((phase) => phase.id === phaseId);
  const phase = phases[at];
  const home = new Map(phases.flatMap((item) => item.steps.map(({ node }) => [node.id, item] as const)));
  const mine = (step: ProcessFlowStep) => home.get(step.node.id) === phase;
  const prune = (blocks: readonly ProcessFlowBlock[], edge: boolean): ProcessStageBlock[] => {
    const kept: ProcessStageBlock[] = [];
    for (const block of blocks) {
      const steps = stepsOf(block);
      const last = kept[kept.length - 1];
      // A choice with no step on any way ("Lễ tân tự xác nhận?") stays where it is: it still turns the flow.
      if (steps.some(mine) || (block.kind === 'split' && steps.length === 0))
        kept.push(
          block.kind === 'step'
            ? block
            : { ...block, ways: block.ways.map((way) => ({ ...way, blocks: prune(way.blocks, false) })) },
        );
      else if (steps.length > 0) {
        // Steps of other stages in a row, however many, become one block.
        const owners = new Set(steps.map((step) => home.get(step.node.id) ?? null));
        const owner = owners.size === 1 ? ([...owners][0] ?? null) : null;
        if (last?.kind === 'other')
          kept[kept.length - 1] = {
            ...last,
            phase: last.phase === owner ? owner : null,
            count: last.count + steps.length,
          };
        else kept.push({ kind: 'other', id: steps[0]?.node.id ?? '', phase: owner, count: steps.length });
      }
    }
    if (!edge) return kept;
    const own = kept.flatMap((block, index) => (holds(block) ? [index] : []));
    return own.length ? kept.slice(own[0], (own[own.length - 1] ?? 0) + 1) : [];
  };
  if (!phase) return { from: null, to: null, blocks: [] };
  return { from: phases[at - 1] ?? null, to: phases[at + 1] ?? null, blocks: prune(flow.blocks, true) };
}
