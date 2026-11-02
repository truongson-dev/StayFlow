import { useCallback, useMemo, useState } from 'react';
import {
  advanceTokenBoard,
  emptyTokenBoard,
  finishTokenMove,
  playingTokenMoves,
  standingTokens,
  type ProcessActivity,
  type ProcessCaseStep,
  type ProcessMap,
  type TokenBoard,
  type TokenMove,
} from '@repo/entities/process-map';

type MotionStage = { id: string; elementIds: readonly string[] };
type WorkflowStandingToken = { id: string; caseId: string; hue: number; paused: boolean };
type WorkflowTokenMove = {
  id: string;
  caseId: string;
  hue: number;
  stageIds: string[];
  ending: TokenMove['ending'];
};

/** A move as the step graph reads it: the BPMN elements it crosses, oldest first. The graph maps them onto its own nodes. */
type WorkflowElementMove = Omit<WorkflowTokenMove, 'stageIds'> & { elementIds: string[] };
/** Which consumer has already drawn a move; a move leaves the board once every consumer that is shown is done with it. */
type MoveDone = Record<string, { stage?: true; element?: true }>;
const noneDone: MoveDone = {};
const noAnchors: ReadonlySet<string> = new Set();
/** How far back an element route follows recorded incoming flows to reach a node the graph can draw. */
const routeLookback = 6;

/**
 * Projects the existing entity replay board onto the page's normalized stage rail and, for the step drawer, onto BPMN
 * elements. One board feeds both so the rail and the drawer always agree.
 *
 * `stagesShown` says whether the rail is on screen; `elementAnchors` are the elements the open step graph can draw
 * (empty while the drawer is closed). A hidden consumer never holds a move back, so nothing piles up.
 */
export function useWorkflowTokenMotion(
  map: ProcessMap | undefined,
  activity: ProcessActivity | undefined,
  live: boolean,
  stages: readonly MotionStage[],
  {
    stagesShown = true,
    elementAnchors = noAnchors,
  }: { stagesShown?: boolean; elementAnchors?: ReadonlySet<string> } = {},
) {
  const scope = map ? `${map.processId}:${map.processVersion}` : null;
  const [state, setState] = useState<{ scope: string | null; board: TokenBoard; done: MoveDone }>({
    scope,
    board: emptyTokenBoard,
    done: noneDone,
  });
  const elementStages = useMemo(() => {
    const known = new Set(map?.nodes.map((node) => node.id));
    const candidates = new Map<string, Set<string>>();
    for (const stage of stages)
      for (const elementId of stage.elementIds) {
        if (!known.has(elementId)) continue;
        const matches = candidates.get(elementId) ?? new Set<string>();
        matches.add(stage.id);
        candidates.set(elementId, matches);
      }
    return new Map(
      [...candidates].flatMap(([elementId, matches]) => {
        const stageId = matches.values().next().value;
        return matches.size === 1 && stageId ? [[elementId, stageId] as const] : [];
      }),
    );
  }, [map, stages]);
  const projectMove = useCallback(
    (move: TokenMove, history: readonly ProcessCaseStep[]): WorkflowTokenMove => {
      const stageIds: string[] = [];
      const append = (elementId: string | null) => {
        const stageId = elementId === null ? undefined : elementStages.get(elementId);
        if (stageId && stageIds.at(-1) !== stageId) stageIds.push(stageId);
      };
      let entered = move.steps[0];
      while (entered) {
        // Walk only this case's recorded incoming edges through nodes omitted from
        // the normalized rail. Multiple parallel sources are never chosen arbitrarily.
        const targetId = entered.elementId;
        const sources = new Set(
          entered.incomingFlowIds.flatMap((flowId) => {
            const edge = map?.edges.find((item) => item.id === flowId && item.targetId === targetId);
            return edge && map?.nodes.some((node) => node.id === edge.sourceId) ? [edge.sourceId] : [];
          }),
        );
        const sourceId = sources.values().next().value;
        if (sources.size !== 1 || !sourceId) break;
        const sourceStage = elementStages.get(sourceId);
        if (sourceStage) {
          stageIds.push(sourceStage);
          break;
        }
        const before = entered.sequence;
        entered = history
          .filter((step) => step.elementId === sourceId && step.sequence < before)
          .sort((left, right) => right.sequence - left.sequence)[0];
      }
      for (const step of move.steps) append(step.elementId);
      if (move.steps.length === 0) append(move.lastElementId);
      return { id: move.id, caseId: move.caseId, hue: move.hue, stageIds, ending: move.ending };
    },
    [elementStages, map],
  );
  const projectElementMove = useCallback(
    (move: TokenMove, history: readonly ProcessCaseStep[]): WorkflowElementMove => {
      const elementIds: string[] = [];
      const append = (elementId: string) => {
        if (elementIds.at(-1) !== elementId) elementIds.push(elementId);
      };
      // Same walk as the stage route: only this case's recorded incoming edges, never one of several parallel sources.
      const lead: string[] = [];
      let entered = move.steps[0];
      for (let hop = 0; entered && hop < routeLookback; hop += 1) {
        const targetId = entered.elementId;
        const sources = new Set(
          entered.incomingFlowIds.flatMap((flowId) => {
            const edge = map?.edges.find((item) => item.id === flowId && item.targetId === targetId);
            return edge && map?.nodes.some((node) => node.id === edge.sourceId) ? [edge.sourceId] : [];
          }),
        );
        const sourceId = sources.values().next().value;
        if (sources.size !== 1 || !sourceId) break;
        lead.unshift(sourceId);
        if (elementAnchors.has(sourceId)) break;
        const before = entered.sequence;
        entered = history
          .filter((step) => step.elementId === sourceId && step.sequence < before)
          .sort((left, right) => right.sequence - left.sequence)[0];
      }
      lead.forEach(append);
      for (const step of move.steps) append(step.elementId);
      if (move.steps.length === 0 && move.lastElementId) append(move.lastElementId);
      return { id: move.id, caseId: move.caseId, hue: move.hue, elementIds, ending: move.ending };
    },
    [elementAnchors, map],
  );

  // Follow snapshots during render, as useProcessTokens does. Disconnects discard
  // both standing tokens and pending animations; reconnect starts with a snapshot.
  const previous = state.scope === scope ? state.board : emptyTokenBoard;
  const previousDone = state.scope === scope ? state.done : noneDone;
  let board = !live || !map || !activity ? emptyTokenBoard : previous;
  if (live && map && activity && board.source !== activity) board = advanceTokenBoard(board, activity);
  const done = board === emptyTokenBoard ? noneDone : previousDone;
  const onRail = (move: TokenMove) => {
    if (!stagesShown || done[move.id]?.stage) return false;
    const projected = projectMove(move, board.cases.find((item) => item.caseId === move.caseId)?.steps ?? []);
    return !(projected.stageIds.length === 0 || (projected.stageIds.length === 1 && move.ending === null));
  };
  const inGraph = (move: TokenMove) => elementAnchors.size > 0 && !done[move.id]?.element;
  while (true) {
    const settled = playingTokenMoves(board).filter((move) => !onRail(move) && !inGraph(move));
    if (settled.length === 0) break;
    for (const move of settled) board = finishTokenMove(board, move.id);
  }
  // Marks of moves that left the board are dropped with them.
  const playingIds = new Set(playingTokenMoves(board).map((move) => move.id));
  const keptDone = Object.keys(done).every((id) => playingIds.has(id))
    ? done
    : Object.fromEntries(Object.entries(done).filter(([id]) => playingIds.has(id)));
  if (state.scope !== scope || state.board !== board || state.done !== keptDone)
    setState({ scope, board, done: keptDone });

  const { standingByStage, standingByElement } = useMemo(() => {
    const byStage: Record<string, WorkflowStandingToken[]> = {};
    const byElement: Record<string, WorkflowStandingToken[]> = {};
    for (const [elementId, tokens] of Object.entries(standingTokens(board))) {
      const stageId = elementStages.get(elementId);
      const occurrences = new Map<string, number>();
      for (const token of tokens) {
        const key = `${token.caseId}:${token.enteredAt}`;
        const occurrence = occurrences.get(key) ?? 0;
        occurrences.set(key, occurrence + 1);
        const step = board.cases
          .find((item) => item.caseId === token.caseId)
          ?.steps.filter(
            (item) => item.elementId === elementId && item.status === 'ACTIVE' && item.enteredAt === token.enteredAt,
          )[occurrence];
        if (!step) continue;
        const standing = {
          id: `${token.caseId}:${step.instanceId ?? step.sequence}`,
          caseId: token.caseId,
          hue: token.hue,
          paused: token.paused,
        };
        (byElement[elementId] ??= []).push(standing);
        if (stageId) (byStage[stageId] ??= []).push(standing);
      }
    }
    return { standingByStage: byStage, standingByElement: byElement };
  }, [board, elementStages]);
  const moves = useMemo(
    () =>
      stagesShown
        ? playingTokenMoves(board)
            .filter((move) => !done[move.id]?.stage)
            .map((move) => projectMove(move, board.cases.find((item) => item.caseId === move.caseId)?.steps ?? []))
        : [],
    [board, done, projectMove, stagesShown],
  );
  const elementMoves = useMemo(
    () =>
      elementAnchors.size > 0
        ? playingTokenMoves(board)
            .filter((move) => !done[move.id]?.element)
            .map((move) =>
              projectElementMove(move, board.cases.find((item) => item.caseId === move.caseId)?.steps ?? []),
            )
        : [],
    [board, done, projectElementMove, elementAnchors],
  );
  /** The consumer reports a move drawn; the board drops it once the other consumer (if shown) is done too. */
  const finish = useCallback(
    (consumer: 'stage' | 'element') => (id: string) => {
      setState((current) =>
        current.done[id]?.[consumer]
          ? current
          : { ...current, done: { ...current.done, [id]: { ...current.done[id], [consumer]: true } } },
      );
    },
    [],
  );
  const finishMove = useMemo(() => finish('stage'), [finish]);
  const finishElementMove = useMemo(() => finish('element'), [finish]);
  return { standingByStage, standingByElement, moves, elementMoves, finishMove, finishElementMove };
}
