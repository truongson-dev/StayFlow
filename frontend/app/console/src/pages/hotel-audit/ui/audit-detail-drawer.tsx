import { useQuery, useInfiniteQuery } from '@tanstack/react-query';
import { Button, Text, YStack } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import {
  auditDetailQueryOptions,
  auditListQueryOptions,
  type AuditEvent,
  type AuditFilters,
} from '@repo/entities/audit';
import { formatZonedDate, formatZonedDateTime } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { actorLabels, auditTitle, entityLabel } from '../model/audit-copy';
import {
  auditContext,
  auditBusinessSummary,
  auditFieldLabel,
  auditFieldValue,
  auditVisibleDetails,
  auditDetailChanges,
} from '../model/audit-presentation';
import type { AuditPageDependencies } from './hotel-audit-page';
import { AuditLoadError } from './audit-load-error';
import { AuditChangeDetails } from './audit-change-details';
import { AuditActivityIcon } from './audit-activity-icon';
import styles from './hotel-audit.module.css';

type Props = AuditPageDependencies & {
  eventId: string;
  filters: AuditFilters;
  onClose: () => void;
  onSelect: (id: string) => void;
};
export function AuditDetailDrawer(props: Props) {
  const { client, sessionScope, accommodationId, eventId, onClose } = props;
  const { t } = useConsoleText();
  const detail = useQuery(auditDetailQueryOptions(client, sessionScope, accommodationId, eventId));
  return (
    <DesktopOverlay title={t('Chi tiết hoạt động')} size="detail" showClose onClose={onClose}>
      {detail.isError ? (
        <AuditLoadError
          error={detail.error}
          label="Chưa tải được chi tiết hoạt động."
          onRetry={() => void detail.refetch()}
        />
      ) : detail.isPending ? (
        <Text muted>{t('Đang tải…')}</Text>
      ) : (
        <AuditDetail {...props} event={detail.data} />
      )}
    </DesktopOverlay>
  );
}
function AuditDetail({ event, ...props }: Props & { event: AuditEvent }) {
  const { client, sessionScope, accommodationId, timeZone, filters, onSelect } = props;
  const { t, intl } = useConsoleText();
  const reference = event.links.find((link) => link.entityType === 'booking') ?? {
    entityType: event.targetType,
    entityId: event.targetId,
  };
  const related = useInfiniteQuery(
    auditListQueryOptions(client, sessionScope, accommodationId, {
      from: filters.from,
      to: filters.to,
      entityType: reference.entityType,
      entityId: reference.entityId,
    }),
  );
  const presentation = { event, locale: intl, timeZone, t };
  const changes = auditDetailChanges(event);
  const visibleDetails = auditVisibleDetails(event).filter(
    ([key]) =>
      !changes.some(([field]) => field === key) &&
      key !== 'amount' &&
      !(
        key === 'collectedByName' &&
        event.actionCode === 'service.cash_received' &&
        event.details.amount != null &&
        typeof event.details.collectedByName === 'string'
      ),
  );
  const context = auditContext(event, t);
  const links = [
    ...new Map(
      event.links
        .filter(
          (link) =>
            link.entityLabel?.trim() &&
            !context.split(' · ').includes(`${t(entityLabel(link.entityType))} ${link.entityLabel}`),
        )
        .map((link) => [`${link.entityType}:${link.entityId}`, link]),
    ).values(),
  ];
  const loadedRelatedItems = related.data?.pages.flatMap((page) => page.items) ?? [];
  const relatedItems =
    related.data && !loadedRelatedItems.some((item) => item.id === event.id)
      ? [...loadedRelatedItems, event].sort(
          (a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.id.localeCompare(a.id),
        )
      : loadedRelatedItems;
  const actor = event.actorName ?? t(actorLabels[event.actorType] ?? 'Người thực hiện');
  const summary = auditBusinessSummary(presentation);
  const reason = event.reason ?? (typeof event.details.reason === 'string' ? event.details.reason : null);
  return (
    <YStack gap={20}>
      <div className={styles.detailHero}>
        <AuditActivityIcon actionCode={event.actionCode} />
        <div className={styles.detailHeading}>
          <Text fontSize={20} fontWeight="600">
            {auditTitle(event.actionCode, t)}
          </Text>
          <Text muted>{context || t('Tên đối tượng chưa được lưu trong lịch sử')}</Text>
        </div>
      </div>
      <div className={styles.detailActor}>
        <span className={styles.detailAvatar} aria-hidden="true">
          {actor.trim().slice(0, 1).toLocaleUpperCase(intl)}
        </span>
        <div className={styles.detailHeading}>
          <Text fontWeight="600">{actor}</Text>
          <Text muted>
            {t(actorLabels[event.actorType] ?? 'Người thực hiện')} ·{' '}
            {formatZonedDateTime(event.occurredAt, intl, timeZone)}
          </Text>
        </div>
      </div>
      {summary && summary !== context && (event.details.amount != null || changes.length === 0) && (
        <div className={styles.detailSummary}>
          <Text fontWeight="600">{summary}</Text>
          {event.actionCode === 'service.cash_received' && typeof event.details.collectedByName === 'string' && (
            <Text muted>
              {t('Người thu tiền: {0} · Người xác nhận nhận tiền: {1}', event.details.collectedByName, actor)}
            </Text>
          )}
        </div>
      )}
      <AuditChangeDetails context={presentation} />
      {(links.length > 0 || visibleDetails.length > 0) && (
        <section className={styles.detailSection}>
          <h3 className={styles.detailSectionTitle}>{t('Thông tin liên quan')}</h3>
          <div className={styles.detailFacts}>
            {links.map((link) => (
              <div className={styles.detailFact} key={`${link.entityType}:${link.entityId}`}>
                <Text muted>{t(entityLabel(link.entityType))}</Text>
                <Text fontWeight="600">{link.entityLabel}</Text>
              </div>
            ))}
            {visibleDetails.map(([key, value]) => (
              <div className={styles.detailFact} key={key}>
                <Text muted>{t(auditFieldLabel(key)!)}</Text>
                <Text>
                  {key === 'collectedByName' && value == null
                    ? t('Tên chưa được lưu trong lịch sử')
                    : auditFieldValue(key, value, presentation)}
                </Text>
              </div>
            ))}
          </div>
        </section>
      )}
      {reason && (
        <section className={styles.detailSection}>
          <h3 className={styles.detailSectionTitle}>{t('Lý do')}</h3>
          <div className={styles.detailNote}>
            <Text>{reason}</Text>
          </div>
        </section>
      )}
      <section className={styles.detailSection}>
        <h3 className={styles.detailSectionTitle}>{t('Hoạt động liên quan')}</h3>
        <Text muted>
          {t(entityLabel(reference.entityType))}
          {'entityLabel' in reference && reference.entityLabel ? ` ${reference.entityLabel}` : ''} ·{' '}
          {t('Trong khoảng ngày đã chọn')}
        </Text>
        {related.isError && (
          <AuditLoadError
            error={related.error}
            label="Chưa tải được hoạt động liên quan."
            onRetry={() => void related.refetch()}
          />
        )}
        {related.isPending ? (
          <Text muted>{t('Đang tải…')}</Text>
        ) : (
          <>
            <div className={styles.relatedTimeline}>
              {relatedItems.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={`${styles.relatedItem} ${item.id === event.id ? styles.relatedCurrent : ''}`}
                  aria-current={item.id === event.id ? 'true' : undefined}
                  onClick={() => onSelect(item.id)}
                >
                  <time
                    className={styles.relatedTime}
                    dateTime={item.occurredAt}
                    title={formatZonedDateTime(item.occurredAt, intl, timeZone)}
                  >
                    {new Intl.DateTimeFormat(intl, {
                      timeZone,
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                      hour12: false,
                    }).format(new Date(item.occurredAt))}
                    <span>{formatZonedDate(item.occurredAt, intl, timeZone)}</span>
                  </time>
                  <AuditActivityIcon actionCode={item.actionCode} />
                  <span className={styles.relatedContent}>
                    <span>{auditTitle(item.actionCode, t)}</span>
                    {auditBusinessSummary({ event: item, locale: intl, timeZone, t }) && (
                      <span className={styles.relatedActor}>
                        {auditBusinessSummary({ event: item, locale: intl, timeZone, t })}
                      </span>
                    )}
                    <span className={styles.relatedActor}>
                      {item.actorName ?? t(actorLabels[item.actorType] ?? 'Người thực hiện')}
                    </span>
                    {item.id === event.id && <span className={styles.relatedActor}>{t('Đang xem')}</span>}
                  </span>
                </button>
              ))}
            </div>
            {!relatedItems.length && !related.isError && (
              <Text muted>{t('Chưa có hoạt động liên quan trong khoảng ngày này.')}</Text>
            )}
            {related.hasNextPage && (
              <Button intent="ghost" disabled={related.isFetchingNextPage} onPress={() => void related.fetchNextPage()}>
                {related.isFetchingNextPage ? t('Đang tải…') : t('Xem thêm')}
              </Button>
            )}
          </>
        )}
      </section>
    </YStack>
  );
}
