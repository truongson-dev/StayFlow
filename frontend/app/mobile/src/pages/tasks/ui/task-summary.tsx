import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CheckCircle, Clock, MessageSquareText, Pause, Stack, StatusPill, Text, X, XStack } from '@di/ui';
import { roomQueryOptions } from '@repo/entities/property';
import {
  currentTaskReceipt,
  isGuestRequest,
  isTaskCancelled,
  isTaskTerminal,
  taskCategoryLabels,
  taskCompletedAt,
  taskStatusLabel,
  taskStatusTones,
  taskTimelineQueryOptions,
  type Task,
  type TaskActivity,
} from '@repo/entities/task';
import type { UploadTaskAttachmentDependencies } from '@repo/features/upload-task-attachment';
import { CheckoutInspectionBadge, MobileTaskStatusChip } from '../../../widgets/task-card';
import { mobileDarkCardFrame, useMobileText } from '../../../shared/lib';

/** One mobile detail card; optional content never reserves an empty section. */
export function TaskSummary({
  task,
  dependencies,
  canReadRooms,
  action,
  media,
}: {
  task: Task;
  dependencies: UploadTaskAttachmentDependencies;
  canReadRooms: boolean;
  action?: ReactNode;
  media?: ReactNode;
}) {
  const { t, message, formatDateTime } = useMobileText();
  const { client, sessionScope, accommodationId } = dependencies;
  const room = useQuery({
    ...roomQueryOptions(client, sessionScope, accommodationId, task.roomId ?? ''),
    enabled: canReadRooms && Boolean(task.roomId),
  });
  const activities = useQuery({
    ...taskTimelineQueryOptions(dependencies, task.id, task.updatedAt),
    enabled: Boolean(task.ownerStaffId),
  });
  const history = activities.data?.items;
  const received = activities.data ? currentTaskReceipt([...activities.data.items].reverse()) : null;
  const readableRoom = canReadRooms ? room.data : undefined;
  return (
    <Card
      padding={14}
      gap={14}
      borderRadius={16}
      borderWidth={0.5}
      borderColor="$mobileBorderMuted"
      backgroundColor="$surfaceWhiteThemed"
      shadowOpacity={0}
      elevation={0}
      $theme-dark={mobileDarkCardFrame}
    >
      <Stack gap={6}>
        <XStack gap={8} alignItems="flex-start">
          <XStack flex={1} minWidth={0} flexWrap="wrap" gap={6} alignItems="center">
            <Text fontSize={17} lineHeight={24} fontWeight="bold" color="$mobileTextPrimary">
              {message(taskCategoryLabels[task.category])}
            </Text>
            <CheckoutInspectionBadge task={task} />
          </XStack>
          <Stack maxWidth="42%">
            <MobileTaskStatusChip status={message(taskStatusLabel(task))} tone={taskStatusTones[task.status]} />
          </Stack>
          {action}
        </XStack>
        {(readableRoom || task.guestName) && (
          <XStack flexWrap="wrap" gap={8} alignItems="center">
            {readableRoom && (
              <Text fontSize={14} lineHeight={22} fontWeight="600" color="$mobileTextPrimary">
                {t('Phòng {0}', readableRoom.name ?? readableRoom.code)}
              </Text>
            )}
            {task.guestName && (
              <>
                {readableRoom && (
                  <Stack width={1} height={12} flexShrink={0} backgroundColor="$mobileBorderMuted" aria-hidden />
                )}
                <Text
                  flexShrink={1}
                  minWidth={0}
                  fontSize={14}
                  lineHeight={22}
                  fontWeight="500"
                  color="$mobileTextPrimary"
                >
                  {task.guestName}
                </Text>
              </>
            )}
          </XStack>
        )}
      </Stack>
      {task.content.trim() && (
        <XStack
          gap={8}
          padding={10}
          borderRadius={12}
          borderWidth={0.5}
          borderColor="$mobileBorderSelected"
          backgroundColor="$operationsInfoSurfaceThemed"
          alignItems="flex-start"
        >
          <Stack width={16} height={22} flexShrink={0} alignItems="center" justifyContent="center">
            <MessageSquareText size={16} strokeWidth={1.6} color="$primary" />
          </Stack>
          <Text flex={1} minWidth={0} fontSize={14} lineHeight={22} fontWeight="500" color="$mobileTextPrimary">
            {task.content}
          </Text>
        </XStack>
      )}
      {(task.createdAt || received) && (
        <XStack gap={10} alignItems="stretch">
          {task.createdAt && (
            <TimeField
              label={task.createdByStaffId ? t('Nội bộ') : isGuestRequest(task) ? t('Khách yêu cầu') : t('Yêu cầu')}
              value={formatDateTime(task.createdAt)}
            />
          )}
          {received && (
            <TimeField
              label={received.action === 'claim' ? t('Thời gian nhận') : t('Thời gian giao')}
              value={formatDateTime(received.occurredAt)}
              accent
            />
          )}
        </XStack>
      )}
      <TimingNotice task={task} activities={history} />
      {media && (
        <Stack gap={12} paddingTop={12} borderTopWidth={0.5} borderColor="$mobileBorderMuted">
          {media}
        </Stack>
      )}
    </Card>
  );
}

function TimeField({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <Stack
      flex={1}
      minWidth={0}
      gap={4}
      padding={10}
      borderRadius={12}
      backgroundColor="$operationsSurfaceSubtleThemed"
    >
      <Text fontSize={13} lineHeight={20} fontWeight="bold" color="$mobileTextSecondary">
        {label}
      </Text>
      <DateTimeValue value={value} accent={accent} />
    </Stack>
  );
}

/** Keep the hotel-formatted time and date intact, with a visible gap between them. */
function DateTimeValue({ value, accent = false }: { value: string; accent?: boolean }) {
  const separator = value.indexOf(' ');
  const time = separator < 0 ? value : value.slice(0, separator);
  const date = separator < 0 ? '' : value.slice(separator + 1);
  const color = accent ? '$primary' : '$mobileTextPrimary';
  return (
    <XStack maxWidth="100%" flexWrap="wrap" gap={6} alignItems="baseline">
      <Text fontSize={14} lineHeight={20} fontWeight="bold" color={color}>
        {time}
      </Text>
      {date && (
        <Text fontSize={14} lineHeight={20} fontWeight="bold" color={color}>
          {date}
        </Text>
      )}
    </XStack>
  );
}

function TimingNotice({ task, activities }: { task: Task; activities?: readonly TaskActivity[] }) {
  const { t, formatDateTime } = useMobileText();
  const completedAt = taskCompletedAt(task, activities);
  const cancelledAt = isTaskCancelled(task)
    ? ([...(activities ?? [])]
        .reverse()
        .find((item) => ['cancel', 'withdraw', 'inspection_rejected'].includes(item.action))?.occurredAt ??
      task.updatedAt)
    : null;
  let notice:
    | {
        label: string;
        value: string;
        Icon: typeof Clock;
        color: '$primary' | '$actionDangerTextThemed' | '$mobileTextSecondary';
        hint?: string;
        overdue?: boolean;
      }
    | undefined;
  if (completedAt) notice = { label: t('Hoàn thành'), value: completedAt, Icon: CheckCircle, color: '$primary' };
  else if (cancelledAt) notice = { label: t('Đã hủy'), value: cancelledAt, Icon: X, color: '$actionDangerTextThemed' };
  else if (task.deferredUntil)
    notice = {
      label: t('Tạm hoãn dọn phòng đến'),
      value: task.deferredUntil,
      Icon: Pause,
      color: '$mobileTextSecondary',
      hint: t('Thời gian hoãn không tính vào hạn xử lý.'),
    };
  else if (task.processingDeadlineAt && !isTaskTerminal(task))
    notice = {
      label: t('Hạn xử lý'),
      value: task.processingDeadlineAt,
      Icon: Clock,
      color: '$mobileTextSecondary',
      hint: t('Bàn giao hoặc trả việc không đặt lại hạn xử lý.'),
      overdue: Boolean(task.processingEscalatedAt),
    };
  if (!notice?.value) return null;
  const { Icon } = notice;
  return (
    <Stack padding={10} borderRadius={12} backgroundColor="$operationsSurfaceSubtleThemed">
      <XStack gap={6} alignItems="flex-start">
        <Stack width={18} height={20} flexShrink={0} alignItems="center" justifyContent="center">
          <Icon size={16} color={notice.color} />
        </Stack>
        <Stack flex={1} minWidth={0} gap={4}>
          <XStack gap={6} alignItems="flex-start">
            <XStack flex={1} minWidth={0} flexWrap="wrap" gap={6} alignItems="baseline">
              <Text fontSize={13} lineHeight={20} fontWeight="bold" color="$mobileTextSecondary">
                {notice.label}:
              </Text>
              <DateTimeValue value={formatDateTime(notice.value)} />
            </XStack>
            {notice.overdue && (
              <StatusPill compact tone="warning">
                {t('Quá hạn')}
              </StatusPill>
            )}
          </XStack>
          {notice.hint && (
            <Text fontSize={12} lineHeight={18} color="$mobileTextSecondary">
              {notice.hint}
            </Text>
          )}
        </Stack>
      </XStack>
    </Stack>
  );
}
