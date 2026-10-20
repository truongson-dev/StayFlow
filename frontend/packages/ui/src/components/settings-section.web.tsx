import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from '../icons';
import { Button } from './button';
import styles from './settings-section.module.css';

/** Independent disclosures retain mounted content so collapsing never discards a draft. */
export function SettingsSection({
  title,
  summary,
  leading,
  aside,
  actions,
  children,
  footer,
  defaultOpen = false,
}: {
  title: string;
  summary?: string;
  leading?: ReactNode;
  /** Non-interactive status content placed before the disclosure chevron. */
  aside?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  defaultOpen?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>
        <button
          type="button"
          id={`${id}-heading`}
          className={styles.trigger}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          onClick={() => setOpen((value) => !value)}
        >
          {leading && (
            <span className={styles.leading} aria-hidden="true">
              {leading}
            </span>
          )}
          <span className={styles.copy}>
            <span className={styles.title}>{title}</span>
            {summary && <span className={styles.summary}>{summary}</span>}
          </span>
          <span className={styles.trailing}>
            {aside && <span className={styles.status}>{aside}</span>}
            <span className={styles.chevron} aria-hidden="true">
              <ChevronDown size={18} color="$muted" />
            </span>
          </span>
        </button>
      </h2>
      <div id={`${id}-panel`} aria-labelledby={`${id}-heading`} hidden={!open} className={styles.panel}>
        {actions && <div className={styles.actions}>{actions}</div>}
        {children}
        {footer && <div className={styles.footer}>{footer}</div>}
      </div>
    </section>
  );
}

/** Labeled reading values or an explicitly opened editor, grouped under one heading. */
export function SettingsReadGroup({
  title,
  rows,
  children,
}: {
  title?: string;
  rows?: readonly { label: string; value: ReactNode }[];
  children?: ReactNode;
}) {
  return (
    <section className={styles.group}>
      {title && <h3 className={styles.groupTitle}>{title}</h3>}
      {rows && (
        <dl className={styles.values}>
          {rows.map((row) => (
            <div className={styles.valueRow} key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children && <div className={styles.fields}>{children}</div>}
    </section>
  );
}

/** Editing workflow remains caller-owned; this only lays out its final actions and validation. */
export function SettingsEditorActions({
  cancelLabel,
  saveLabel,
  onCancel,
  onSave,
  busy = false,
  saveDisabled = false,
  error,
}: {
  cancelLabel: string;
  saveLabel: string;
  onCancel: () => void;
  onSave: () => void;
  busy?: boolean;
  saveDisabled?: boolean;
  error?: string;
}) {
  return (
    <div className={styles.editorFooter}>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.editorButtons}>
        <Button intent="outline" disabled={busy} onPress={onCancel}>
          {cancelLabel}
        </Button>
        <Button disabled={busy || saveDisabled || Boolean(error)} onPress={onSave}>
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}
