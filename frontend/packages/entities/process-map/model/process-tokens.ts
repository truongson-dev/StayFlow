import type { ProcessActivity, ProcessCase, ProcessCaseStep, ProcessMap } from './process-map';

/** Hue slots a renderer maps to its own palette; the same case keeps its slot across reloads and viewers. */
export const TOKEN_HUES = 12;
export function caseHue(caseId: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < caseId.length; index++) hash = Math.imul(hash ^ caseId.charCodeAt(index), 0x01000193);
  return (hash >>> 0) % TOKEN_HUES;
}

const terminal = (status: string) => status === 'COMPLETED' || status === 'CANCELLED';
/** Beyond this many waiting replays the board stops animating and only shows where tokens stand. */
const MAX_QUEUED_MOVES = 30;

export interface TokenMove {
  /** Unique per replay, so a renderer can key its animation. */
  id: string;
  caseId: string;
  hue: number;
  /** Steps entered since the viewer last saw the case, in sequence order. */
  steps: ProcessCaseStep[];
  ending: 'completed' | 'cancelled' | null;
  /** Where a case that ended without a new step was last reported, so its token can leave from there. */
  lastElementId: string | null;
}
export interface StandingToken {
  caseId: string;
  hue: number;
  enteredAt: string;
  paused: boolean;
}
export interface TokenBoard {
  /** Snapshot this board was last advanced with. */
  source: ProcessActivity | null;
  /** Null before the first snapshot: nothing is replayed then, the board simply shows where tokens stand. */
  seen: Record<string, { sequence: number; status: string }> | null;
  cases: ProcessCase[];
  /** Replays in arrival order; only the first of each case plays, the rest wait for it. */
  queue: TokenMove[];
}
export const emptyTokenBoard: TokenBoard = { source: null, seen: null, cases: [], queue: [] };

export function advanceTokenBoard(board: TokenBoard, activity: ProcessActivity): TokenBoard {
  const seen = Object.fromEntries(
    activity.cases.map((item) => [item.caseId, { sequence: item.lastSequence, status: item.status }]),
  );
  const queue = [...board.queue];
  if (board.seen)
    for (const item of activity.cases) {
      const previous = board.seen[item.caseId];
      if (previous && terminal(previous.status)) continue;
      const steps = item.steps
        .filter((step) => step.sequence > (previous?.sequence ?? 0))
        .sort((left, right) => left.sequence - right.sequence);
      const ending = item.status === 'COMPLETED' ? 'completed' : item.status === 'CANCELLED' ? 'cancelled' : null;
      if ((steps.length === 0 && !ending) || queue.length >= MAX_QUEUED_MOVES) continue;
      queue.push({
        id: `${item.caseId}:${item.lastSequence}:${item.status}`,
        caseId: item.caseId,
        hue: caseHue(item.caseId),
        steps,
        ending,
        lastElementId: [...item.steps].sort((left, right) => right.sequence - left.sequence)[0]?.elementId ?? null,
      });
    }
  return { source: activity, seen, cases: activity.cases, queue };
}
export function finishTokenMove(board: TokenBoard, moveId: string): TokenBoard {
  return board.queue.some((move) => move.id === moveId)
    ? { ...board, queue: board.queue.filter((move) => move.id !== moveId) }
    : board;
}
/** One replay per case at a time, so a token never runs two routes at once. */
export function playingTokenMoves(board: TokenBoard): TokenMove[] {
  const cases = new Set<string>();
  return board.queue.filter((move) => !cases.has(move.caseId) && cases.add(move.caseId));
}
/** Tokens waiting on each node, longest waiting first; a case being replayed is drawn by its replay instead. */
export function standingTokens(board: TokenBoard): Record<string, StandingToken[]> {
  const moving = new Set(board.queue.map((move) => move.caseId));
  const nodes: Record<string, StandingToken[]> = {};
  for (const item of board.cases) {
    if (terminal(item.status) || moving.has(item.caseId)) continue;
    for (const step of item.steps)
      if (step.status === 'ACTIVE')
        (nodes[step.elementId] ??= []).push({
          caseId: item.caseId,
          hue: caseHue(item.caseId),
          enteredAt: step.enteredAt,
          paused: step.lifecycle === 'SUSPEND',
        });
  }
  for (const tokens of Object.values(nodes))
    tokens.sort((left, right) => Date.parse(left.enteredAt) - Date.parse(right.enteredAt));
  return nodes;
}
/** Route of a replay in diagram coordinates: along each step's drawn flow, or straight to a node the diagram has no flow for. */
export function tokenMoveRoute(map: Pick<ProcessMap, 'nodes' | 'edges'>, move: TokenMove): { x: number; y: number }[] {
  const center = (elementId: string | null) =>
    map.nodes
      .filter((node) => node.id === elementId)
      .map((node) => ({ x: node.bounds.x + node.bounds.width / 2, y: node.bounds.y + node.bounds.height / 2 }));
  const route = move.steps.flatMap((step) => {
    const flow = step.incomingFlowIds
      .map((flowId) => map.edges.find((edge) => edge.id === flowId)?.waypoints)
      .find((points) => points && points.length > 1);
    return flow ?? center(step.elementId);
  });
  return route.length > 0 ? route : center(move.lastElementId);
}
