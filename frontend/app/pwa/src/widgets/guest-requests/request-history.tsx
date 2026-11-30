import { useState } from 'react';
import { SoftPagination, LoadFailedState, Spinner, Text, XStack, YStack } from '@di/ui';
import type { TaskActivity } from '@repo/entities/task';
import { formatTime, useGuestText } from '@/shared/lib';
import { useGuestViewport } from '@/shared/platform';
import { activityLabel } from './labels';
import { requestActivityIcon } from './request-presentation';

/** Actual timeline rows, in the query's chronological order. Short history does not reserve an empty reader. */
export function RequestHistory({
  events,
  loading,
  failed,
  retry,
}: {
  events: readonly TaskActivity[];
  loading: boolean;
  failed: boolean;
  retry: () => void;
}) {
  const { t, locale } = useGuestText();
  const viewport = useGuestViewport();
  const [page, setPage] = useState(0);
  // Reserve the shared dialog title/close and pager. A row permits two label lines and a complete timestamp.
  const room = Math.max(104, Math.min(480, (viewport.height || 568) - 192));
  const perPage = Math.max(1, Math.floor((room - 56) / 104));
  const pages = Math.max(1, Math.ceil(events.length / perPage));
  const current = Math.min(page, pages - 1);
  const visible = events.slice(current * perPage, (current + 1) * perPage);
  if (loading) return <Spinner aria-label={t('Đang tải tiến độ')} />;
  if (failed) return <LoadFailedState message={t('Chưa tải được lịch sử xử lý.')} onRetry={retry} />;
  if (!events.length) return <Text muted>{t('Chưa có cập nhật tiến độ.')}</Text>;
  return (
    <YStack gap="$sm" data-request-history>
      <YStack role="list" aria-label={t('Lịch sử xử lý')}>
        {visible.map((event, index) => {
          const Icon = requestActivityIcon(event.action);
          return (
            <XStack key={event.id} role="listitem" data-history-event-id={event.id} gap="$sm" alignItems="stretch">
              <YStack width={32} alignItems="center" aria-hidden>
                <YStack
                  width={32}
                  height={32}
                  alignItems="center"
                  justifyContent="center"
                  borderRadius="$radius.circle"
                  backgroundColor="$subtle"
                >
                  <Icon size={18} color="$actionTextThemed" />
                </YStack>
                {index + 1 < visible.length && (
                  <YStack width={2} flex={1} minHeight={16} backgroundColor="$borderColor" />
                )}
              </YStack>
              <YStack flex={1} minWidth={0} gap="$xs" paddingBottom={index + 1 < visible.length ? '$md' : 0}>
                <Text fontWeight="600" style={{ overflowWrap: 'anywhere' }}>
                  {t(activityLabel(event.action))}
                </Text>
                <Text variant="caption" muted>
                  {formatTime(event.occurredAt, locale)}
                </Text>
              </YStack>
            </XStack>
          );
        })}
      </YStack>
      {pages > 1 && (
        <SoftPagination
          presentation="icons"
          previousLabel={t('Trang trước')}
          nextLabel={t('Trang tiếp')}
          pageLabel={`${current + 1} / ${pages}`}
          previousDisabled={current === 0}
          nextDisabled={current + 1 >= pages}
          onPrevious={() => setPage(current - 1)}
          onNext={() => setPage(current + 1)}
        />
      )}
    </YStack>
  );
}
