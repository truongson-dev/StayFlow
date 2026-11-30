import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, LoadFailedState, Text, ToastNotice, XStack, YStack } from '@di/ui';
import { surfaceStyles as surface } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatBusinessDate } from '@repo/shared/lib';
import { businessDayHistoryQueryOptions } from '@repo/entities/business-day';
import { actorLabel, formatDateTime, requestError } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';

/** Read-only retained closing records. Cursor paging remains stable when a newer day closes elsewhere. */
export function BusinessDayHistoryPanel({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  staffNames,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  staffNames: ReadonlyMap<string, string>;
}) {
  const { t, message, intl } = useConsoleText();
  const history = useInfiniteQuery(businessDayHistoryQueryOptions(client, sessionScope, accommodationId));
  const rows = history.data?.pages.flatMap((page) => page.items) ?? [];
  const retry = () => void (history.isFetchNextPageError ? history.fetchNextPage() : history.refetch());
  return (
    <section className={surface.list} aria-label={t('Lịch sử chốt ngày')}>
      <YStack gap={16} minWidth={0}>
        <XStack gap={12} flexWrap="wrap" justifyContent="space-between" alignItems="center">
          <Text fontSize={18} fontWeight="700">
            {t('Lịch sử chốt ngày')}
          </Text>
          <Button intent="outline" disabled={history.isFetching} onPress={() => void history.refetch()}>
            {t('Làm mới')}
          </Button>
        </XStack>
        <Text muted>{t('Bản ghi chốt được giữ nguyên. Điều chỉnh sau chốt thuộc ngày kinh doanh đang mở.')}</Text>
        {history.isPending && <Text muted>{t('Đang tải lịch sử chốt ngày…')}</Text>}
        {history.isError && (
          <ToastNotice eventKey={history.error} action={{ label: t('Thử lại'), onPress: retry }}>
            {message(requestError(history.error))}
          </ToastNotice>
        )}
        {history.isError && !history.data && (
          <LoadFailedState message={t('Chưa tải được lịch sử chốt ngày.')} onRetry={retry} />
        )}
        {history.data && (
          <DataTable
            fit
            appearance="soft"
            label={t('Ngày kinh doanh, Người chốt, Thời điểm chốt, Ghi chú')}
            rows={rows}
            rowKey={(day) => day.id}
            emptyMessage={t('Chưa có ngày nào được chốt.')}
            columns={[
              {
                key: 'date',
                title: t('Ngày kinh doanh'),
                width: 140,
                render: (day) => <Text>{formatBusinessDate(day.businessDate, intl)}</Text>,
              },
              {
                key: 'actor',
                title: t('Người chốt'),
                width: 170,
                render: (day) => (
                  <Text>{actorLabel({ type: day.closedByActorType, id: day.closedByActorId }, staffNames, t)}</Text>
                ),
              },
              {
                key: 'at',
                title: t('Thời điểm chốt'),
                width: 190,
                render: (day) => <Text>{formatDateTime(day.closedAt, intl, timeZone)}</Text>,
              },
              { key: 'note', title: t('Ghi chú'), width: 240, render: (day) => <Text>{day.note || '—'}</Text> },
            ]}
          />
        )}
        {history.hasNextPage && (
          <Button intent="outline" disabled={history.isFetching} onPress={() => void history.fetchNextPage()}>
            {history.isFetchingNextPage ? t('Đang tải…') : t('Xem các ngày trước')}
          </Button>
        )}
      </YStack>
    </section>
  );
}
