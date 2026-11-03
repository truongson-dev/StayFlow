import { ConsoleDataView as DataView } from '@/shared/ui';
import { useState, type ReactNode } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, LoadFailedState, StatusPill, Text, YStack } from '@di/ui';
import type { KanbanColumn } from '@di/ui/kanban-board.web';

import {
  trialRequestColumnQueryOptions,
  type TrialRequest,
  type TrialRequestFilters,
  type TrialRequestStatus,
} from '@repo/entities/trial-request';
import {
  trialRequestTransition,
  type TrialRequestAction,
  type TrialRequestActor,
} from '@repo/features/manage-trial-request';
import type { HttpClient } from '@repo/shared/api';
import { formatPhone } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import { trialStatusOrder } from '../model/time-filter';
import { trialRequestStatusLabels } from '../model/presentation';
import { TrialRequestDetail } from './trial-request-detail';
import styles from './trial-request-board.module.css';

const tones: Record<TrialRequestStatus, KanbanColumn['tone']> = {
  OPEN: 'primary',
  CLAIMED: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'muted',
};
const dropCopy = {
  claim: 'Thả để nhận phụ trách',
  complete: 'Thả để hoàn thành đăng ký',
  cancel: 'Thả để mở xác nhận hủy',
  release: 'Thả để trả lại đăng ký',
} as const;

/** Agency supplies data, per-column paging/filtering and actions; DiUI owns the entire board presentation. */
export function TrialRequestKanban({
  active,
  client,
  sessionScope,
  filters,
  actor,
  busy,
  controls,
  renderActions,
  renderContext,
  run,
  onCancel,
}: {
  active: boolean;
  client: HttpClient;
  sessionScope: string;
  filters: Record<TrialRequestStatus, TrialRequestFilters>;
  actor: TrialRequestActor;
  busy: boolean;
  controls: (status: TrialRequestStatus) => ReactNode;
  renderActions: (request: TrialRequest) => ReactNode;
  renderContext?: (request: TrialRequest) => ReactNode;
  run: (action: TrialRequestAction) => void;
  onCancel: (request: TrialRequest) => void;
}) {
  const { t, intl } = useConsoleText();
  // Four independent server cursors retain the Agency's existing column-specific date and pagination semantics.
  const queries = {
    OPEN: useInfiniteQuery({ ...trialRequestColumnQueryOptions(client, sessionScope, filters.OPEN), enabled: active }),
    CLAIMED: useInfiniteQuery({
      ...trialRequestColumnQueryOptions(client, sessionScope, filters.CLAIMED),
      enabled: active,
    }),
    COMPLETED: useInfiniteQuery({
      ...trialRequestColumnQueryOptions(client, sessionScope, filters.COMPLETED),
      enabled: active,
    }),
    CANCELLED: useInfiniteQuery({
      ...trialRequestColumnQueryOptions(client, sessionScope, filters.CANCELLED),
      enabled: active,
    }),
  };
  const [selected, setSelected] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const rows = trialStatusOrder.flatMap((status) => [
    ...new Map(
      queries[status].data?.pages
        .flatMap((page) => page.items)
        .filter((row) => row.status === status)
        .map((row) => [row.id, row]) ?? [],
    ).values(),
  ]);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const detail = rows.find((row) => row.id === selected);
  const transition = (id: string, destination: string) => {
    const request = byId.get(id);
    if (
      !active ||
      !request ||
      busy ||
      selected ||
      !trialStatusOrder.includes(destination as TrialRequestStatus) ||
      queries[request.status].isError
    )
      return null;
    return trialRequestTransition(actor, request, destination as TrialRequestStatus);
  };
  const columns: KanbanColumn[] = trialStatusOrder.map((status) => {
    const query = queries[status],
      filter = filters[status];
    const label = t(trialRequestStatusLabels[status]);
    return {
      id: status,
      label,
      navigateLabel: t('Xem cột {0}', label),
      tone: tones[status],
      collapsed: collapsed.has(status),
      toggleLabel: t(collapsed.has(status) ? 'Mở {0}' : 'Thu gọn {0}', label),
      count: query.data?.pages[0]?.total ?? null,
      countLabel: t('Số đăng ký'),
      controls: controls(status),
      controlsLabel: t('Lọc {0}', label),
      emptyLabel: !query.isSuccess
        ? null
        : t(
            filter.mine || filter.search || filter.from || filter.to
              ? 'Không có đăng ký phù hợp bộ lọc.'
              : 'Chưa có đăng ký dùng thử.',
          ),
      feedback: (
        <>
          {query.isPending && <Text muted>{t('Đang tải đăng ký…')}</Text>}
          {query.isError && !query.isFetchNextPageError && (
            <LoadFailedState
              message={t(
                query.data
                  ? 'Chưa cập nhật được đăng ký. Đang hiển thị dữ liệu đã tải trước đó.'
                  : 'Chưa tải được danh sách đăng ký dùng thử.',
              )}
              onRetry={() => void query.refetch()}
            />
          )}
        </>
      ),
      footer: query.isFetchNextPageError ? (
        <Button intent="outline" onPress={() => void query.fetchNextPage()}>
          {t('Thử lại')}
        </Button>
      ) : query.hasNextPage ? (
        <Button intent="outline" disabled={query.isFetching} onPress={() => void query.fetchNextPage()}>
          {t(query.isFetchingNextPage ? 'Đang tải…' : 'Tải thêm')}
        </Button>
      ) : null,
      items: rows
        .filter((row) => row.status === status)
        .map((row) => ({
          id: row.id,
          title: row.fullName,
          subtitle: row.code,
          onOpen: () => setSelected(row.id),
          actions: [],
          actionControl: status === 'OPEN' ? null : renderActions(row),
          actionLabel: t('Thao tác cho {0}', row.fullName),
          dragLabel: t('Kéo {0}', row.code),
          body: (
            <YStack gap={10}>
              <Text numberOfLines={2} fontSize={14} lineHeight={20}>
                {row.need}
              </Text>
              {status === 'CLAIMED' &&
                (row.phone === null ? (
                  <Text muted fontSize={13}>
                    {t('Liên hệ: Đã ẩn')}
                  </Text>
                ) : (
                  <div className={styles.cardGroup}>
                    <Text fontSize={13}>{formatPhone(row.phone)}</Text>
                    <Text fontSize={13} numberOfLines={1}>
                      {row.email}
                    </Text>
                  </div>
                ))}
              {row.claimedByAgencyName && (
                <div className={styles.cardGroup}>
                  {!(row.canHandle ?? row.claimedByAgencyId === actor.id) && (
                    <Text muted fontSize={13}>
                      {row.claimedByAgencyName}
                    </Text>
                  )}
                  {(row.canHandle ?? row.claimedByAgencyId === actor.id) && (
                    <StatusPill compact tone="info">
                      {t('Bạn đang phụ trách')}
                    </StatusPill>
                  )}
                </div>
              )}
            </YStack>
          ),
          footer: (
            <div className={styles.cardFooter}>
              <Text muted fontSize={12}>
                {t(
                  status === 'OPEN'
                    ? 'Đăng ký: {0}'
                    : status === 'CLAIMED'
                      ? 'Nhận: {0}'
                      : status === 'COMPLETED'
                        ? 'Hoàn thành: {0}'
                        : 'Hủy: {0}',
                  formatDateTime(
                    status === 'OPEN' ? row.createdAt : status === 'CLAIMED' ? row.claimedAt : row.updatedAt,
                    intl,
                  ),
                )}
              </Text>
              {status === 'OPEN' && renderActions(row)}
            </div>
          ),
        })),
    };
  });
  return (
    <>
      <DataView
        kind="kanban"
        board={{
          active,
          columns: columns,
          label: t('Kanban đăng ký dùng thử'),
          emptyLabel: t('Chưa có đăng ký dùng thử.'),
          onToggle: (id) =>
            setCollapsed((current) => {
              const next = new Set(current);
              if (!next.delete(id)) next.add(id);
              return next;
            }),
          dropLabel: (id, destination) => {
            const action = transition(id, destination);
            return action ? t(dropCopy[action]) : null;
          },
          onDrop: (id, destination) => {
            const action = transition(id, destination),
              request = byId.get(id);
            if (!action || !request) return;
            if (action === 'cancel') onCancel(request);
            else if (action === 'complete') run({ kind: 'status', id, status: 'COMPLETED' });
            else run({ kind: action, id });
          },
        }}
      />
      {active && detail && (
        <TrialRequestDetail
          context={renderContext?.(detail)}
          request={detail}
          actions={renderActions(detail)}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
