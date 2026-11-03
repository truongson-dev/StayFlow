import type { ProcessMap, ProcessMapNode } from '@repo/entities/process-map';
import { processLanes } from './process-lanes';

export interface ProcessFlowStep {
  kind: 'step';
  node: ProcessMapNode;
  /** Index into the flow's lanes. */
  lane: number;
}
export interface ProcessFlowSplit {
  kind: 'split';
  /** The gateway, or the step, where the ways part. */
  id: string;
  /** The gateway's own name, usually the question it asks; `null` when unnamed. */
  question: string | null;
  /** How the ways are taken: one of them, all at once (a parallel gateway), or whichever event comes first. */
  choice: 'one' | 'all' | 'first';
  ways: ProcessFlowWay[];
}
export type ProcessFlowBlock = ProcessFlowStep | ProcessFlowSplit;
/**
 * How a way leaves its split: it meets the other ways again (`join`), goes back to an earlier point to repeat (`back`),
 * finishes the case (`end`), or skips past the meeting point to a later node (`jump`).
 */
export type ProcessFlowEnding =
  { kind: 'join' } | { kind: 'back' } | { kind: 'end' } | { kind: 'jump'; node: ProcessMapNode };
export interface ProcessFlowWay {
  id: string;
  /** The flow's name ("Có", "Lễ tân"), or the event it waits for; `null` when the diagram names neither. */
  label: string | null;
  blocks: ProcessFlowBlock[];
  ending: ProcessFlowEnding;
}
export interface ProcessFlow {
  /** BPMN lanes in drawing order, as `processLanes` reads them. */
  lanes: { id: string | null; name: string | null }[];
  blocks: ProcessFlowBlock[];
}

const isStep = (node: Pick<ProcessMapNode, 'type'>) =>
  /task|activity/i.test(node.type) || node.type.toLowerCase().includes('subprocess');
interface Exit {
  id: string;
  label: string | null;
  /** Where the way goes, gateways and events that only pass it on walked through; `null` for a loop back. */
  target: string | null;
}

/**
 * The process as nested blocks read top to bottom: steps one after another, and at each choice a split whose ways
 * (taken one or all at once) sit side by side until they meet again. A loop back is told as a way that repeats rather
 * than drawn, so the flow always reads downward. Every step appears exactly once; one the walk cannot reach from a
 * start is added at the end.
 */
export function processFlow(map: Pick<ProcessMap, 'nodes' | 'edges'>): ProcessFlow {
  const { lanes } = processLanes(map);
  const laneOf = new Map(lanes.flatMap((lane, index) => lane.steps.map((step) => [step.node.id, index] as const)));
  const nodes = new Map(map.nodes.filter((node) => node.type !== 'lane').map((node) => [node.id, node]));
  const out = new Map<string, ProcessMap['edges']>();
  for (const edge of map.edges)
    if (nodes.has(edge.sourceId) && nodes.has(edge.targetId))
      out.set(edge.sourceId, [...(out.get(edge.sourceId) ?? []), edge]);
  const starts = [...nodes.values()]
    .filter((node) => node.type === 'startEvent')
    .sort((left, right) => left.bounds.x - right.bounds.x || left.bounds.y - right.bounds.y);

  // A walk from the starts: an edge into a node still being walked loops back. The finishing order, reversed, puts
  // every node before what it leads to.
  const back = new Set<string>();
  const walking = new Map<string, boolean>();
  const finished: string[] = [];
  const walk = (id: string) => {
    walking.set(id, true);
    for (const edge of out.get(id) ?? []) {
      const state = walking.get(edge.targetId);
      if (state === true) back.add(edge.id);
      else if (state === undefined) walk(edge.targetId);
    }
    walking.set(id, false);
    finished.push(id);
  };
  for (const start of starts) if (!walking.has(start.id)) walk(start.id);
  const rank = new Map(finished.reverse().map((id, index) => [id, index]));
  const ahead = (id: string) => (out.get(id) ?? []).filter((edge) => !back.has(edge.id));
  const reached = new Map<string, ReadonlySet<string>>();
  const reach = (id: string): ReadonlySet<string> => {
    const known = reached.get(id);
    if (known) return known;
    const found = new Set([id]);
    for (const edge of ahead(id)) for (const next of reach(edge.targetId)) found.add(next);
    reached.set(id, found);
    return found;
  };
  const ends = new Set([...nodes.values()].filter((node) => node.type === 'endEvent').map((node) => node.id));
  const finishes = (id: string) => ends.size === 0 || [...reach(id)].some((next) => ends.has(next));
  // Gateways and events that only pass the case on are walked through, so ways part and meet at steps or real choices.
  const resolve = (id: string) => {
    let at = id;
    for (const seen = new Set<string>(); !seen.has(at);) {
      seen.add(at);
      const node = nodes.get(at);
      const edges = out.get(at) ?? [];
      const only = edges[0];
      if (!node || isStep(node) || edges.length !== 1 || !only || back.has(only.id)) break;
      at = only.targetId;
    }
    return at;
  };

  const placed = new Set<string>();
  const jump = (id: string): ProcessFlowEnding => {
    const node = nodes.get(id);
    return node ? { kind: 'jump', node } : { kind: 'end' };
  };
  const sequence = (from: string | null, stop: string | null): Pick<ProcessFlowWay, 'blocks' | 'ending'> => {
    const blocks: ProcessFlowBlock[] = [];
    let at = from;
    while (at !== null && at !== stop) {
      // Past the point where this way meets the others, or already drawn on another way: the way goes on there.
      if ((stop !== null && reach(stop).has(at)) || placed.has(at)) return { blocks, ending: jump(at) };
      placed.add(at);
      const node = nodes.get(at);
      const edges = out.get(at) ?? [];
      if (node && isStep(node)) blocks.push({ kind: 'step', node, lane: laneOf.get(node.id) ?? 0 });
      const only = edges.length === 1 ? edges[0] : undefined;
      if (!node || node.type === 'endEvent' || edges.length === 0) return { blocks, ending: { kind: 'end' } };
      if (only) {
        if (back.has(only.id)) return { blocks, ending: { kind: 'back' } };
        at = resolve(only.targetId);
        continue;
      }
      const exits = edges.map((edge) => {
        const next = nodes.get(edge.targetId);
        const waited = next && !isStep(next) && /event/i.test(next.type) ? next.name : null;
        return {
          id: edge.id,
          label: edge.name?.trim() || waited?.trim() || null,
          target: back.has(edge.id) ? null : resolve(edge.targetId),
        };
      });
      const split = part(
        at,
        isStep(node) ? null : node.name?.trim() || null,
        node.type === 'parallelGateway' ? 'all' : node.type === 'eventBasedGateway' ? 'first' : 'one',
        exits,
        stop,
      );
      blocks.push(split.block);
      at = split.join;
    }
    return { blocks, ending: { kind: 'join' } };
  };
  // The ways meet at the first node every finishing way reaches; never past where the enclosing way already meets.
  const part = (
    id: string,
    question: string | null,
    choice: ProcessFlowSplit['choice'],
    exits: Exit[],
    stop: string | null,
  ) => {
    const live = exits.flatMap((exit) => (exit.target !== null && finishes(exit.target) ? [exit.target] : []));
    const [first] = live;
    const common = first
      ? [...reach(first)]
          .filter((node) => live.every((target) => reach(target).has(node)))
          .sort((left, right) => (rank.get(left) ?? 0) - (rank.get(right) ?? 0))[0]
      : undefined;
    let join = common === undefined ? stop : resolve(common);
    if (stop !== null && join !== stop && (join === null || reach(stop).has(join))) join = stop;
    const ways = exits.map((exit): ProcessFlowWay => ({
      id: exit.id,
      label: exit.label,
      ...(exit.target === null ? { blocks: [], ending: { kind: 'back' as const } } : sequence(exit.target, join)),
    }));
    return { block: { kind: 'split' as const, id, question, choice, ways }, join };
  };

  const blocks =
    starts.length > 1
      ? [
          part(
            'start',
            null,
            'one',
            starts.map((start) => ({ id: start.id, label: start.name?.trim() || null, target: start.id })),
            null,
          ).block,
        ]
      : sequence(starts[0]?.id ?? null, null).blocks;
  const missed = [...nodes.values()]
    .filter((node) => isStep(node) && !placed.has(node.id))
    .sort((left, right) => left.bounds.x - right.bounds.x || left.bounds.y - right.bounds.y)
    .map((node): ProcessFlowStep => ({ kind: 'step', node, lane: laneOf.get(node.id) ?? 0 }));
  return { lanes: lanes.map(({ id, name }) => ({ id, name })), blocks: [...blocks, ...missed] };
}

export interface ProcessStepNeighbours {
  before: readonly string[];
  after: readonly string[];
}

/**
 * The steps just before and just after each step, walking through gateways and events, so a reader can follow the flow
 * from any step without a reading-order number.
 */
export function processStepNeighbours(
  map: Pick<ProcessMap, 'nodes' | 'edges'>,
): ReadonlyMap<string, ProcessStepNeighbours> {
  const steps = new Set(map.nodes.filter(isStep).map((node) => node.id));
  const link = (from: 'sourceId' | 'targetId', to: 'sourceId' | 'targetId') => {
    const out = new Map<string, string[]>();
    for (const edge of map.edges) out.set(edge[from], [...(out.get(edge[from]) ?? []), edge[to]]);
    return (id: string) => {
      const found = new Set<string>();
      const seen = new Set([id]);
      const queue = [...(out.get(id) ?? [])];
      for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
        if (seen.has(at)) continue;
        seen.add(at);
        if (steps.has(at)) found.add(at);
        else queue.push(...(out.get(at) ?? []));
      }
      return [...found];
    };
  };
  const after = link('sourceId', 'targetId');
  const before = link('targetId', 'sourceId');
  return new Map([...steps].map((id) => [id, { before: before(id), after: after(id) }]));
}
