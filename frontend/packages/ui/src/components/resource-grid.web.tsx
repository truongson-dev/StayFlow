import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Calendar, ChevronDown, ChevronRight } from '../icons';
import { useUiText } from '../i18n/use-ui-text';
import styles from './resource-grid.module.css';

export type ResourceTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/** Display values and actions only: resource state, permissions and formatting belong to the caller. */
export interface ResourceGridItem {
  id: string;
  label: string;
  title: string;
  subtitle?: ReactNode;
  leading?: ReactNode;
  status?: { label: string; tone: ResourceTone };
  /** Non-interactive content inside the primary opener. Put independent controls in actions. */
  content?: ReactNode;
  /** Preformatted dates; full date/time details remain available through description. */
  period?: { start: string; end: string; description?: string };
  footer?: ReactNode;
  actions?: ReactNode;
  current?: boolean;
  selected?: boolean;
  disabled?: boolean;
  /** An omitted callback renders readable content, never a button that does nothing. */
  onPress?: () => void;
}

export type ResourceCardField = 'leading' | 'subtitle' | 'status' | 'content' | 'period' | 'footer' | 'actions';

export interface ResourceGridGroup {
  id: string;
  label: string;
  itemIds: readonly string[];
  collapsed?: boolean;
}

export interface ResourceGridProps {
  label: string;
  items: readonly ResourceGridItem[];
  groups?: readonly ResourceGridGroup[];
  onGroupToggle?: (groupId: string) => void;
  /** Minimal is a brief status rack; detail remains in the resource opener. */
  density?: 'comfortable' | 'compact' | 'minimal';
  /** Small fits compact operational content. Normal preserves the existing card geometry. */
  cardSize?: 'normal' | 'small' | 'xsmall';
  /** Identity/title always stays visible; omitted fields means the complete card. */
  cardFields?: readonly ResourceCardField[];
  /** Opt into compact cards on narrow screens while retaining the wider canvas density. */
  narrowDensity?: 'compact';
  /** Bounded canvas; remaining measures available viewport space without positioning content. */
  viewportHeight?: string;
  empty?: ReactNode;
}

function ResourceCard({
  item,
  minimal,
  fields,
}: {
  item: ResourceGridItem;
  minimal: boolean;
  fields?: readonly ResourceCardField[];
}) {
  const shows = (field: ResourceCardField) => !fields || fields.includes(field);
  const status = shows('status') && item.status && (
    <span className={styles.status} data-tone={item.status.tone}>
      {item.status.label}
    </span>
  );
  const content = (
    <>
      <div className={styles.cardHeading}>
        <div className={styles.titleRow}>
          {shows('leading') && item.leading && (
            <span className={styles.leading} aria-hidden="true">
              {item.leading}
            </span>
          )}
          <strong className={styles.title}>{item.title}</strong>
          {!minimal && status}
        </div>
        {minimal && status}
        {shows('subtitle') && item.subtitle && (
          <div className={styles.subtitle} title={typeof item.subtitle === 'string' ? item.subtitle : undefined}>
            {item.subtitle}
          </div>
        )}
      </div>
      {shows('content') && item.content && <div className={styles.cardContent}>{item.content}</div>}
      {((shows('period') && item.period) || (shows('footer') && item.footer)) && (
        <div className={styles.cardFooter}>
          {shows('period') && item.period && (
            <span className={styles.period} title={item.period.description}>
              <Calendar size={13} aria-hidden="true" />
              <span>
                {item.period.start} → {item.period.end}
              </span>
            </span>
          )}
          {shows('footer') && item.footer}
        </div>
      )}
    </>
  );
  return (
    <li className={styles.card} data-current={item.current || undefined} data-selected={item.selected || undefined}>
      {item.onPress ? (
        <button
          type="button"
          className={styles.opener}
          aria-label={item.label}
          aria-current={item.current ? 'true' : undefined}
          aria-pressed={item.selected}
          disabled={item.disabled}
          onClick={item.onPress}
        >
          {content}
        </button>
      ) : (
        <article className={styles.reading} aria-label={item.label}>
          {content}
        </article>
      )}
      {shows('actions') && item.actions && <div className={styles.cardActions}>{item.actions}</div>}
    </li>
  );
}

/** A resource rack shared by wide management screens and narrow desk panels. It owns no business state. */
export function ResourceGrid({
  label,
  items,
  groups,
  onGroupToggle,
  density = 'comfortable',
  cardSize = 'normal',
  cardFields,
  narrowDensity,
  viewportHeight,
  empty,
}: ResourceGridProps) {
  const t = useUiText();
  const id = useId();
  const ref = useRef<HTMLElement>(null);
  const [remaining, setRemaining] = useState(360);
  useEffect(() => {
    const element = ref.current;
    if (!element || viewportHeight !== 'remaining') return;
    const measure = () =>
      setRemaining(Math.max(160, globalThis.innerHeight - element.getBoundingClientRect().top - 16));
    const observer = new ResizeObserver(measure);
    if (element.parentElement) observer.observe(element.parentElement);
    globalThis.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      globalThis.removeEventListener('resize', measure);
    };
  }, [viewportHeight]);
  // A resource appears once, even when a refreshed group still contains an old membership.
  const byId = new Map(items.map((item) => [item.id, item]));
  const assigned = new Set<string>();
  const sections = (groups ?? []).flatMap((group) => {
    const grouped = group.itemIds.flatMap((key) => {
      const item = byId.get(key);
      if (!item || assigned.has(key)) return [];
      assigned.add(key);
      return [item];
    });
    return grouped.length ? [{ group, items: grouped }] : [];
  });
  const remainingItems = [...byId.values()].filter((item) => !assigned.has(item.id));
  const list = (entries: readonly ResourceGridItem[], listId?: string, hidden?: boolean) => (
    <ul id={listId} className={styles.grid} hidden={hidden}>
      {entries.map((item) => (
        <ResourceCard
          key={item.id}
          item={item}
          minimal={density === 'minimal' || cardSize === 'small'}
          fields={cardFields}
        />
      ))}
    </ul>
  );
  return (
    <section
      ref={ref}
      aria-label={label}
      className={styles.viewport}
      data-density={density}
      data-card-size={cardSize}
      data-narrow-density={narrowDensity}
      data-bounded={viewportHeight ? '' : undefined}
      style={
        viewportHeight ? { height: viewportHeight === 'remaining' ? `${remaining}px` : viewportHeight } : undefined
      }
    >
      {!items.length ? (
        <div className={styles.empty} role="status">
          {empty ?? t('Không có kết quả phù hợp')}
        </div>
      ) : (
        <>
          {sections.map(({ group, items: entries }) => {
            const listId = `${id}-${group.id}`;
            const collapsible = Boolean(onGroupToggle);
            return (
              <section key={group.id} className={styles.group} aria-labelledby={`${listId}-heading`}>
                <h3 id={`${listId}-heading`} className={styles.groupHeading}>
                  {collapsible ? (
                    <button
                      type="button"
                      className={styles.groupToggle}
                      aria-expanded={!group.collapsed}
                      aria-controls={listId}
                      onClick={() => onGroupToggle?.(group.id)}
                    >
                      {group.collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                      {group.label}
                    </button>
                  ) : (
                    <span className={styles.groupLabel}>{group.label}</span>
                  )}
                </h3>
                {list(entries, listId, collapsible && group.collapsed)}
              </section>
            );
          })}
          {!!remainingItems.length && list(remainingItems)}
        </>
      )}
    </section>
  );
}
