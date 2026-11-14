import type { ReactNode } from 'react';
import {
  Badge,
  ChevronRight,
  ContentActionCard,
  XStack,
  Stack,
  Text,
  taskSuppliesAsset,
  taskMaintenanceAsset,
  taskInternalAsset,
} from '@di/ui';
import {
  isCheckoutInspectionTask,
  isGuestRequest,
  isTaskCancelled,
  taskStatusLabel,
  taskStatusTones,
  type Task,
} from '@repo/entities/task';
import { useQuery } from '@tanstack/react-query';
import { floorQueryOptions, roomQueryOptions } from '@repo/entities/property';
import type { HttpClient } from '@repo/shared/api';
import { useMobileText } from '../../../shared/lib';
import { TaskCardIcon } from './task-card-icon';
import { MobileTaskPreview } from './mobile-task-preview';

interface RoomContext {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  canReadFloors?: boolean;
}
/** "Phòng 101 · Tầng 1 · Nguyễn Văn A": the room, its floor when readable, and whom the stay's task is for (R6-11). */
function TaskRoom({ context, roomId, guestName }: { context: RoomContext; roomId: string; guestName?: string | null }) {
  const { t } = useMobileText();
  const roomQuery = useQuery(roomQueryOptions(context.client, context.sessionScope, context.accommodationId, roomId));
  const room = roomQuery.data;
  const floorQuery = useQuery({
    ...floorQueryOptions(context.client, context.sessionScope, context.accommodationId, room?.floorId ?? ''),
    enabled: Boolean(context.canReadFloors && room?.floorId),
  });
  const floor = floorQuery.data;
  return room ? (
    <XStack flexWrap="wrap" gap={8} alignItems="center">
      <Text fontSize={14} lineHeight={20} fontWeight="600" color="$mobileTextPrimary">
        {t('Phòng {0}', room.name ?? room.code)}
        {context.canReadFloors && floor ? ` · ${floor.name}` : ''}
      </Text>
      {guestName && (
        <>
          <Stack width={1} height={12} flexShrink={0} backgroundColor="$mobileBorderMuted" aria-hidden />
          <Text flexShrink={1} minWidth={0} fontSize={14} lineHeight={20} fontWeight="500" color="$mobileTextPrimary">
            {guestName}
          </Text>
        </>
      )}
    </XStack>
  ) : null;
}

/** Marks the room inspection Booking raises before check-out, so housekeeping handles it first. */
export function CheckoutInspectionBadge({ task }: { task: Pick<Task, 'origin'> }) {
  const { t } = useMobileText();
  return isCheckoutInspectionTask(task) ? (
    <Badge
      alignSelf="flex-start"
      fontSize={14}
      backgroundColor="$operationsInfoSurfaceThemed"
      color="$operationsAccentThemed"
    >
      {t('Kiểm tra trả phòng')}
    </Badge>
  ) : null;
}

export function TaskCard({
  task,
  onOpen,
  roomContext,
  compact = false,
  summary = false,
  history = false,
  action,
}: {
  task: Task;
  onOpen?: () => void;
  roomContext?: RoomContext;
  compact?: boolean;
  /** Flat actionable row for the management dashboard. */
  summary?: boolean;
  history?: boolean;
  action?: ReactNode;
}) {
  const { t, message, formatDateTime } = useMobileText();
  const room =
    task.roomId && roomContext ? (
      <TaskRoom context={roomContext} roomId={task.roomId} guestName={task.guestName} />
    ) : null;
  const guestCreated = isGuestRequest(task);
  const icon =
    task.category === 'maintenance'
      ? taskMaintenanceAsset
      : task.createdByStaffId
        ? taskInternalAsset
        : guestCreated || task.category === 'supplies'
          ? taskSuppliesAsset
          : undefined;
  const completed = task.status === 'completed';
  const cancelled = isTaskCancelled(task);
  const received = task.status === 'claimed' || task.status === 'force_assigned' || completed;
  if (summary && onOpen) {
    return (
      <Stack borderBottomWidth={0.5} borderColor="$mobileBorderMuted">
        <ContentActionCard
          appearance="plain"
          accessibilityLabel={t('Xem công việc: {0}', task.content)}
          onPress={onOpen}
        >
          <XStack flex={1} alignItems="center" gap={10} paddingVertical={8}>
            <Stack flex={1} minWidth={0} gap={3}>
              <Text fontSize={14} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary" numberOfLines={2}>
                {task.content}
              </Text>
              {room}
              <Text fontSize={14} lineHeight={20} color="$mobileTextSecondary">
                {message(taskStatusLabel(task))}
              </Text>
            </Stack>
            <ChevronRight size={15} color="$mobileTextSecondary" />
          </XStack>
        </ContentActionCard>
      </Stack>
    );
  }
  return (
    <MobileTaskPreview
      title={task.content}
      icon={
        <TaskCardIcon
          asset={icon}
          kind={
            task.category === 'maintenance'
              ? 'maintenance'
              : task.createdByStaffId
                ? 'internal'
                : icon
                  ? 'supplies'
                  : 'room'
          }
        />
      }
      metadata={
        <Stack gap={6} paddingTop={4}>
          <CheckoutInspectionBadge task={task} />
          {room}
          {!compact && (
            <Text fontSize={14} lineHeight={20} fontWeight="500" textAlign="left" color="$mobileTextSecondary">
              {history ? (completed ? t('Hoàn thành') : t('Đã hủy')) : t('Khởi tạo')} ·{' '}
              {formatDateTime(history ? task.updatedAt : task.createdAt, false)}
            </Text>
          )}
        </Stack>
      }
      status={message(taskStatusLabel(task))}
      tone={taskStatusTones[task.status]}
      openLabel={t('Xem công việc: {0}', task.content)}
      onOpen={onOpen}
      footer={
        action ? (
          <XStack justifyContent="flex-end" alignItems="center" minHeight={44} paddingHorizontal={8}>
            {action}
          </XStack>
        ) : undefined
      }
      steps={
        cancelled
          ? undefined
          : [
              { label: t('Khởi tạo'), reached: true },
              { label: t('Nhận'), reached: received },
              { label: t('Hoàn thành'), reached: completed },
            ]
      }
    />
  );
}
