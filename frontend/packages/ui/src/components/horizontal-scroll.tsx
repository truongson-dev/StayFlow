import { useRef } from 'react';
import type { HorizontalScrollProps } from './horizontal-scroll.types';
export type { HorizontalScrollProps } from './horizontal-scroll.types';

// Structural browser port keeps the shared package typecheck compatible with native's minimal DOM declarations.
interface ScrollElement {
  scrollLeft: number;
  setPointerCapture(id: number): void;
  hasPointerCapture(id: number): boolean;
  releasePointerCapture(id: number): void;
}
const scrollElement = (target: unknown) => target as ScrollElement;

/** Native horizontal scrolling plus mouse dragging, without turning a drag into a click. */
export function HorizontalScroll({ label, children }: HorizontalScrollProps) {
  const gesture = useRef<{ id: number; x: number; y: number; left: number; dragging: boolean } | null>(null);
  const suppressClick = useRef(false);
  return (
    <div
      role="group"
      aria-label={label}
      style={{
        display: 'flex',
        gap: 8,
        overflowX: 'auto',
        overflowY: 'hidden',
        flexShrink: 0,
        minWidth: 0,
        paddingBlock: 4,
        touchAction: 'pan-x pan-y',
        cursor: 'grab',
        userSelect: 'none',
      }}
      onPointerDownCapture={(event) => {
        suppressClick.current = false;
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        gesture.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          left: scrollElement(event.currentTarget).scrollLeft,
          dragging: false,
        };
      }}
      onPointerMove={(event) => {
        const current = gesture.current;
        if (!current || current.id !== event.pointerId) return;
        const dx = event.clientX - current.x;
        if (!current.dragging && Math.abs(dx) < 6) return;
        if (!current.dragging && Math.abs(event.clientY - current.y) > Math.abs(dx)) {
          gesture.current = null;
          return;
        }
        current.dragging = true;
        suppressClick.current = true;
        scrollElement(event.currentTarget).setPointerCapture(event.pointerId);
        scrollElement(event.currentTarget).scrollLeft = current.left - dx;
        event.preventDefault();
      }}
      onPointerUp={(event) => {
        if (scrollElement(event.currentTarget).hasPointerCapture(event.pointerId))
          scrollElement(event.currentTarget).releasePointerCapture(event.pointerId);
        gesture.current = null;
      }}
      onPointerCancel={() => {
        gesture.current = null;
      }}
      onLostPointerCapture={() => {
        gesture.current = null;
      }}
      onClickCapture={(event) => {
        if (!suppressClick.current || event.detail === 0) return;
        suppressClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}
