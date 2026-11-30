import { useCallback, useMemo, useState } from 'react';
import type { BpmnMapMove, BpmnMapToken } from '@di/ui';
import {
  advanceTokenBoard,
  emptyTokenBoard,
  finishTokenMove,
  playingTokenMoves,
  standingTokens,
  tokenMoveRoute,
  type ProcessActivity,
  type ProcessMap,
  type StandingToken,
} from '@repo/entities/process-map';

/** Case tokens of one process map: where each stands, and the replays still to play. The board lives as long as the screen. */
export function useProcessTokens(map: ProcessMap | undefined, activity: ProcessActivity | undefined) {
  const [board, setBoard] = useState(emptyTokenBoard);
  // Derived while rendering, so the board follows every snapshot without an effect.
  if (activity && board.source !== activity) setBoard(advanceTokenBoard(board, activity));
  const standing: Record<string, StandingToken[]> = useMemo(() => standingTokens(board), [board]);
  const tokens = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(standing).map(([nodeId, items]): [string, BpmnMapToken[]] => [
          nodeId,
          items.map((item) => ({ id: item.caseId, hue: item.hue, paused: item.paused })),
        ]),
      ),
    [standing],
  );
  const moves = useMemo(
    () =>
      (map ? playingTokenMoves(board) : []).map((move): BpmnMapMove => ({
        id: move.id,
        hue: move.hue,
        points: map ? tokenMoveRoute(map, move) : [],
        hops: Math.max(1, move.steps.length),
        ending: move.ending,
      })),
    [board, map],
  );
  const finishMove = useCallback((moveId: string) => setBoard((current) => finishTokenMove(current, moveId)), []);
  return { standing, tokens, moves, finishMove };
}
