import { useQuery } from '@tanstack/react-query';
import { Clock, Check, LoadFailedState, Text, YStack } from '@di/ui';
import { OperationsEmptyIllustration } from '@di/ui/operations-empty.web';
import { ProgressSteps } from '@di/ui/progress-steps.web';
import { taskDetailQueryOptions } from '@repo/entities/task';
import { staffProfileQueryOptions } from '@repo/entities/staff';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import type { ReservationActionDependencies } from '../model/types';

/** The same screen observes the assigned work; it never completes a task on behalf of the assigned inspector. */
export function CheckoutInspectionStatus({
  deps,
  taskId,
  timeZone,
  canReadStaff,
}: {
  deps: ReservationActionDependencies;
  taskId: string;
  timeZone: string;
  canReadStaff: boolean;
}) {
  const { t, intl } = useConsoleText();
  const task = useQuery({
    ...taskDetailQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, taskId),
    refetchInterval: 5000,
  });
  const owner = useQuery({
    ...staffProfileQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, task.data?.ownerStaffId ?? ''),
    enabled: canReadStaff && !!task.data?.ownerStaffId,
  });
  if (task.isError)
    return <LoadFailedState message={t('Chưa tải được công việc.')} onRetry={() => void task.refetch()} />;
  if (!task.data) return <Text muted>{t('Đang tải…')}</Text>;
  const assigned = !!task.data.ownerStaffId && ['claimed', 'force_assigned', 'completed'].includes(task.data.status);
  const ownerName = canReadStaff && !owner.isError ? owner.data?.name : undefined;
  return (
    <YStack gap={28}>
      <YStack alignItems="center" gap={8} paddingTop={8}>
        <OperationsEmptyIllustration kind="waiting" compact />
        <Text fontSize={20} fontWeight="700" textAlign="center">
          {assigned
            ? ownerName
              ? t('Đang kiểm tra phòng · {0}', ownerName)
              : t('Đang kiểm tra phòng')
            : t('Đang chờ nhận kiểm phòng')}
        </Text>
        <Text muted fontSize={13} textAlign="center">
          {t('Kết quả sẽ tự cập nhật tại đây.')}
        </Text>
      </YStack>
      <ProgressSteps
        orientation="vertical"
        compact
        label={t('Tiến trình kiểm phòng')}
        steps={[
          {
            label: t('Đã gửi yêu cầu'),
            detail: `${formatDateTime(task.data.createdAt, intl, timeZone)} · ${t('Yêu cầu kiểm phòng đã được tạo.')}`,
            icon: Check,
            tone: 'done',
          },
          {
            label:
              assigned && ownerName
                ? t('{0} đã nhận việc', ownerName)
                : t(assigned ? 'Đã có người nhận việc' : 'Chờ nhân viên nhận việc'),
            detail:
              assigned && task.data.processingStartedAt
                ? formatDateTime(task.data.processingStartedAt, intl, timeZone)
                : t('Buồng phòng hoặc lễ tân trong ca sẽ nhận yêu cầu.'),
            icon: assigned ? Check : Clock,
            tone: assigned ? 'done' : 'current',
          },
          {
            label: t(assigned ? 'Đang kiểm tra' : 'Kiểm tra và gửi kết quả'),
            detail: t('Ghi nhận hiện trạng, kèm ảnh hoặc video nếu có.'),
            icon: Clock,
            tone: assigned ? 'current' : 'upcoming',
          },
        ]}
      />
    </YStack>
  );
}
