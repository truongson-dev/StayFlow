import { useEffect, useRef } from 'react';
import { bpmnMoveFrames, bpmnMoveTiming, bpmnTokenRadius } from '../lib/bpmn-scene';
import type { BpmnMapMove } from './bpmn-map.types';

// Structural browser port keeps the shared package typecheck compatible with native's minimal DOM declarations.
interface Animation {
  finished: Promise<unknown>;
  cancel(): void;
}
interface AnimatedElement {
  animate?(
    frames: Record<string, string | number>[],
    options: { duration: number; easing?: string; fill?: 'forwards' },
  ): Animation;
  getAnimations?(): Animation[];
}
interface MotionWindow {
  matchMedia?(query: string): { matches: boolean };
}

/** One token in flight. It moves in the diagram's own coordinates, so it pans and zooms with the drawing. */
export function BpmnMapMoveDot({
  move,
  color,
  ring,
  danger,
  onEnd,
}: {
  move: BpmnMapMove;
  color: string;
  ring: string;
  danger: string;
  onEnd?: (id: string) => void;
}) {
  const element = useRef<SVGGElement>(null);
  const ended = useRef(onEnd);
  useEffect(() => {
    ended.current = onEnd;
  }, [onEnd]);
  const start = move.points[0];
  useEffect(() => {
    const target = element.current as AnimatedElement | null;
    const still = (globalThis as MotionWindow).matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let current = true;
    const play = async () => {
      if (!target?.animate || still || move.points.length === 0) return;
      const frames = bpmnMoveFrames(move.points);
      if (frames.length > 1)
        await target.animate(
          frames.map((frame) => ({ transform: `translate(${frame.x}px, ${frame.y}px)`, offset: frame.offset })),
          { duration: bpmnMoveTiming.hopMs * Math.max(1, move.hops), easing: 'ease-in-out', fill: 'forwards' },
        ).finished;
      else await target.animate([{ opacity: 0 }, { opacity: 1 }], { duration: bpmnMoveTiming.fadeMs }).finished;
      if (move.ending)
        await target.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: move.ending === 'cancelled' ? bpmnMoveTiming.cancelFadeMs : bpmnMoveTiming.fadeMs,
          fill: 'forwards',
        }).finished;
    };
    // A cancelled animation rejects; only the run that is still current reports its end.
    void play()
      .catch(() => undefined)
      .finally(() => {
        if (current) ended.current?.(move.id);
      });
    return () => {
      current = false;
      target?.getAnimations?.().forEach((animation) => animation.cancel());
    };
    // The route belongs to the move id; a new array for the same move must not restart it.
  }, [move.id]);
  if (!start) return null;
  return (
    <g ref={element} style={{ transform: `translate(${start.x}px, ${start.y}px)`, pointerEvents: 'none' }}>
      <circle
        r={bpmnTokenRadius + 1}
        fill={color}
        stroke={move.ending === 'cancelled' ? danger : ring}
        strokeWidth={move.ending === 'cancelled' ? 2.5 : 1.5}
      />
    </g>
  );
}
