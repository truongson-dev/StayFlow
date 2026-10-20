import { useRef, type ReactElement } from 'react';
import { XStack } from 'tamagui';

export interface ResizeDividerProps {
  /** Accessible name of the separator; the caller owns the language. */
  label: string;
  /** Id of the panel the divider resizes. */
  controls: string;
  /** Current width of the panel, including any drag in progress. */
  value: number;
  min: number;
  max: number;
  /** The pointer direction in which the panel grows: a panel on the left of the divider grows to the right. */
  growsToward: 'left' | 'right';
  /** Rounds and bounds a width to what the panel accepts. */
  clamp: (width: number) => number;
  /** Width while the divider is being dragged, `null` once the drag ends or is cancelled. */
  onPreview: (width: number | null) => void;
  /** The width the user settled on, from the end of a drag or a key press. */
  onCommit: (width: number) => void;
  /** Keyboard step in pixels; Shift uses `largeStep`. */
  step?: number;
  largeStep?: number;
}

/**
 * Draggable separator between a navigation panel and the content. Pointer capture keeps the drag alive outside the
 * strip; Arrow keys, Home and End give keyboard users the same control. Web only: native layouts do not resize panels.
 */
export function ResizeDivider({
  label,
  controls,
  value,
  min,
  max,
  growsToward,
  clamp,
  onPreview,
  onCommit,
  step = 4,
  largeStep = 16,
}: ResizeDividerProps): ReactElement {
  const drag = useRef<{ x: number; width: number; pointerId: number } | null>(null);
  const direction = growsToward === 'right' ? 1 : -1;
  const widthAt = (initial: { x: number; width: number }, clientX: number) =>
    initial.width + direction * (clientX - initial.x);
  const end = () => {
    drag.current = null;
    onPreview(null);
  };
  return (
    <XStack
      role="separator"
      flex={1}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-controls={controls}
      tabIndex={0}
      width={8}
      minWidth={8}
      flexShrink={0}
      zIndex={1}
      justifyContent="center"
      // Dragging it is the whole job of this separator, so it shows the resize cursor rather than the pointer.
      style={{ cursor: 'col-resize', touchAction: 'none', userSelect: 'none' }}
      hoverStyle={{ backgroundColor: '$operationsNavigationBorderThemed' }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: '$primary', outlineStyle: 'solid' }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        drag.current = { x: event.clientX, width: value, pointerId: event.pointerId };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const initial = drag.current;
        if (!initial || initial.pointerId !== event.pointerId) return;
        onPreview(clamp(widthAt(initial, event.clientX)));
      }}
      onPointerUp={(event) => {
        const initial = drag.current;
        if (!initial || initial.pointerId !== event.pointerId) return;
        onCommit(clamp(widthAt(initial, event.clientX)));
        end();
      }}
      onPointerCancel={end}
      render={<div onLostPointerCapture={end} />}
      onKeyDown={(event) => {
        const sign = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        const next =
          event.key === 'Home'
            ? min
            : event.key === 'End'
              ? max
              : sign
                ? value + sign * direction * (event.shiftKey ? largeStep : step)
                : null;
        if (next === null) return;
        event.preventDefault();
        onCommit(clamp(next));
      }}
    />
  );
}
