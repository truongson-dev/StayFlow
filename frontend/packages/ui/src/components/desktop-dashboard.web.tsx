import { useId, type ReactNode } from 'react';
import type { HelpContent } from './help-content';
import { HelpTip } from './help-tip';
import styles from './desktop-dashboard.module.css';

export type StatTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

/** KPI tile: icon, large value, label and an optional hint line. Data comes from the caller. */
export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'info',
  index = 0,
  compact = false,
  labelLines,
  help,
  onPress,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon: ReactNode;
  tone?: StatTone;
  /** Position in its grid; staggers the entrance animation. */
  index?: number;
  /** Smaller tile for secondary summaries above a list. */
  compact?: boolean;
  /**
   * Height kept for the label, in lines, so the values of a row of tiles line up whatever label wraps (R7-console-06).
   * A label longer than that is cut with an ellipsis and read in full from its title.
   */
  labelLines?: 1 | 2;
  /**
   * What the figure means, behind a "?" beside the label. The label then wraps in full so the icon is never cut off.
   * On a tile that is also a button the icon is not inside the button (see below).
   */
  help?: HelpContent;
  /** Optional drilldown; the caller owns the destination and access permission. */
  onPress?: () => void;
}) {
  const id = useId();
  // A text value is sized from its length, so an amount never wraps and its "₫" never drops to a line of its own.
  const chars = typeof value === 'string' || typeof value === 'number' ? String(value).length : undefined;
  const tile = (
    <div
      className={`${styles.stat} ${compact ? styles.statCompact : ''}`}
      data-tone={tone}
      style={{ ['--stat-index' as string]: index }}
    >
      <span className={styles.statIcon}>{icon}</span>
      <span className={styles.statBody}>
        <span
          className={styles.statLabel}
          title={help ? undefined : label}
          style={labelLines ? { ['--stat-label-lines' as string]: labelLines } : undefined}
          data-reserved={labelLines ? '' : undefined}
          data-help={help ? '' : undefined}
        >
          <span id={`${id}-label`}>{label}</span>
          {help && <HelpTip subject={label} help={help} />}
        </span>
        <b
          id={`${id}-value`}
          className={styles.statValue}
          style={chars ? { ['--stat-chars' as string]: chars } : undefined}
        >
          {value}
        </b>
        {hint && (
          <span id={`${id}-hint`} className={styles.statHint}>
            {hint}
          </span>
        )}
      </span>
      {onPress && (
        <span aria-hidden="true" className={styles.statArrow}>
          →
        </span>
      )}
    </div>
  );
  if (!onPress) return tile;
  // A tile that opens something is a button, and a button cannot hold the "?" button. The press target is a sibling laid
  // under the tile in the same grid cell; the tile above it lets presses fall through to it except on the "?".
  return (
    <div className={styles.statFrame}>
      <button
        type="button"
        className={styles.statPress}
        onClick={onPress}
        aria-labelledby={`${id}-label ${id}-value${hint ? ` ${id}-hint` : ''}`}
      />
      {tile}
    </div>
  );
}

/** Titled card frame for a dashboard chart. */
export function ChartCard({
  title,
  meta,
  help,
  children,
}: {
  title: string;
  meta?: ReactNode;
  /** What the chart shows, behind a "?" after the title. */
  help?: HelpContent;
  children: ReactNode;
}) {
  return (
    <section className={styles.card} aria-label={title}>
      <div className={styles.cardHead}>
        <div className={styles.cardTitleRow}>
          <h2 className={styles.cardTitle}>{title}</h2>
          {help && <HelpTip subject={title} help={help} />}
        </div>
        {meta && <span className={styles.cardMeta}>{meta}</span>}
      </div>
      {children}
    </section>
  );
}

export type NoticeTone = 'info' | 'caution' | 'alert';

/** A soft tinted card with one plain sentence: the tint says how much attention it asks for, never its only signal. */
export function NoticeCard({
  title,
  tone = 'info',
  icon,
  children,
}: {
  title: string;
  tone?: NoticeTone;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.notice} data-tone={tone} aria-label={title}>
      <span className={styles.noticeIcon}>{icon}</span>
      <div className={styles.noticeBody}>
        <h3 className={styles.noticeTitle}>{title}</h3>
        <p className={styles.noticeText}>{children}</p>
      </div>
    </section>
  );
}

/** Short description under the page header. */
export function PageIntro({ children }: { children: ReactNode }) {
  return <p className={styles.intro}>{children}</p>;
}
