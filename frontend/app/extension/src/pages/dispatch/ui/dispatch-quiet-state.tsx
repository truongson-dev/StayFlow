import { OperationsEmptyIllustration } from '@di/ui/operations-empty.web';
import { useQuery } from '@tanstack/react-query';
import { Button, Text, YStack } from '@di/ui';
import { taskCollectionQueryOptions, type TaskCollectionDependencies } from '@repo/entities/task';
import { translateCount, translateUi } from '@/shared/lib';
import { dispatchTaskFilters, todayTaskFilters, todayTaskSummary, type TaskFilters } from '../model/filter-tasks';

/**
 * R6-web-19: the opening view (open tasks) is empty — nothing waits for anyone — so instead of "0 kết quả" the desk
 * sees that it is clear, what today held, and one step to today's full list (finished and cancelled included).
 */
export function DispatchQuietState({
  dependencies: d,
  today,
  onShowToday,
}: {
  dependencies: TaskCollectionDependencies;
  today: string;
  onShowToday: (filters: TaskFilters) => void;
}) {
  const filters = todayTaskFilters(today);
  const summary = useQuery({
    ...taskCollectionQueryOptions(d, dispatchTaskFilters(filters, '')),
    select: todayTaskSummary,
  });
  return (
    <YStack
      role="status"
      flexGrow={1}
      flexShrink={0}
      paddingVertical={40}
      paddingHorizontal={24}
      gap={12}
      alignItems="center"
      justifyContent="center"
    >
      <OperationsEmptyIllustration kind="tasks" />
      <Text fontSize={15} lineHeight={20} fontWeight="600" textAlign="center">
        {translateUi('Không có yêu cầu nào đang chờ')}
      </Text>
      {summary.data && (
        <Text muted fontSize={13} lineHeight={20} textAlign="center">
          {summary.data.created
            ? [
                translateUi('Hôm nay: {0}', translateCount('{0} yêu cầu', summary.data.created)),
                translateUi('{0} đã hoàn thành', summary.data.completed),
                ...(summary.data.cancelled ? [translateUi('{0} đã hủy', summary.data.cancelled)] : []),
              ].join(' · ')
            : translateUi('Hôm nay chưa có yêu cầu nào.')}
        </Text>
      )}
      {summary.data && summary.data.created > 0 && (
        <Button intent="outline" onPress={() => onShowToday(filters)}>
          {translateUi('Xem yêu cầu hôm nay')}
        </Button>
      )}
    </YStack>
  );
}
