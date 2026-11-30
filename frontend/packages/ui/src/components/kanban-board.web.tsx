import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight, SlidersHorizontal } from '../icons';
import { CardActionsMenu, type CardMenuOption } from './card-actions-menu.web';
import styles from './kanban-board.module.css';

export interface KanbanItem {
  id: string;
  title: string;
  subtitle: string;
  body: ReactNode;
  footer: ReactNode;
  onOpen: () => void;
  actions: readonly CardMenuOption[];
  actionLabel: string;
  dragLabel: string;
  /** A caller may retain its existing action controls instead of a menu. */
  actionControl?: ReactNode;
}
export interface KanbanColumn {
  id: string;
  label: string;
  tone: 'warning' | 'primary' | 'success' | 'neutral' | 'danger' | 'muted';
  items: readonly KanbanItem[];
  collapsed: boolean;
  toggleLabel: string;
  navigateLabel?: string;
  count?: number | null;
  countLabel?: string;
  controls?: ReactNode;
  controlsLabel?: string;
  feedback?: ReactNode;
  footer?: ReactNode;
  /** null suppresses the empty message while loading or showing an error. */
  emptyLabel?: string | null;
}
type Drag = {
  id: string;
  pointer: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  width: number;
  fontFamily: string;
  active: boolean;
};

const KanbanCard = memo(function KanbanCard({
  item,
  lifted,
  draggable,
  start,
  move,
  finish,
  stop,
}: {
  item: KanbanItem;
  lifted: boolean;
  draggable: boolean;
  start: (event: PointerEvent<HTMLElement>, item: KanbanItem) => void;
  move: (event: PointerEvent<HTMLElement>) => boolean;
  finish: (event: PointerEvent<HTMLElement>) => void;
  stop: () => void;
}) {
  const suppressClick = useRef(false);
  return (
    <article
      className={styles.card}
      data-kanban-card={item.id}
      data-lifted={lifted}
      data-draggable={draggable}
      aria-label={item.subtitle}
      onPointerDown={(event) => {
        suppressClick.current = false;
        if (draggable) start(event, item);
      }}
      onPointerMove={(event) => {
        if (move(event)) suppressClick.current = true;
      }}
      onPointerUp={finish}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onClickCapture={(event) => {
        if (suppressClick.current && event.detail > 0) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onDragStart={(event) => event.preventDefault()}
    >
      <div className={styles.cardHeader}>
        {draggable && (
          <button
            type="button"
            className={styles.grip}
            aria-label={item.dragLabel}
            tabIndex={-1}
            data-kanban-drag="handle"
            onClick={(event) => event.preventDefault()}
          >
            <svg width="12" height="20" viewBox="0 0 12 20" aria-hidden="true">
              <g fill="currentColor">
                {[5, 10, 15].flatMap((y) => [3, 8].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" />))}
              </g>
            </svg>
          </button>
        )}
        <button
          className={styles.identity}
          data-kanban-drag="identity"
          type="button"
          onClick={item.onOpen}
          title={item.title}
          aria-label={item.title}
        >
          <span className={styles.title}>{item.title}</span>
          <span className={styles.subtitle}>{item.subtitle}</span>
        </button>
        {item.actionControl !== undefined ? (
          item.actionControl
        ) : item.actions.length > 0 ? (
          <CardActionsMenu label={item.actionLabel} options={item.actions} />
        ) : null}
      </div>
      {item.body}
      {item.footer}
    </article>
  );
});

/** Presentation-only pointer board. Menus provide the same actions for keyboard and touch users. */
export function KanbanBoard({
  columns,
  label,
  emptyLabel,
  active = true,
  dropLabel,
  onDrop,
  onToggle,
}: {
  columns: readonly KanbanColumn[];
  label: string;
  emptyLabel: string;
  active?: boolean;
  dropLabel: (itemId: string, columnId: string) => string | null;
  onDrop: (itemId: string, columnId: string) => void;
  onToggle: (columnId: string) => void;
}) {
  const board = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [openControls, setOpenControls] = useState<ReadonlySet<string>>(new Set());
  const [visibleColumn, setVisibleColumn] = useState(columns[0]?.id);
  const [height, setHeight] = useState(500);
  const callbacks = useRef({ dropLabel, onDrop });
  callbacks.current = { dropLabel, onDrop };
  const stop = useCallback(() => {
    dragRef.current = null;
    setDrag(null);
    setTarget(null);
  }, []);
  const hit = useCallback((x: number, y: number) => {
    const column = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-kanban-column]');
    return column && board.current?.contains(column) ? column : null;
  }, []);
  useEffect(() => {
    if (!active) {
      stop();
      return;
    }
    const element = board.current;
    if (!element) return;
    const resize = () => setHeight(Math.max(280, window.innerHeight - element.getBoundingClientRect().top - 44));
    const observer = new ResizeObserver(resize);
    if (element.parentElement) observer.observe(element.parentElement);
    window.addEventListener('resize', resize);
    resize();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [active, stop]);
  useEffect(() => {
    if (!drag?.active) return;
    let frame = 0;
    const scroll = () => {
      const current = dragRef.current,
        element = board.current;
      if (!current || !element) return;
      const bounds = element.getBoundingClientRect();
      const speed = (point: number, start: number, end: number) =>
        point < start + 44
          ? -Math.min(14, (start + 44 - point) / 3)
          : point > end - 44
            ? Math.min(14, (point - end + 44) / 3)
            : 0;
      if (current.y >= bounds.top && current.y <= bounds.bottom)
        element.scrollLeft += speed(current.x, bounds.left, bounds.right);
      const column = hit(current.x, current.y);
      const scroller = column?.querySelector<HTMLElement>('[data-kanban-scroll]');
      if (scroller) {
        const rect = scroller.getBoundingClientRect();
        scroller.scrollTop += speed(current.y, rect.top, rect.bottom);
      }
      setTarget(column?.dataset.kanbanColumn ?? null);
      frame = requestAnimationFrame(scroll);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') stop();
    };
    const hidden = () => {
      if (document.hidden) stop();
    };
    window.addEventListener('keydown', escape);
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', hidden);
    frame = requestAnimationFrame(scroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', escape);
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [drag?.active, hit, stop]);
  const start = useCallback((event: PointerEvent<HTMLElement>, item: KanbanItem) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const origin = event.target as Element;
    // Touch users can scroll from the card body and deliberately drag with the grip.
    if (event.pointerType === 'touch' && !origin.closest('[data-kanban-drag="handle"]')) return;
    const control = origin.closest(
      'button, a, input, select, textarea, [role="button"], [role="link"], [contenteditable]:not([contenteditable="false"]), [data-kanban-no-drag]',
    );
    if (control && !control.hasAttribute('data-kanban-drag')) return;
    const rect = event.currentTarget.getBoundingClientRect();
    // Keep the original click target, so a simple click on the title still opens it.
    origin.setPointerCapture(event.pointerId);
    const value = {
      id: item.id,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dx: event.clientX - rect.left,
      dy: event.clientY - rect.top,
      width: rect.width,
      fontFamily: getComputedStyle(event.currentTarget).fontFamily,
      active: false,
    };
    dragRef.current = value;
    setDrag(value);
  }, []);
  const move = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const current = dragRef.current;
      if (!current || current.pointer !== event.pointerId) return false;
      const value = {
        ...current,
        x: event.clientX,
        y: event.clientY,
        active: current.active || Math.hypot(event.clientX - current.x, event.clientY - current.y) > 5,
      };
      if (!value.active) return false;
      dragRef.current = value;
      setDrag(value);
      setTarget(hit(value.x, value.y)?.dataset.kanbanColumn ?? null);
      return true;
    },
    [hit],
  );
  const finish = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const current = dragRef.current;
      if (!current || current.pointer !== event.pointerId) return;
      const destination = hit(event.clientX, event.clientY)?.dataset.kanbanColumn;
      stop();
      if (current?.active && destination && callbacks.current.dropLabel(current.id, destination))
        callbacks.current.onDrop(current.id, destination);
    },
    [hit, stop],
  );
  const lifted = drag?.active ? columns.flatMap((column) => column.items).find((item) => item.id === drag.id) : null;
  const hint = drag?.active && target ? dropLabel(drag.id, target) : null;
  const navigate = (column: KanbanColumn) => {
    if (column.collapsed) onToggle(column.id);
    setVisibleColumn(column.id);
    requestAnimationFrame(() => {
      const root = board.current;
      const target = Array.from(root?.children ?? []).find(
        (element) => (element as HTMLElement).dataset.kanbanColumn === column.id,
      );
      if (root && target)
        root.scrollTo({
          left: root.scrollLeft + target.getBoundingClientRect().left - root.getBoundingClientRect().left,
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        });
    });
  };
  return (
    <>
      <div className={styles.frame}>
        <nav className={styles.mobileNavigation} aria-label={label}>
          {columns.map((column) => (
            <button
              key={column.id}
              type="button"
              aria-label={column.navigateLabel ?? column.label}
              aria-pressed={visibleColumn === column.id}
              onClick={() => navigate(column)}
            >
              {column.label}
              <span>{column.count === null ? '—' : (column.count ?? column.items.length)}</span>
            </button>
          ))}
        </nav>
        <div
          ref={board}
          onScroll={() => {
            const root = board.current;
            if (!root) return;
            const left = root.getBoundingClientRect().left;
            const closest = Array.from(root.children).reduce<Element | null>(
              (best, item) =>
                !best ||
                Math.abs(item.getBoundingClientRect().left - left) < Math.abs(best.getBoundingClientRect().left - left)
                  ? item
                  : best,
              null,
            );
            if (closest) setVisibleColumn((closest as HTMLElement).dataset.kanbanColumn);
          }}
          role="region"
          aria-label={label}
          tabIndex={0}
          className={styles.board}
          style={{ height }}
        >
          {columns.map((column) => {
            const valid = !!drag?.active && !!dropLabel(drag.id, column.id);
            const hovered = valid && target === column.id;
            return (
              <section
                key={column.id}
                data-kanban-column={column.id}
                data-tone={column.tone}
                data-collapsed={column.collapsed}
                data-drop={hovered}
                data-available={valid}
                className={styles.column}
                aria-label={column.label}
              >
                <header className={styles.columnHeader}>
                  <span className={styles.dot} aria-hidden="true" />
                  <h3>{column.label}</h3>
                  <span className={styles.count} aria-label={column.countLabel}>
                    {column.count === null ? '—' : (column.count ?? column.items.length)}
                  </span>
                  {!column.collapsed && column.controls && (
                    <button
                      type="button"
                      className={styles.controlToggle}
                      aria-label={column.controlsLabel ?? column.label}
                      aria-expanded={openControls.has(column.id)}
                      onClick={() =>
                        setOpenControls((current) => {
                          const next = new Set(current);
                          if (!next.delete(column.id)) next.add(column.id);
                          return next;
                        })
                      }
                    >
                      <SlidersHorizontal size={16} />
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.collapse}
                    aria-label={column.toggleLabel}
                    aria-expanded={!column.collapsed}
                    onClick={() => onToggle(column.id)}
                  >
                    {column.collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                  </button>
                </header>
                {!column.collapsed && column.controls && (
                  <div className={styles.controls} data-open={openControls.has(column.id)}>
                    {column.controls}
                  </div>
                )}
                {!column.collapsed && (
                  <div className={styles.cards} data-kanban-scroll>
                    {column.feedback}
                    {hovered && <div className={styles.dropZone}>{dropLabel(drag!.id, column.id)}</div>}
                    {column.items.map((item) => (
                      <KanbanCard
                        key={item.id}
                        item={item}
                        lifted={!!drag?.active && drag.id === item.id}
                        draggable={columns.some((target) => !!dropLabel(item.id, target.id))}
                        start={start}
                        move={move}
                        finish={finish}
                        stop={stop}
                      />
                    ))}
                    {!column.items.length && !hovered && column.emptyLabel !== null && (
                      <p className={styles.empty}>{column.emptyLabel ?? emptyLabel}</p>
                    )}
                    {column.footer}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
      <span className={styles.announcement} role="status" aria-live="polite">
        {hint}
      </span>
      {lifted &&
        drag &&
        createPortal(
          // Intentional viewport overlay: a dragged card crosses columns without leaving document flow in its source.
          <div
            className={styles.floating}
            aria-hidden="true"
            inert
            style={
              {
                width: drag.width,
                fontFamily: drag.fontFamily,
                transform: `translate(${drag.x - drag.dx}px, ${drag.y - drag.dy}px) rotate(1.5deg)`,
              } as CSSProperties
            }
          >
            <KanbanCard item={lifted} lifted={false} draggable start={start} move={move} finish={finish} stop={stop} />
          </div>,
          document.fullscreenElement ?? document.body,
        )}
    </>
  );
}
