import { ListLayout } from '@di/ui/list-layout.native';
import { MobileDialog as ContentDialog } from '../../../shared/ui';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  InteractionRow,
  LoadFailedState,
  LoadingSkeleton,
  SearchFilterBar,
  Stack,
  Text,
} from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import {
  arrangeProcessSummaries,
  processSummariesQueryOptions,
  processSummaryGroup,
  type ProcessSummary,
  type ProcessSummaryGroup,
} from '@repo/entities/process-map';
import { useMobileText } from '../../../shared/lib';
import { ProcessSummaryRow } from '../../../widgets/process-overview';
import { card } from '../lib/process-status';

type Filter = 'all' | ProcessSummaryGroup;

/** Every process of the hotel, worst first, so the viewer opens the one that needs a look. */
export function ProcessListPage({
  dependencies,
  onOpen,
}: {
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string };
  onOpen: (process: ProcessSummary) => void;
}) {
  const { client, sessionScope, accommodationId } = dependencies;
  const { t, errorText } = useMobileText();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const processes = useQuery(processSummariesQueryOptions(client, sessionScope, accommodationId));
  const shown = useMemo(
    () =>
      arrangeProcessSummaries(processes.data?.items ?? [], { search, group: filter === 'all' ? undefined : filter }),
    [processes.data, search, filter],
  );
  if (processes.isPending)
    return (
      <Stack padding={10} paddingHorizontal="$lg">
        <LoadingSkeleton />
      </Stack>
    );
  if (processes.isError)
    return (
      <Stack padding={10} paddingHorizontal="$lg">
        <ToastNotice
          tone="error"
          eventKey={processes.error}
          action={{ label: t('Thử lại'), onPress: () => void processes.refetch() }}
        >
          {errorText(processes.error)}
        </ToastNotice>
        {/* The failed load stays explained, with its retry, after the toast is gone (R7-console-02). */}
        <LoadFailedState message={t('Chưa tải được danh sách quy trình.')} onRetry={() => void processes.refetch()} />
      </Stack>
    );
  const total = (group: ProcessSummaryGroup) =>
    processes.data.items.filter((process) => processSummaryGroup(process.status) === group).length;
  const filtered = search.trim() !== '' || filter !== 'all';
  return (
    <ListLayout
      resetKey={`${search}:${filter}`}
      toolbar={
        <SearchFilterBar
          appearance="quiet"
          value={search}
          onChange={setSearch}
          searchLabel={t('Tìm quy trình')}
          clearLabel={t('Xóa từ khóa')}
          filterActionLabel={t('Lọc quy trình theo tình trạng')}
          filterCount={Number(filter !== 'all')}
          filterOpen={filterOpen}
          onFilter={() => setFilterOpen(true)}
        />
      }
    >
      {filterOpen && (
        <ContentDialog
          title={t('Lọc quy trình theo tình trạng')}
          closeLabel={t('Đóng')}
          onClose={() => setFilterOpen(false)}
        >
          {(
            [
              { value: 'all', label: t('Tất cả ({0})', processes.data.items.length) },
              { value: 'attention', label: t('Cần chú ý ({0})', total('attention')) },
              { value: 'healthy', label: t('Ổn định ({0})', total('healthy')) },
              { value: 'unscored', label: t('Chưa có kết quả ({0})', total('unscored')) },
            ] as const
          ).map((item) => (
            <InteractionRow
              key={item.value}
              intent={filter === item.value ? 'secondary' : 'ghost'}
              accessibilityRole="radio"
              accessibilityState={{ checked: filter === item.value }}
              onPress={() => {
                setFilter(item.value);
                setFilterOpen(false);
              }}
            >
              <Text fontSize={14}>{item.label}</Text>
            </InteractionRow>
          ))}
        </ContentDialog>
      )}
      {shown.length === 0 ? (
        <Stack {...card} alignItems="flex-start">
          <Text fontSize={12} lineHeight={18} color="$mobileTextSecondary">
            {filtered
              ? t('Không có quy trình nào khớp bộ lọc.')
              : t('Khách sạn này chưa có quy trình nào đang hoạt động.')}
          </Text>
          {filtered && (
            <Button
              intent="outline"
              onPress={() => {
                setSearch('');
                setFilter('all');
              }}
            >
              {t('Xóa bộ lọc')}
            </Button>
          )}
        </Stack>
      ) : (
        shown.map((process) => (
          <ProcessSummaryRow key={process.processId} framed process={process} onOpen={() => onOpen(process)} />
        ))
      )}
    </ListLayout>
  );
}
