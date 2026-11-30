import { useRef, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronRight, Text } from '@di/ui';
import { Pagination, PAGE_SIZES } from '@di/ui/desktop.web';
import { auditListQueryOptions, type AuditEvent, type AuditFilters } from '@repo/entities/audit';
import { formatZonedDate, zonedDate, zonedTime } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { actorLabels, auditTitle } from '../model/audit-copy';
import { auditContext, auditBusinessSummary } from '../model/audit-presentation';
import type { AuditPageDependencies } from './hotel-audit-page';
import { AuditDetailDrawer } from './audit-detail-drawer';
import { AuditLoadError } from './audit-load-error';
import { AuditActivityIcon } from './audit-activity-icon';
import styles from './hotel-audit.module.css';

type Props = AuditPageDependencies & { filters: AuditFilters };
export function AuditTimeline(props: Props) {
  const [size, setSize] = useState(10);
  return <PagedTimeline key={JSON.stringify([props.filters, size])} {...props} size={size} onSize={setSize} />;
}
function PagedTimeline(props: Props & { size: number; onSize: (size: number) => void }) {
  const { client, sessionScope, accommodationId, timeZone, filters, size, onSize } = props;
  const { t, intl } = useConsoleText();
  const [selected, setSelected] = useState<string>();
  const [page, setPage] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const query = useInfiniteQuery(auditListQueryOptions(client, sessionScope, accommodationId, filters, size));
  const pages = query.data?.pages ?? [];
  const items = pages[page]?.items ?? [];
  const groups = new Map<string, AuditEvent[]>();
  for (const event of items) {
    const day = zonedDate(event.occurredAt, timeZone);
    groups.set(day, [...(groups.get(day) ?? []), event]);
  }
  async function goToPage(next: number) {
    if (next < 0 || next === page || query.isFetching) return;
    if (next >= pages.length) {
      if (!query.hasNextPage) return;
      const result = await query.fetchNextPage();
      if (result.isError || !result.data?.pages[next]) return;
    }
    setPage(next);
    scroll.current?.scrollTo({ top: 0 });
  }
  return (
    <div className={styles.timeline}>
      <div
        ref={scroll}
        className={styles.timelineScroll}
        tabIndex={0}
        role="region"
        aria-label={t('Lịch sử hoạt động')}
        aria-busy={query.isFetching}
      >
        {query.isError && !pages.length ? (
          <AuditLoadError
            error={query.error}
            label="Chưa tải được lịch sử hoạt động."
            onRetry={() => void query.refetch()}
          />
        ) : query.isPending ? (
          <div className={styles.emptyState}>
            <Text muted>{t('Đang tải…')}</Text>
          </div>
        ) : !items.length ? (
          <div className={styles.emptyState}>
            <Text muted>{t('Không có hoạt động phù hợp với bộ lọc.')}</Text>
          </div>
        ) : (
          [...groups.entries()].map(([day, events]) => (
            <section className={styles.day} key={day} aria-label={day}>
              <div className={styles.dayHeader}>
                <h3>{formatZonedDate(events[0]!.occurredAt, intl, timeZone, true)}</h3>
                <span>{t('{0} hoạt động trên trang', [events.length])}</span>
              </div>
              <div className={styles.dayEvents}>
                {events.map((event) => {
                  const context = auditContext(event, t);
                  const summary = auditBusinessSummary({ event, locale: intl, timeZone, t });
                  const actor = event.actorName ?? t(actorLabels[event.actorType] ?? 'Người thực hiện');
                  return (
                    <button
                      type="button"
                      key={event.id}
                      className={styles.row}
                      aria-pressed={selected === event.id}
                      onClick={() => setSelected(event.id)}
                    >
                      <AuditActivityIcon actionCode={event.actionCode} />
                      <time className={styles.time} dateTime={event.occurredAt}>
                        {zonedTime(event.occurredAt, timeZone)}
                      </time>
                      <span className={styles.rowBody}>
                        <strong>{auditTitle(event.actionCode, t)}</strong>
                        {(context || summary) && (
                          <span className={styles.description}>{[context, summary].filter(Boolean).join(' · ')}</span>
                        )}
                        <span className={styles.actorMeta}>
                          <span className={styles.avatar} aria-hidden="true">
                            {actor
                              .trim()
                              .split(/\s+/)
                              .slice(-2)
                              .map((word) => word[0])
                              .join('')}
                          </span>
                          <span>{actor}</span>
                          {event.actorName && (
                            <span className={styles.actorRole}>
                              {t(actorLabels[event.actorType] ?? 'Người thực hiện')}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className={styles.rowChevron}>
                        <ChevronRight size={16} color="$muted" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))
        )}
        {query.isError && pages.length > 0 && (
          <AuditLoadError
            error={query.error}
            label="Chưa tải được lịch sử hoạt động."
            onRetry={() => void query.fetchNextPage()}
          />
        )}
      </div>
      <div className={styles.pagination}>
        <Pagination
          showRange={false}
          page={page}
          size={size}
          sizes={PAGE_SIZES}
          onSize={onSize}
          hasNext={page < pages.length - 1 || query.hasNextPage}
          onPage={(next) => void goToPage(next)}
          disabled={query.isFetching}
        />
      </div>
      {selected && (
        <AuditDetailDrawer
          {...props}
          eventId={selected}
          onClose={() => setSelected(undefined)}
          onSelect={setSelected}
        />
      )}
    </div>
  );
}
