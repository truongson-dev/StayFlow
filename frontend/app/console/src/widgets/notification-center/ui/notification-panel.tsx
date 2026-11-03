import { useEffect, useId, useRef, type ComponentRef } from 'react';
import { EmptyState, LoadFailedState, ToastNotice, Button, Bell, Layers, Spinner, Tabs } from '@di/ui';
import { useConsoleText, type Message } from '@/shared/i18n';
import { formatDateTime, requestError } from '@/shared/lib';
import { useLoadMore } from '../model/use-load-more';
import styles from './notification-center.module.css';

const time = (value: string, locale: string) => formatDateTime(value, locale);

type InboxItem = { id: string; createdAt: string; readAt: string | null };

/**
 * Header bell for one inbox: unread badge, latest notifications and a toast for each arrival.
 * The caller owns the inbox data and what opening an item does.
 */
export function NotificationPanel<T extends InboxItem>({
  open,
  onOpenChange,
  count,
  unreadOnly,
  onUnreadOnlyChange,
  items,
  arrivals,
  text,
  error,
  loading,
  loadError,
  onRetry,
  loaded,
  emptyMessage,
  hasMore,
  loadingMore,
  onLoadMore,
  nextPageFailed,
  onRetryNextPage,
  reading,
  readingAll,
  onOpenItem,
  onReadAll,
  onDismiss,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** Unread notifications in the whole inbox. */
  count: number;
  /** Which tab shows: the unread notifications or the whole inbox. */
  unreadOnly: boolean;
  onUnreadOnlyChange(unreadOnly: boolean): void;
  items: T[];
  arrivals: T[];
  text(item: T): { title: string; body: string };
  error: Message | null;
  loading: boolean;
  loadError: unknown;
  /** Reloads the inbox after a failed load. */
  onRetry(): void;
  loaded: boolean;
  /** What an empty inbox says on the "Tất cả" tab: that nothing has arrived and what will arrive here (R7-14). */
  emptyMessage: string;
  hasMore: boolean;
  loadingMore: boolean;
  /** Loads the next page; the panel asks for it when the end of the list is scrolled into view. */
  onLoadMore(): void;
  nextPageFailed: boolean;
  onRetryNextPage(): void;
  reading: boolean;
  readingAll: boolean;
  onOpenItem(item: T): void;
  onReadAll(): void;
  onDismiss(id: string): void;
}) {
  const { t, message, intl } = useConsoleText();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<ComponentRef<typeof Button>>(null);
  const panel = useRef<HTMLElement>(null);
  const panelId = useId();
  // A failed page waits for its retry instead of being asked for again, so a bad connection never loops.
  const endOfList = useLoadMore({
    enabled: open && hasMore && !loadingMore && !loadError && !nextPageFailed,
    root: panel,
    itemCount: items.length,
    onLoadMore,
  });
  useEffect(() => {
    if (open) panel.current?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) onOpenChange(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        onOpenChange(false);
        trigger.current?.focus();
      }
    };
    const onFocus = (event: FocusEvent) => {
      if (!root.current?.contains(event.target as Node)) onOpenChange(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocus);
    };
  }, [open, onOpenChange]);

  const label = count ? t('Thông báo: {0} chưa đọc', count) : t('Thông báo');
  return (
    <div ref={root} className={styles.root}>
      <Button
        ref={trigger}
        intent="ghost"
        iconOnly
        className={styles.trigger}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        onPress={() => onOpenChange(!open)}
      >
        <Bell size={20} />
        {count > 0 && (
          <span className={styles.badge} aria-hidden="true">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </Button>
      {open && (
        <section
          ref={panel}
          tabIndex={-1}
          id={panelId}
          role="dialog"
          aria-label={t('Thông báo')}
          className={styles.panel}
        >
          <header className={styles.panelHeader}>
            <strong>{t('Thông báo')}</strong>
            <Button intent="link" disabled={!count || readingAll} onPress={onReadAll}>
              {t('Đọc tất cả')}
            </Button>
          </header>
          <Tabs
            compact
            label={t('Lọc thông báo')}
            value={unreadOnly ? 'unread' : 'all'}
            onChange={(value) => onUnreadOnlyChange(value === 'unread')}
            items={[
              { value: 'unread', label: t('Chưa đọc ({0})', count) },
              { value: 'all', label: t('Tất cả') },
            ]}
          />
          {error && (
            <ToastNotice tone="error" eventKey={error}>
              {message(error)}
            </ToastNotice>
          )}
          {loading && <p className={styles.note}>{t('Đang tải…')}</p>}
          {Boolean(loadError) && (
            <>
              <ToastNotice tone="error" eventKey={loadError} action={{ label: t('Thử lại'), onPress: onRetry }}>
                {message(requestError(loadError))}
              </ToastNotice>
              {!items.length && <LoadFailedState message={t('Chưa tải được thông báo.')} onRetry={onRetry} />}
            </>
          )}
          {loaded && !items.length && <EmptyState message={unreadOnly ? t('Chưa có thông báo mới.') : emptyMessage} />}
          <ul className={styles.list}>
            {items.map((item) => {
              const copy = text(item);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={styles.item}
                    data-unread={!item.readAt}
                    disabled={reading}
                    onClick={() => onOpenItem(item)}
                  >
                    <span className={styles.itemIcon}>
                      <Layers size={18} color={item.readAt ? '$muted' : '$primary'} />
                    </span>
                    <span className={styles.itemText}>
                      <b>{copy.title}</b>
                      {copy.body && <span>{copy.body}</span>}
                      <small>{time(item.createdAt, intl)}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {nextPageFailed && (
            <div className={styles.more}>
              <span>{t('Chưa tải được thêm.')}</span>
              <Button intent="link" onPress={onRetryNextPage}>
                {t('Thử lại')}
              </Button>
            </div>
          )}
          {hasMore && (
            <div ref={endOfList} role="status" className={styles.more}>
              {loadingMore && (
                <>
                  <Spinner size="small" color="$muted" />
                  {t('Đang tải thêm…')}
                </>
              )}
            </div>
          )}
        </section>
      )}
      {arrivals.map((item) => {
        const copy = text(item);
        return (
          <ToastNotice
            key={item.id}
            id={item.id}
            tone="info"
            duration={12000}
            action={{ label: t('Mở'), onPress: () => onOpenItem(item) }}
            onDismiss={() => onDismiss(item.id)}
          >
            {copy.title} {copy.body}
          </ToastNotice>
        );
      })}
    </div>
  );
}
