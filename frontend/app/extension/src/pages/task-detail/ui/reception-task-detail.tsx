import { canDispatchReceptionTask } from '../model/reception-assignment';
import { useState } from 'react';
import { useMutation, useQueries, useQuery } from '@tanstack/react-query';
import {
  Button,
  Check,
  Clock,
  CompactChatAvatar,
  FormPanel,
  InteractionRow,
  Paperclip,
  TaskStatusChip,
  Text,
  TimelineItem,
  UserRound,
  XStack,
  YStack,
} from '@di/ui';
import { ContentDialog, ContentDialogActions } from '@di/ui/option-dialog.web';
import { RecordSection } from '@di/ui/record-detail.web';
import { ProgressSteps } from '@di/ui/progress-steps.web';
import { hasPermission } from '@repo/entities/access';
import {
  accommodationQueryOptions,
  accommodationTimeZone,
  roomQueryOptions,
  roomTypeQueryOptions,
} from '@repo/entities/property';
import { staffProfileQueryOptions } from '@repo/entities/staff';
import {
  createTaskRecipientTracker,
  isTaskTerminal,
  taskActivityLabel,
  taskRoutingTimelineReason,
  taskAttachmentsQueryOptions,
  taskDetailQueryOptions,
  taskHandoverReason,
  taskStatusLabel,
  taskStatusTones,
} from '@repo/entities/task';
import { assignTaskMutationOptions } from '@repo/features/assign-task';
import { canOpenTaskChat, canWriteTaskChat } from '@repo/features/send-message';
import {
  formatStayTime,
  readableQueryData,
  roomTypeLabel,
  translateMessage,
  translateUi,
  useNavigationState,
} from '@/shared/lib';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';
import { TaskAttachments } from '@/widgets/task-attachments';
import { useTaskChat } from '../model/use-task-chat';
import { useTaskTimeline } from '../model/use-task-timeline';
import { useTaskOwner, useTaskReceived } from '../model/use-task-summary-data';
import { TaskAssignment } from './task-assignment';
import { TaskChatView } from './task-chat-view';
import type { TaskExecutionPage } from './task-execution-page';

/** Reception dispatches; the task's source and executing staff own its content and lifecycle. */
export function ReceptionTaskDetail({
  dependencies: d,
  id,
  access,
  actorId,
  onNavigationState,
  onBackChange,
  onTitleChange,
  openChannelStream,
  inDialog,
}: Parameters<typeof TaskExecutionPage>[0]) {
  const [dialog, setDialog] = useState<'assign' | 'history' | 'evidence' | null>(null);
  const canReadStaff = hasPermission(access, 'staff.account.read');
  const task = useQuery({
    ...taskDetailQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
    refetchInterval: 30000,
  });
  const value = readableQueryData(task);
  const attachments = useQuery({
    ...taskAttachmentsQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
    enabled: !!value,
    refetchInterval: 30000,
  });
  const media = readableQueryData(attachments);
  const activity = useTaskTimeline(d, id, value);
  const room = useQuery({
    ...roomQueryOptions(d.client, d.sessionScope, d.accommodationId, value?.roomId ?? ''),
    enabled: !!value?.roomId && hasPermission(access, 'property.room.read'),
  });
  const type = useQuery({
    ...roomTypeQueryOptions(d.client, d.sessionScope, d.accommodationId, room.data?.roomTypeId ?? ''),
    enabled: !!room.data?.roomTypeId && hasPermission(access, 'property.room_type.read'),
  });
  const owner = useTaskOwner(d, value?.ownerStaffId, canReadStaff);
  const received = useTaskReceived(d, id, !!value);
  const accommodation = useQuery({
    ...accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId),
    enabled: false,
  });
  const timeZone = accommodationTimeZone(readableQueryData(accommodation));
  const assign = useMutation(assignTaskMutationOptions(d));
  const busy = assign.isPending;
  // Managers and the Owner follow every guest conversation of the hotel, held by them or not.
  const canReadChat = !task.isError && canOpenTaskChat(access, value);
  const chat = useTaskChat({ allowed: canReadChat, onTitleChange, onBackChange });
  useNavigationState(chat.navigation.dirty, busy || chat.navigation.pending, onNavigationState);
  const canAssign = !task.isError && canDispatchReceptionTask(access, value);
  const guestCreated = !!value?.reservationId && !value.createdByStaffId && value.origin === 'manual';
  const evidence = media?.filter((item) => item.purpose === 'evidence') ?? [];
  const actorIds = [
    ...new Set(
      activity.data?.items.flatMap((item) =>
        [item.actorStaffId, item.details.fromStaffId, item.details.toStaffId].filter(
          (staffId): staffId is string => !!staffId,
        ),
      ) ?? [],
    ),
  ];
  const actors = useQueries({
    queries: actorIds.map((staffId) => ({
      ...staffProfileQueryOptions(d.client, d.sessionScope, d.accommodationId, staffId),
      enabled: canReadStaff,
    })),
  });
  const actorNames = new Map(
    canReadStaff ? actors.flatMap((query) => (query.data ? [[query.data.id, query.data.name] as const] : [])) : [],
  );
  const recipients = new Map<string, string | null>();
  const track = createTaskRecipientTracker(value?.ownerStaffId ?? null);
  for (const item of activity.data?.items ?? []) recipients.set(item.id, track(item));
  const personName = (staffId: string | null | undefined) =>
    staffId ? (actorNames.get(staffId) ?? (staffId === actorId ? translateUi('Bạn') : undefined)) : undefined;
  const ownerName =
    owner.data?.name ?? (value?.ownerStaffId === actorId ? translateUi('Bạn') : translateUi('Chưa rõ người phụ trách'));
  const complete = value?.status === 'completed';
  const terminal = !!value && isTaskTerminal(value);
  const close = () => {
    if (!busy) {
      setDialog(null);
      assign.reset();
    }
  };
  if (chat.open)
    return (
      <TaskChatView
        chat={chat}
        dependencies={d}
        taskId={id}
        content={value?.content}
        actorId={actorId}
        canSend={canWriteTaskChat(access, value)}
        holder={value?.ownerStaffId === actorId}
        openStream={openChannelStream}
      />
    );
  return (
    <YStack gap={16} minWidth={0}>
      <QueryFeedback pending={task.isPending} error={task.error} loaded={!!value} onRetry={() => void task.refetch()} />
      {value && (
        <>
          <FormPanel appearance={inDialog ? 'plain' : 'card'} padding={inDialog ? 0 : 16} gap={8}>
            <XStack gap={8} alignItems="flex-start" flexWrap="wrap">
              <Text flex={1} minWidth={180} fontSize={20} lineHeight={28} fontWeight="700">
                {value.content}
              </Text>
              <TaskStatusChip status={translateMessage(taskStatusLabel(value))} tone={taskStatusTones[value.status]} />
            </XStack>
            <QueryFeedback
              pending={room.isLoading || type.isLoading}
              error={room.error ?? type.error}
              loaded={!!room.data || !value.roomId}
              onRetry={() => {
                void room.refetch();
                void type.refetch();
              }}
            />
            {room.data && (
              <Text variant="caption" muted>
                {[translateUi('Phòng {0}', room.data.code), type.data ? roomTypeLabel(type.data.name) : undefined]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            )}
            <Text variant="caption" muted>
              {guestCreated
                ? translateUi('Yêu cầu từ khách')
                : value.createdByStaffId
                  ? translateUi('Công việc nội bộ')
                  : translateUi('Công việc hệ thống')}
              {' · '}
              {formatStayTime(value.createdAt, timeZone)}
            </Text>
            {guestCreated && value.guestName && (
              <Text variant="caption" muted>
                {value.guestName}
              </Text>
            )}
            <QueryFeedback
              pending={attachments.isPending}
              error={attachments.error}
              loaded={!!media}
              onRetry={() => void attachments.refetch()}
            />
            <RecordSection title={translateUi('Người phụ trách')}>
              <QueryFeedback
                pending={owner.isLoading}
                error={owner.error}
                loaded={!!owner.data || !value.ownerStaffId}
                onRetry={() => void owner.refetch()}
              />
              <XStack gap={12} alignItems="center">
                {value.ownerStaffId ? (
                  <CompactChatAvatar name={ownerName} size={40} />
                ) : (
                  <UserRound size={28} color="$muted" />
                )}
                <YStack flex={1} minWidth={0} gap={4}>
                  <Text fontWeight="600">{value.ownerStaffId ? ownerName : translateUi('Chưa phân công')}</Text>
                  {received.data && (
                    <Text variant="caption" muted>
                      {translateUi('Thời gian nhận')}
                      {' · '}
                      {formatStayTime(received.data.occurredAt, timeZone)}
                    </Text>
                  )}
                </YStack>
              </XStack>
              <QueryFeedback
                pending={received.isPending}
                error={received.error}
                loaded={received.isSuccess}
                onRetry={() => void received.refetch()}
              />
            </RecordSection>
            {media && media.length > 0 && (
              <RecordSection title={translateUi('Ảnh & video')} count={media.length}>
                <TaskAttachments
                  compact
                  items={media}
                  client={d.client}
                  accommodationId={d.accommodationId}
                  taskId={id}
                  renderError={(error) => <OperationError error={error} />}
                />
              </RecordSection>
            )}
            <RecordSection title={translateUi('Tiến trình xử lý')}>
              <ProgressSteps
                label={translateUi('Tiến trình công việc')}
                steps={[
                  {
                    label: translateUi('Khởi tạo'),
                    detail: formatStayTime(value.createdAt, timeZone),
                    icon: Check,
                    tone: 'done',
                  },
                  {
                    label: translateUi('Nhận'),
                    detail: received.data ? formatStayTime(received.data.occurredAt, timeZone) : undefined,
                    icon: UserRound,
                    tone: received.data ? 'done' : 'upcoming',
                  },
                  { label: translateUi('Hoàn thành'), icon: Check, tone: complete ? 'done' : 'upcoming' },
                ]}
              />
              {terminal && !complete && (
                <TaskStatusChip
                  status={translateMessage(taskStatusLabel(value))}
                  tone={taskStatusTones[value.status]}
                />
              )}
            </RecordSection>
            {evidence.length > 0 && (
              <InteractionRow
                aria-label={translateUi('Bằng chứng hoàn thành')}
                aria-haspopup="dialog"
                onPress={() => setDialog('evidence')}
                gap={8}
              >
                <Paperclip size={20} color="$primary" />
                <Text flex={1} textAlign="left">
                  {translateUi('Bằng chứng hoàn thành')}
                </Text>
                <Text muted>{evidence.length}</Text>
              </InteractionRow>
            )}
            <InteractionRow
              aria-label={translateUi('Lịch sử xử lý')}
              aria-haspopup="dialog"
              onPress={() => setDialog('history')}
              gap={8}
            >
              <Clock size={20} color="$primary" />
              <Text flex={1} textAlign="left">
                {translateUi('Lịch sử xử lý')}
              </Text>
            </InteractionRow>
          </FormPanel>
          {(canAssign || canReadChat) && (
            <ContentDialogActions>
              {canReadChat && (
                <Button intent="outline" aria-expanded={chat.open} onPress={chat.show}>
                  {translateUi('Trao đổi với khách')}
                </Button>
              )}
              {canAssign && (
                <Button aria-haspopup="dialog" onPress={() => setDialog('assign')}>
                  {translateUi('Phân công nhân viên')}
                </Button>
              )}
            </ContentDialogActions>
          )}
        </>
      )}
      {dialog === 'assign' && value && canAssign && (
        <ContentDialog
          title={translateUi('Phân công nhân viên')}
          closeLabel={translateUi('Đóng')}
          onClose={close}
          closeDisabled={busy}
          closePlacement="header"
          fixedHeader
        >
          <OperationError error={assign.error} />
          <TaskAssignment
            dependencies={d}
            taskId={id}
            canReadStaff={canReadStaff}
            busy={busy}
            showHeading={false}
            mode={{
              kind: 'assign',
              onAssign: async (staffId) => {
                await assign.mutateAsync({ id, staffId });
                setDialog(null);
              },
            }}
          />
        </ContentDialog>
      )}
      {dialog === 'history' && (
        <ContentDialog
          title={translateUi('Lịch sử xử lý')}
          closeLabel={translateUi('Đóng')}
          onClose={close}
          fixedHeader
        >
          <QueryFeedback
            pending={activity.isPending}
            error={activity.error}
            empty={activity.isSuccess && !activity.data.items.length}
            loaded={!!activity.data}
            onRetry={() => void activity.refetch()}
          />
          <QueryFeedback
            pending={actors.some((query) => query.isLoading)}
            error={actors.find((query) => query.error)?.error}
            loaded={actors.every((query) => !query.isError)}
            onRetry={() => {
              for (const query of actors) if (query.isError) void query.refetch();
            }}
          />
          {activity.data?.items.map((item, index) => (
            <TimelineItem
              key={item.id}
              title={[
                translateMessage(taskActivityLabel(item)),
                personName(item.actorStaffId),
                personName(recipients.get(item.id)),
              ]
                .filter(Boolean)
                .join(' · ')}
              time={formatStayTime(item.occurredAt, timeZone)}
              detail={
                [
                  taskRoutingTimelineReason(item) && translateMessage(taskRoutingTimelineReason(item)),
                  item.details.note,
                  taskHandoverReason(item),
                ]
                  .filter(Boolean)
                  .join(' · ') || undefined
              }
              last={index === activity.data.items.length - 1}
            />
          ))}
        </ContentDialog>
      )}
      {dialog === 'evidence' && (
        <ContentDialog
          title={translateUi('Bằng chứng hoàn thành')}
          closeLabel={translateUi('Đóng')}
          onClose={close}
          fixedHeader
        >
          <TaskAttachments
            items={evidence}
            client={d.client}
            accommodationId={d.accommodationId}
            taskId={id}
            renderError={(error) => <OperationError error={error} />}
          />
        </ContentDialog>
      )}
    </YStack>
  );
}
