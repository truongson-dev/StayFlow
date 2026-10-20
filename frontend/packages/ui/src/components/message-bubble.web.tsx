import type { ReactNode } from 'react';
import styles from './message-bubble.module.css';

/** Direction is caller-owned identity; presentation never infers ownership from role or color. */
export function MessageBubble({
  own,
  avatar,
  author,
  timestamp,
  children,
  attachments,
  actions,
  actionPlacement = 'inline',
  presentation = 'desktop',
  tone = 'default',
  label,
}: {
  own: boolean;
  avatar?: ReactNode;
  author?: ReactNode;
  timestamp?: ReactNode;
  children: ReactNode;
  attachments?: ReactNode;
  /** Message controls; the caller owns permissions and menu behavior. */
  actions?: ReactNode;
  actionPlacement?: 'inline' | 'below';
  presentation?: 'desktop' | 'compact';
  tone?: 'default' | 'neutral';
  label?: string;
}) {
  const hasText = children !== null && children !== undefined && children !== false && children !== '';
  const content = hasText ? <div className={styles.bubble}>{children}</div> : attachments;
  return (
    <article
      className={styles.message}
      data-own={own}
      data-presentation={presentation}
      data-tone={tone}
      aria-label={label}
    >
      {avatar && <div className={styles.avatar}>{avatar}</div>}
      <div className={styles.body}>
        {(author || timestamp) && (
          <header className={styles.meta}>
            <span>{author}</span>
            <span>{timestamp}</span>
          </header>
        )}
        {actions && actionPlacement === 'inline' ? (
          <div className={styles.bubbleRow}>
            {content}
            <div className={styles.actions}>{actions}</div>
          </div>
        ) : (
          content
        )}
        {hasText && attachments}
        {actions && actionPlacement === 'below' && <div className={styles.actions}>{actions}</div>}
      </div>
    </article>
  );
}
