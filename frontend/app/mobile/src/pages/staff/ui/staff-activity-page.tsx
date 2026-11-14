import { Pagination } from '@di/ui/pager.native';
import { useMobileHeaderRefresh } from '../../../widgets/mobile-header';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ToastNotice, LoadFailedState, LoadingSkeleton, Stack, Text, EmptyState, History } from '@di/ui';
import { staffActivitiesQueryOptions, staffActivityLabel, type Staff } from '@repo/entities/staff';
import type { CreateStaffDependencies } from '@repo/features/create-staff';
import { useMobileText } from '../../../shared/lib';

export function StaffActivityPage({
  dependencies,
  staff,
  onPageChange,
}: {
  dependencies: CreateStaffDependencies;
  staff: Staff;
  onPageChange?: () => void;
}) {
  const { t, message, errorText, formatDateTime } = useMobileText();
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const { client, sessionScope, accommodationId } = dependencies;
  const query = useQuery(
    staffActivitiesQueryOptions(client, sessionScope, accommodationId, {
      staffId: staff.id,
      cursor: cursors[cursors.length - 1],
      size: 20,
    }),
  );
  useMobileHeaderRefresh({
    visible: !(query.isError && !query.data),
    disabled: query.isFetching,
    onPress: () => {
      void query.refetch();
    },
  });
  return (
    <Stack flex={1} minHeight={0} padding={14} paddingHorizontal="$lg" gap={12} backgroundColor="$surfaceWhiteThemed">
      <Text fontSize={14} lineHeight={20} fontWeight="600">
        {staff.name}
      </Text>
      {query.isPending && <LoadingSkeleton />}
      {query.isError && (
        <ToastNotice tone="error" eventKey={query.error}>
          {errorText(query.error)}
        </ToastNotice>
      )}
      {query.isError && !query.data && (
        <LoadFailedState message={t('Chưa tải được lịch sử hoạt động.')} onRetry={() => void query.refetch()} />
      )}
      {query.data?.items.length === 0 && (
        <EmptyState icon={<History size={28} color="$primary" />} message={t('Chưa có hoạt động được ghi nhận.')} />
      )}
      {query.data?.items.map((item) => (
        <Stack key={item.id} paddingVertical={8} gap={4} borderBottomWidth={0.5} borderColor="$borderColor">
          <Text fontSize={14} lineHeight={20}>
            {message(staffActivityLabel(item))}
          </Text>
          <Text variant="caption" color="$muted">
            {formatDateTime(item.occurredAt)}
          </Text>
        </Stack>
      ))}
      {query.data && (
        <Stack paddingBottom={48}>
          <Pagination
            page={cursors.length - 1}
            hasNext={Boolean(query.data.nextCursor)}
            disabled={query.isFetching}
            onPage={(nextPage) => {
              if (nextPage !== cursors.length - 1) onPageChange?.();
              if (nextPage < cursors.length - 1) setCursors((previous) => previous.slice(0, -1));
              else if (nextPage > cursors.length - 1 && query.data.nextCursor) {
                const next = query.data.nextCursor;
                setCursors((previous) => [...previous, next]);
              }
            }}
          />
        </Stack>
      )}
    </Stack>
  );
}
