import { useId, type ReactNode } from 'react';
import { ArrowRight, Calendar } from '../icons';
import styles from './record-detail.module.css';
import { ControlDensityProvider } from './control-density';
import { Badge } from './badge';

export interface RecordField {
  label: string;
  value: ReactNode;
  wide?: boolean;
  figure?: boolean;
}

/** Shared record presentation; callers supply labels, values, permissions and actions. */
export function RecordToolbar({
  meta,
  actions,
  compact = false,
}: {
  meta?: ReactNode;
  actions?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={styles.toolbar} data-compact={compact}>
      <div className={styles.meta}>{meta}</div>
      {actions && (
        <ControlDensityProvider density="compact">
          <div className={styles.actions}>{actions}</div>
        </ControlDensityProvider>
      )}
    </div>
  );
}

export function RecordSection({
  title,
  icon,
  aside,
  count,
  inset = false,
  divider = true,
  children,
}: {
  title: string;
  icon?: ReactNode;
  aside?: ReactNode;
  /** Collection totals belong beside the title; reserve aside for independent actions. */
  count?: number;
  /** Align short reading content with the heading text, leaving collection cards full width. */
  inset?: boolean;
  divider?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className={styles.section} data-divider={divider} aria-labelledby={id}>
      <header className={styles.sectionHeading}>
        {icon && (
          <span className={styles.icon} aria-hidden="true">
            {icon}
          </span>
        )}
        <h2 id={id}>
          {title}
          {count !== undefined && <Badge marginLeft={8}>{count}</Badge>}
        </h2>
        {aside && <div className={styles.aside}>{aside}</div>}
      </header>
      <div className={inset ? styles.sectionContentInset : styles.sectionContent}>{children}</div>
    </section>
  );
}

export function RecordFields({
  items,
  columns = 2,
  layout = 'grid',
}: {
  items: readonly RecordField[];
  columns?: 2 | 3;
  layout?: 'grid' | 'rows';
}) {
  return (
    <dl className={styles.fields} data-columns={columns} data-layout={layout}>
      {items.map((item) => (
        <div
          key={item.label}
          data-record-field
          data-wide={item.wide || undefined}
          data-figure={item.figure || undefined}
        >
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function RecordRange({
  from,
  to,
  compact = false,
  appearance = 'surface',
  action,
}: {
  from: { label: string; context?: ReactNode; value: ReactNode; detail?: ReactNode };
  to: { label: string; context?: ReactNode; value: ReactNode; detail?: ReactNode };
  compact?: boolean;
  /** A flat timeline keeps date ranges readable inside an existing card without nesting another filled surface. */
  appearance?: 'surface' | 'timeline' | 'split';
  action?: ReactNode;
}) {
  const item = (value: { label: string; context?: ReactNode; value: ReactNode; detail?: ReactNode }) => (
    <div className={styles.rangeItem}>
      <span className={styles.icon} aria-hidden="true">
        <Calendar size={22} color="$actionTextThemed" />
      </span>
      <dl data-record-field>
        <div className={styles.rangeLabel}>
          <dt>{value.label}</dt>
          {value.context && <dd className={styles.rangeContext}>{value.context}</dd>}
        </div>
        <div className={styles.rangeValue}>
          <dd>{value.value}</dd>
          {value.detail && <dd className={styles.rangeDetail}>{value.detail}</dd>}
        </div>
      </dl>
    </div>
  );
  return (
    <div className={styles.range} data-compact={compact} data-appearance={appearance}>
      {item(from)}
      <span className={styles.rangeArrow} aria-hidden="true">
        <ArrowRight size={20} color={appearance === 'timeline' ? '$primary' : '$actionMutedThemed'} />
      </span>
      {item(to)}
      {action && <div className={styles.rangeAction}>{action}</div>}
    </div>
  );
}

export function RecordIdentity({ name, detail }: { name: string; detail?: ReactNode }) {
  return (
    <div className={styles.identity}>
      <strong>{name}</strong>
      {detail && <div>{detail}</div>}
    </div>
  );
}

export function RecordCard({
  title,
  subtitle,
  leading,
  status,
  fields,
  label,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  leading?: ReactNode;
  status?: ReactNode;
  fields: readonly RecordField[];
  label?: string;
  /** Independent controls stay outside the record's title/content and use shared action geometry. */
  actions?: ReactNode;
}) {
  return (
    <article className={styles.card} aria-label={label ?? title}>
      <header className={styles.cardHeading}>
        {leading && (
          <span className={styles.cardIcon} aria-hidden="true">
            {leading}
          </span>
        )}
        <div className={styles.cardTitle}>
          <h3>{title}</h3>
          {subtitle && <div className={styles.subtitle}>{subtitle}</div>}
        </div>
        {status && <div className={styles.cardStatus}>{status}</div>}
      </header>
      <div className={styles.cardFields}>
        <RecordFields items={fields} columns={fields.length >= 3 ? 3 : 2} />
      </div>
      {actions && (
        <ControlDensityProvider density="compact">
          <footer className={styles.cardActions}>{actions}</footer>
        </ControlDensityProvider>
      )}
    </article>
  );
}

export interface RecordSummaryRow {
  label: string;
  value: ReactNode;
  emphasis?: boolean;
}

export function RecordSummary({
  rows,
  balance,
  appearance = 'card',
}: {
  rows: readonly RecordSummaryRow[];
  balance?: RecordSummaryRow;
  appearance?: 'card' | 'flat';
}) {
  return (
    <div className={styles.summary} data-appearance={appearance}>
      <dl>
        {rows.map((row) => (
          <div key={row.label} data-record-field data-emphasis={row.emphasis || undefined}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      {balance && (
        <dl className={styles.balance}>
          <div data-record-field>
            <dt>{balance.label}</dt>
            <dd>{balance.value}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
