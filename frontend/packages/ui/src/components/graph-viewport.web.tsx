import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import styles from './graph-viewport.module.css';

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2;
const ZOOM_STEP = 0.1;
/** Pixels a press must travel to become a drag, so a plain click still reaches what is under it. */
const DRAG_DISTANCE = 4;

const clamp = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

export interface GraphViewportLabels {
  zoom: string;
  zoomIn: string;
  zoomOut: string;
  fit: string;
}

/** A drawing the reader can zoom with the wheel or buttons and drag around; it opens fitted to the space it has. */
export function GraphViewport({
  label,
  labels,
  width,
  height,
  children,
}: {
  label: string;
  labels: GraphViewportLabels;
  width: number;
  height: number;
  /** Draws at the given size; the drawing itself stays in its own coordinates. */
  children: (scaledWidth: number, scaledHeight: number) => ReactNode;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  // Null follows the space available; a number is the reader's own zoom.
  const [zoom, setZoom] = useState<number | null>(null);
  const scale = zoom ?? fit;
  const shown = useRef(scale);
  /** The drawing point to keep under the pointer once a zoom has been painted. */
  const anchor = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  useLayoutEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const measure = () => setFit(clamp(Math.min(1, node.clientWidth / width, node.clientHeight / height)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [width, height]);

  useLayoutEffect(() => {
    shown.current = scale;
    const node = canvas.current,
      point = anchor.current;
    if (!node || !point) return;
    anchor.current = null;
    node.scrollLeft = point.x * scale - point.left;
    node.scrollTop = point.y * scale - point.top;
  }, [scale]);

  // React attaches wheel listeners as passive, and a passive one cannot stop the drawer scrolling instead.
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const frame = node.getBoundingClientRect();
      const drawing = node.firstElementChild?.getBoundingClientRect();
      if (!drawing) return;
      anchor.current = {
        x: (event.clientX - drawing.left) / shown.current,
        y: (event.clientY - drawing.top) / shown.current,
        left: event.clientX - frame.left,
        top: event.clientY - frame.top,
      };
      setZoom(clamp(shown.current * Math.exp(-event.deltaY * 0.001)));
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const node = event.currentTarget;
    drag.current = { x: event.clientX, y: event.clientY, left: node.scrollLeft, top: node.scrollTop, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    const x = event.clientX - start.x,
      y = event.clientY - start.y;
    if (!start.moved) {
      if (Math.hypot(x, y) < DRAG_DISTANCE) return;
      start.moved = true;
      // Captured only now: the click that ends a drag lands here, not on the step it began over.
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    event.currentTarget.scrollLeft = start.left - x;
    event.currentTarget.scrollTop = start.top - y;
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  return (
    <div className={styles.frame}>
      <div className={styles.controls} role="group" aria-label={labels.zoom}>
        <button
          type="button"
          aria-label={labels.zoomOut}
          disabled={scale <= MIN_ZOOM}
          onClick={() => setZoom(clamp(scale - ZOOM_STEP))}
        >
          −
        </button>
        <span>{Math.round(scale * 100)}%</span>
        <button
          type="button"
          aria-label={labels.zoomIn}
          disabled={scale >= MAX_ZOOM}
          onClick={() => setZoom(clamp(scale + ZOOM_STEP))}
        >
          +
        </button>
        <button type="button" disabled={zoom === null} onClick={() => setZoom(null)}>
          {labels.fit}
        </button>
      </div>
      <div
        ref={canvas}
        className={styles.canvas}
        data-dragging={dragging}
        role="region"
        aria-label={label}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {children(width * scale, height * scale)}
      </div>
    </div>
  );
}
