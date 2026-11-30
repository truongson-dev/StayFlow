import { useEffect, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Text, Tabs, LoadFailedState } from '@di/ui';
import { PAGE_SIZES, Pagination, surfaceStyles as surface } from '@di/ui/desktop.web';
import {
  trialRequestPageQueryOptions,
  type TrialRequest,
  type TrialRequestFilters,
  type TrialRequestStatus,
} from '@repo/entities/trial-request';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { formatLoadedAt } from '@/shared/lib';
import { trialStatusOrder } from '../model/time-filter';
import { TrialRequestTable } from './trial-request-table';
import { TrialRequestDetail } from './trial-request-detail';
import styles from './trial-request-board.module.css';
export function TrialRequestList({
  active,
  client,
  sessionScope,
  filters,
  actorId,
  statuses,
  renderActions,
  renderContext,
}: {
  active: boolean;
  client: HttpClient;
  sessionScope: string;
  filters: TrialRequestFilters;
  actorId: string;
  statuses: Record<TrialRequestStatus, string>;
  renderActions(r: TrialRequest): ReactNode;
  renderContext?: (request: TrialRequest) => ReactNode;
}) {
  const { t } = useConsoleText();
  const [status, setStatus] = useState<TrialRequestStatus | 'ALL'>('ALL');
  const filterKey = JSON.stringify(filters);
  const [pagination, setPagination] = useState({ key: filterKey, page: 0 });
  const page = pagination.key === filterKey ? pagination.page : 0;
  const setPage = (next: number) => setPagination({ key: filterKey, page: next });
  const [size, setSize] = useState(10);
  const [selected, setSelected] = useState<string | null>(null);
  const query = useQuery({
    ...trialRequestPageQueryOptions(
      client,
      sessionScope,
      { ...filters, ...(status === 'ALL' ? {} : { status }) },
      page,
      size,
    ),
    placeholderData: keepPreviousData,
    enabled: active,
  });
  const total = query.data?.total ?? 0;
  useEffect(() => {
    if (query.isSuccess && !query.isPlaceholderData)
      setPagination((current) => ({
        key: filterKey,
        page: Math.min(current.key === filterKey ? current.page : 0, Math.max(0, Math.ceil(total / size) - 1)),
      }));
  }, [total, size, query.isSuccess, query.isPlaceholderData, filterKey]);
  const rows = query.data?.items ?? [];
  const detail = rows.find((r) => r.id === selected);
  return (
    <div className={styles.list}>
      <Tabs
        value={status}
        onChange={(v) => {
          setStatus(v as TrialRequestStatus | 'ALL');
          setPage(0);
          setSelected(null);
        }}
        items={[
          {
            value: 'ALL',
            label: t('Tất cả'),
            count: Object.values(query.data?.statusCounts ?? {}).reduce((a, b) => a + b, 0),
          },
          ...trialStatusOrder.map((value) => ({
            value,
            label: t(statuses[value]),
            count: query.data?.statusCounts[value] ?? 0,
          })),
        ]}
      />
      <section className={surface.list} aria-label={t('Đăng ký dùng thử')} aria-busy={query.isFetching}>
        {query.isError && query.data && (
          <LoadFailedState
            message={t('Chưa cập nhật được đăng ký. Đang hiển thị dữ liệu đã tải trước đó.')}
            onRetry={() => void query.refetch()}
          />
        )}
        {query.isPending ? (
          <div className={surface.state}>
            <Text muted>{t('Đang tải đăng ký…')}</Text>
          </div>
        ) : query.isError && !query.data ? (
          <LoadFailedState
            message={t('Chưa tải được danh sách đăng ký dùng thử.')}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <>
            <div className={surface.tableFlat}>
              <TrialRequestTable
                pageRows={rows}
                filtered={status !== 'ALL' || !!filters.mine || !!filters.search || !!filters.from || !!filters.to}
                statuses={statuses}
                actorId={actorId}
                renderActions={(r) => (query.isPlaceholderData ? null : renderActions(r))}
                onSelect={setSelected}
              />
            </div>
            <div data-console-toolbar="true" className={surface.footer}>
              <span>{t('{0} đăng ký', total)}</span>
              <Pagination
                sizes={PAGE_SIZES}
                page={page}
                size={size}
                total={total}
                onPage={(p) => {
                  setPage(p);
                  setSelected(null);
                }}
                onSize={(v) => {
                  setSize(v);
                  setPage(0);
                }}
                updatedAt={formatLoadedAt(query.dataUpdatedAt)}
                label={t('Phân trang đăng ký dùng thử')}
              />
            </div>
          </>
        )}
      </section>
      {active && detail && (
        <TrialRequestDetail
          context={renderContext?.(detail)}
          request={detail}
          actions={renderActions(detail)}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
