import { Fragment, useState, useEffect, useId, useRef, type ReactNode } from 'react';
import { ArrowRight, Building2, MessageSquareText, PanelLeft, Plus, Search, Send, Square, X } from '../icons';
import styles from './assistant-chat.module.css';
import { MessageBubble } from './message-bubble.web';

/** Desktop assistant presentation adapted from chatbot-care's history/composer. No business data or transport. */
export function AssistantWorkspace({
  sidebar,
  header,
  composer,
  children,
  historyOpen,
}: {
  sidebar: ReactNode;
  header: ReactNode;
  composer: ReactNode;
  children: ReactNode;
  historyOpen: boolean;
}) {
  return (
    <div className={styles.workspace} data-history-open={historyOpen}>
      <aside className={styles.sidebar}>{sidebar}</aside>
      <section className={styles.chat}>
        <header className={styles.header}>{header}</header>
        {children}
        <div className={styles.composerSlot}>{composer}</div>
      </section>
    </div>
  );
}

export function AssistantHistory({
  title,
  newLabel,
  searchLabel,
  emptyLabel,
  closeLabel,
  query,
  onQuery,
  onNew,
  onClose,
  selectedId,
  groups,
  onSelect,
  actions,
  footer,
}: {
  title: string;
  newLabel: string;
  searchLabel: string;
  emptyLabel: string;
  closeLabel: string;
  query: string;
  onQuery: (value: string) => void;
  onNew: () => void;
  onClose: () => void;
  selectedId: string | null;
  /** Ordered by the consumer; an empty group is not shown. */
  groups: readonly { label: string; items: readonly { id: string; title: string }[] }[];
  onSelect: (id: string) => void;
  actions: (id: string) => ReactNode;
  footer?: ReactNode;
}) {
  const shown = groups.filter((group) => group.items.length > 0);
  return (
    <>
      <div className={styles.mobileHistoryToggle}>
        <AssistantAction label={closeLabel} expanded onPress={onClose}>
          <PanelLeft size={18} />
        </AssistantAction>
      </div>
      <button type="button" className={styles.newConversation} onClick={onNew}>
        <Plus size={18} />
        {newLabel}
      </button>
      <label className={styles.search}>
        <Search size={16} />
        <input
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={searchLabel}
          aria-label={searchLabel}
        />
      </label>
      <nav className={styles.historyList} aria-label={title}>
        {shown.length === 0 && <p className={styles.hint}>{emptyLabel}</p>}
        {shown.map((group) => (
          <Fragment key={group.label}>
            <h3 className={styles.historyGroup}>{group.label}</h3>
            {group.items.map((item) => (
              <div key={item.id} className={styles.historyItem} data-selected={item.id === selectedId}>
                <button
                  type="button"
                  className={styles.historySelect}
                  onClick={() => onSelect(item.id)}
                  aria-current={item.id === selectedId ? 'true' : undefined}
                  title={item.title}
                >
                  <MessageSquareText size={16} />
                  <span>{item.title}</span>
                </button>
                <div className={styles.historyActions}>{actions(item.id)}</div>
              </div>
            ))}
          </Fragment>
        ))}
      </nav>
      {footer != null && <div className={styles.historyFooter}>{footer}</div>}
    </>
  );
}

/** The consumer supplies the percentage; quota units and calculation belong to the backend. */
export function AssistantUsage({
  title,
  unavailableLabel,
  percentage,
  locale,
  pendingLabel,
}: {
  title: string;
  unavailableLabel: string;
  percentage?: number | null;
  locale?: string;
  pendingLabel?: string;
}) {
  const valid = typeof percentage === 'number' && Number.isFinite(percentage) && percentage >= 0 && percentage <= 100;
  return (
    <section className={styles.usage} aria-label={title} title={pendingLabel}>
      <div className={styles.usageHeading}>
        <strong>{title}</strong>
        <span>
          {valid
            ? new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(percentage / 100)
            : '—'}
        </span>
      </div>
      {pendingLabel && <span className={styles.hint}>{pendingLabel}</span>}
      {valid ? (
        <progress className={styles.usageProgress} value={percentage} max={100} aria-label={title} />
      ) : (
        <div
          className={styles.usageProgress}
          role="progressbar"
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={unavailableLabel}
          title={unavailableLabel}
        />
      )}
    </section>
  );
}

export function AssistantHeading({
  title,
  historyLabel,
  historyOpen,
  onToggleHistory,
  actions,
}: {
  title: string;
  historyLabel: string;
  historyOpen: boolean;
  onToggleHistory: () => void;
  actions?: ReactNode;
}) {
  return (
    <>
      <AssistantAction label={historyLabel} expanded={historyOpen} onPress={onToggleHistory}>
        <PanelLeft size={19} />
      </AssistantAction>
      <h2 className={styles.title}>{title}</h2>
      {actions}
    </>
  );
}

export function AssistantTranscript({
  children,
  label,
  revision,
}: {
  children: ReactNode;
  label: string;
  revision: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (follow.current && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [revision]);
  useEffect(() => {
    const viewport = ref.current;
    const column = viewport?.firstElementChild;
    if (!viewport || !column || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (follow.current) viewport.scrollTop = viewport.scrollHeight;
    });
    observer.observe(column);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      className={styles.transcript}
      ref={ref}
      role="log"
      aria-label={label}
      aria-live="polite"
      aria-relevant="additions"
      onScroll={(e) => {
        const el = e.currentTarget;
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
      }}
    >
      <div className={styles.messageColumn}>{children}</div>
    </div>
  );
}

export function AssistantMessage({
  role,
  label,
  children,
  actions,
}: {
  role: 'user' | 'assistant';
  label: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  if (role === 'user') {
    return (
      <div className={styles.userMessage}>
        <MessageBubble
          own
          presentation="compact"
          tone="neutral"
          label={label}
          actions={actions}
          actionPlacement="below"
        >
          {children}
        </MessageBubble>
      </div>
    );
  }
  return (
    <article className={styles.message} data-role={role} aria-label={label}>
      <div className={styles.messageBody}>
        <div className={styles.messageContent}>{children}</div>
        {actions && <div className={styles.messageActions}>{actions}</div>}
      </div>
    </article>
  );
}

/** A visible, accessible in-message status, without exposing model reasoning. */
export function AssistantProgress({ label }: { label: string }) {
  return (
    <div className={styles.progressStatus} role="status" aria-live="polite">
      <span className={styles.progressDots} aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>{label}</span>
    </div>
  );
}

export function AssistantAction({
  label,
  onPress,
  children,
  expanded,
  showLabel = false,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
  expanded?: boolean;
  showLabel?: boolean;
}) {
  return (
    <button
      type="button"
      className={showLabel ? `${styles.iconAction} ${styles.textAction}` : styles.iconAction}
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      onClick={onPress}
    >
      {children}
      {showLabel && <span>{label}</span>}
    </button>
  );
}

/** A citation is a callback button, never a model-supplied URL. The consumer resolves its allowed record. */
export function AssistantCitation({ label, onOpen, index }: { label: string; onOpen: () => void; index?: number }) {
  return (
    <button type="button" className={styles.citation} data-inline={index !== undefined} onClick={onOpen}>
      {index !== undefined && <span>[{index}]</span>}
      <span>{label}</span>
      <ArrowRight size={14} />
    </button>
  );
}

export function AssistantTable({
  headers,
  rows,
  label,
  previewRows,
  moreLabel = 'Xem thêm',
  lessLabel = 'Thu gọn',
}: {
  headers: string[];
  rows: { id: string; cells: ReactNode[] }[];
  label: string;
  previewRows?: number;
  moreLabel?: string;
  lessLabel?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasMore = previewRows !== undefined && rows.length > previewRows;
  const visibleRows = hasMore && !expanded ? rows.slice(0, previewRows) : rows;
  return (
    <div className={styles.tableScroll} tabIndex={0} role="region" aria-label={label}>
      <table className={styles.table}>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visibleRows.map((row) => (
            <tr key={row.id}>
              {row.cells.map((cell, i) => (
                <td key={i}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {hasMore && (
        <button
          type="button"
          className={styles.tableMore}
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? lessLabel : `${moreLabel} (${rows.length - (previewRows ?? 0)})`}
        </button>
      )}
    </div>
  );
}

export function AssistantWelcome({
  title,
  description,
  suggestions,
  onSelect,
}: {
  title: string;
  description: string;
  suggestions: string[];
  onSelect: (text: string) => void;
}) {
  return (
    <div className={styles.welcome}>
      <span className={styles.welcomeMark} aria-hidden="true">
        Di
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      <div className={styles.suggestions}>
        {suggestions.map((text) => (
          <button type="button" key={text} onClick={() => onSelect(text)}>
            {text}
            <ArrowRight size={16} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function AssistantComposer({
  value,
  onChange,
  onSend,
  placeholder,
  label,
  sendLabel,
  hotelName,
  note,
  editingLabel,
  onCancelEdit,
  cancelLabel,
  focusKey,
  busy = false,
  onStop,
  stopLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  placeholder: string;
  label: string;
  sendLabel: string;
  hotelName: string;
  note: string;
  editingLabel?: string;
  onCancelEdit: () => void;
  cancelLabel: string;
  focusKey: number;
  busy?: boolean;
  /** While busy, Send becomes Stop; without it Send only stays locked. */
  onStop?: () => void;
  stopLabel?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const noteId = useId();
  // A composer keeps Send locked while there is nothing to send.
  const empty = !value.trim();
  useEffect(() => {
    if (!ref.current) return;
    ref.current.style.height = 'auto';
    ref.current.style.height = `${Math.min(160, Math.max(48, ref.current.scrollHeight))}px`;
  }, [value]);
  useEffect(() => {
    if (focusKey > 0) ref.current?.focus();
  }, [focusKey]);
  return (
    <div className={styles.composerColumn}>
      <form
        className={styles.composer}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && value.trim()) onSend();
        }}
      >
        {editingLabel && (
          <div className={styles.editing}>
            <span>{editingLabel}</span>
            <AssistantAction label={cancelLabel} onPress={onCancelEdit}>
              <X size={16} />
            </AssistantAction>
          </div>
        )}
        <textarea
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={label}
          aria-describedby={noteId}
          rows={2}
          maxLength={4000}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && editingLabel) onCancelEdit();
            else if (e.key === 'Escape' && busy && onStop) onStop();
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              if (!busy && value.trim()) onSend();
            }
          }}
        />
        <div className={styles.composerTools}>
          <span className={styles.hotel}>
            <Building2 size={16} />
            <span>{hotelName}</span>
          </span>
          {/* Separate keys: reusing one element would turn the Stop click into a submit of the draft. */}
          {busy && onStop ? (
            <button
              key="stop"
              className={styles.send}
              type="button"
              onClick={onStop}
              aria-label={stopLabel}
              title={stopLabel}
            >
              <Square size={16} />
            </button>
          ) : (
            <button
              key="send"
              className={styles.send}
              type="submit"
              disabled={busy || empty}
              aria-label={sendLabel}
              title={sendLabel}
            >
              <Send size={18} />
            </button>
          )}
        </div>
      </form>
      <p id={noteId} className={styles.composerNote}>
        {note}
      </p>
    </div>
  );
}
