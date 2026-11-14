import { ContentDialogActions } from '@di/ui/option-dialog.web';
import { formatStayTime, roomTypeLabel, translateMessage, translateUi, useErrorText } from '@/shared/lib';
import { useNavigationState, type NavigationReporter } from '@/shared/lib';
import { useEffect } from 'react';
import { useMutation, useQueries, useQuery } from '@tanstack/react-query';
import { Button, Text, XStack, YStack, MessageSquareText, FormPanel, TaskStatusChip } from '@di/ui';
import {
  createTaskRecipientTracker,
  isTaskTerminal,
  isStayoverHousekeepingTask,
  taskDetailQueryOptions,
  taskAttachmentsQueryOptions,
  taskHandoverReason,
  taskReleaseTrigger,
  taskActivityLabel,
  taskRoutingExplanation,
  taskRoutingTimelineReason,
  taskTitleLabel,
  taskStatusLabel,
  taskStatusTones,
} from '@repo/entities/task';
import { staffProfileQueryOptions } from '@repo/entities/staff';
import {
  accommodationQueryOptions,
  accommodationTimeZone,
  roomQueryOptions,
  roomTypeQueryOptions,
} from '@repo/entities/property';
import { isTaskDispatcher, hasPermission, staffAccessQueryOptions, type MyAccess } from '@repo/entities/access';
import { canClaimTask, claimTaskMutationOptions } from '@repo/features/claim-task';
import { canAssignTask, canReassignTask, canReleaseTask, assignTaskMutationOptions } from '@repo/features/assign-task';
import { reassignTaskMutationOptions } from '@repo/features/reassign-task';
import { useTaskDeferral } from '@repo/features/change-task-deferral';
import { TaskDeferralDialog } from './task-deferral-dialog';
import { releaseTaskMutationOptions } from '@repo/features/release-task';
import { canCloseGuestRequest, closeGuestRequestMutationOptions } from '@repo/features/close-guest-request';
import { canOpenTaskChat, canWriteTaskChat } from '@repo/features/send-message';
import type { CreateTaskDependencies } from '@repo/features/create-task';
import type { MultipartPort } from '@repo/shared/platform';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';
import { TaskAssignment } from './task-assignment';
import { TaskClose } from './task-close';
import { TaskChatView } from './task-chat-view';
import { TaskAttachments } from '@/widgets/task-attachments';
import { useTaskChat } from '../model/use-task-chat';
import { useTaskTimeline } from '../model/use-task-timeline';
import { useTaskOwner, useTaskReceived } from '../model/use-task-summary-data';

export function TaskExecutionPage({
  dependencies: d,
  id,
  access,
  actorId,
  onNavigationState,
  onBackChange,
  onTitleChange,
  openChannelStream,
}: {
  dependencies: CreateTaskDependencies & { multipart: MultipartPort; getScope: () => string | null };
  id: string;
  access: MyAccess;
  actorId: string;
  inDialog?: boolean;
  onBackChange?: (handler: (() => void) | null) => void;
  onTitleChange?: (title: string | null) => void;
  onNavigationState?: NavigationReporter;
  openChannelStream?: (channelId: string) => () => void;
  /**
   * Cash-shift entry, on hold with the cash-shift feature. Task detail no longer receives guest cash (money belongs
   * to Console), so neither task view renders it.
   */
  onCashShift?: () => void;
}) {
  const errorText = useErrorText();
  const task = useQuery({
    ...taskDetailQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
    refetchInterval: 30000,
  });
  const activity = useTaskTimeline(d, id, task.data);
  const routingExplanation = task.data
    ? taskRoutingExplanation(task.data, activity.data?.items, access.roleCodes)
    : null;
  // Handovers name the staff on both sides; read them with the actors.
  const activityActorIds = [
    ...new Set(
      activity.data?.items.flatMap((item) =>
        [item.actorStaffId, item.details.fromStaffId, item.details.toStaffId].filter((staffId) => staffId != null),
      ) ?? [],
    ),
  ];
  const activityActors = useQueries({
    queries: activityActorIds.map((staffId) => ({
      ...staffProfileQueryOptions(d.client, d.sessionScope, d.accommodationId, staffId),
      enabled: hasPermission(access, 'staff.account.read'),
    })),
  });
  const actorNames = new Map(
    hasPermission(access, 'staff.account.read')
      ? activityActors.flatMap((query) => (query.data ? [[query.data.id, query.data.name] as const] : []))
      : [],
  );
  const attachments = useQuery({
    ...taskAttachmentsQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
    enabled: Boolean(task.data),
  });
  useEffect(() => {
    if (task.data?.lastEditedAt) {
      void attachments.refetch();
    }
  }, [task.data?.lastEditedAt, attachments.refetch]);
  const room = useQuery({
    ...roomQueryOptions(d.client, d.sessionScope, d.accommodationId, task.data?.roomId ?? ''),
    enabled: Boolean(task.data?.roomId) && hasPermission(access, 'property.room.read'),
  });
  const staff = useTaskOwner(d, task.data?.ownerStaffId, hasPermission(access, 'staff.account.read'));
  const receivedQuery = useTaskReceived(d, id, Boolean(task.data));
  const ownerName = staff.data?.name ?? (task.data?.ownerStaffId === actorId ? translateUi('Bạn') : undefined);
  // The hotel clock: the shell reads the accommodation when the role may; this only observes that cached read.
  const timeZone = accommodationTimeZone(
    useQuery({ ...accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId), enabled: false }).data,
  );
  const roomType = useQuery({
    ...roomTypeQueryOptions(d.client, d.sessionScope, d.accommodationId, room.data?.roomTypeId ?? ''),
    enabled: Boolean(room.data?.roomTypeId) && hasPermission(access, 'property.room_type.read'),
  });
  const ownerAccess = useQueries({
    queries: (task.data?.ownerStaffId &&
    task.data.ownerStaffId !== actorId &&
    hasPermission(access, 'authorization.staff_access.read')
      ? [task.data.ownerStaffId]
      : []
    ).map((staffId) => staffAccessQueryOptions(d.client, d.sessionScope, d.accommodationId, staffId)),
  });
  const roleLabels: Record<string, string> = {
    receptionist: translateUi('Lễ tân'),
    housekeeper: translateUi('Buồng phòng'),
    accountant: translateUi('Kế toán'),
    storekeeper: translateUi('Thủ kho'),
    manager: translateUi('Quản lý'),
    owner: translateUi('Chủ cơ sở'),
  };
  const ownerRoles = (task.data?.ownerStaffId === actorId ? access.roleCodes : ownerAccess[0]?.data?.roleCodes)
    ?.map((code) => roleLabels[code] ?? code)
    .join(' · ');
  const canAssign = !task.isError && canAssignTask(access, task.data);
  // ClaimTaskService also checks the category's required role, not permission
  // alone (TaskCategory: every category currently belongs to housekeepers).
  const canClaim = canClaimTask(task.data);
  const canReassign = !task.isError && canReassignTask(access, task.data);
  const canRelease = !task.isError && canReleaseTask(access, task.data);
  const canClose = !task.isError && canCloseGuestRequest(access, task.data);
  const claim = useMutation(claimTaskMutationOptions(d));
  const assign = useMutation(assignTaskMutationOptions(d));
  const reassign = useMutation(reassignTaskMutationOptions(d));
  const release = useMutation(releaseTaskMutationOptions(d));
  const deferral = useTaskDeferral(d);
  const close = useMutation(closeGuestRequestMutationOptions(d));
  const busy =
    claim.isPending ||
    assign.isPending ||
    reassign.isPending ||
    release.isPending ||
    close.isPending ||
    deferral.pending;
  const handoverError = reassign.error ?? release.error ?? close.error;
  const canReadChat = !task.isError && canOpenTaskChat(access, task.data);
  const chat = useTaskChat({ allowed: canReadChat, onTitleChange, onBackChange });
  useNavigationState(chat.navigation.dirty || deferral.dirty, busy || chat.navigation.pending, onNavigationState);
  const guestCreated =
    task.data?.reservationId !== null && task.data?.createdByStaffId === null && task.data?.origin === 'manual';
  const received = receivedQuery.data;
  const summaryQueries = [room, roomType, staff, ...ownerAccess, receivedQuery];
  const summaryPending = summaryQueries.some((query) => query.isLoading);
  const summaryError = summaryQueries.find((query) => query.error)?.error;
  const awaitingCompletion = task.data && !isTaskTerminal(task.data);
  // Assignments do not record their assignee; walk back from the current holder (the timeline is newest first).
  const recipients = new Map<string, string | null>();
  const trackRecipient = createTaskRecipientTracker(task.data?.ownerStaffId ?? null);
  for (const item of activity.data?.items ?? []) recipients.set(item.id, trackRecipient(item));
  const recipient = (item: { id: string }) => recipients.get(item.id) ?? null;
  if (chat.open)
    return (
      <TaskChatView
        chat={chat}
        dependencies={d}
        taskId={id}
        content={task.data?.content}
        actorId={actorId}
        canSend={canWriteTaskChat(access, task.data)}
        holder={task.data?.ownerStaffId === actorId}
        openStream={openChannelStream}
      />
    );
  return (
    <YStack flexGrow={1} gap={16}>
      <QueryFeedback
        pending={task.isPending}
        error={task.error}
        failed={translateUi('Chưa tải được yêu cầu.')}
        loaded={!!task.data}
        onRetry={() => void task.refetch()}
      />
      {task.data && (
        <>
          <FormPanel padding={16} gap={12}>
            <YStack
              alignSelf="flex-start"
              height={24}
              justifyContent="center"
              borderRadius={8}
              backgroundColor={guestCreated ? '$operationsGuestSurfaceThemed' : '$operationsInfoSurfaceThemed'}
              paddingHorizontal={8}
            >
              <Text
                fontSize={12}
                lineHeight={16}
                color={guestCreated ? '$operationsGuestTextThemed' : '$operationsActionThemed'}
              >
                {guestCreated
                  ? translateUi('Yêu cầu từ khách')
                  : task.data.createdByStaffId
                    ? translateUi('Công việc nội bộ')
                    : translateUi('Công việc hệ thống')}
              </Text>
            </YStack>
            <YStack gap={8}>
              <YStack minWidth={0} gap={4}>
                <Text fontSize={18} lineHeight={24} fontWeight="700">
                  {translateMessage(taskTitleLabel(task.data))}
                </Text>
                {room.data && (
                  <Text fontSize={12} lineHeight={20} color="$operationsTextMutedThemed">
                    P.{room.data.code}
                    {hasPermission(access, 'property.room_type.read') && roomType.data
                      ? ` · ${roomTypeLabel(roomType.data.name)}`
                      : ''}
                  </Text>
                )}
              </YStack>
              <TaskStatusChip
                status={translateMessage(taskStatusLabel(task.data))}
                tone={taskStatusTones[task.data.status]}
              />
            </YStack>
            <XStack
              minHeight={38}
              gap={8}
              paddingHorizontal={10}
              paddingVertical={4}
              borderRadius={7}
              backgroundColor="$operationsInfoSurfaceThemed"
              alignItems="center"
            >
              <MessageSquareText size={20} color="$primary" />
              <Text flex={1} fontSize={13} lineHeight={20} color="$operationsTextMutedThemed">
                {task.data.content}
              </Text>
            </XStack>
          </FormPanel>

          {routingExplanation && (
            <YStack padding="$md" borderRadius="$surface" backgroundColor="$operationsInfoSurfaceThemed">
              <Text fontSize={14} lineHeight={20} color="$operationsTextThemed">
                {translateMessage(routingExplanation)}
              </Text>
            </YStack>
          )}
          {!task.isError &&
            isStayoverHousekeepingTask(task.data) &&
            !isTaskTerminal(task.data) &&
            isTaskDispatcher(access) && (
              <Button intent="outline" disabled={busy} onPress={() => deferral.open(task.data!)}>
                {translateUi(task.data.deferredUntil ? 'Tiếp tục dọn phòng' : 'Tạm hoãn dọn phòng')}
              </Button>
            )}
          <TaskDeferralDialog form={deferral} busy={busy} errorText={errorText} />
          {task.data.deferredUntil && (
            <YStack gap={4}>
              <Text>
                {translateUi('Tạm hoãn dọn phòng đến')}: {formatStayTime(task.data.deferredUntil, timeZone)}
              </Text>
              <Text muted>{translateUi('Thời gian hoãn không tính vào hạn xử lý.')}</Text>
            </YStack>
          )}
          {task.data.processingDeadlineAt && !task.data.deferredUntil && !isTaskTerminal(task.data) && (
            <YStack gap={4}>
              <Text>
                {translateUi('Hạn xử lý')}: {formatStayTime(task.data.processingDeadlineAt, timeZone)}
              </Text>
              <Text muted>{translateUi('Bàn giao hoặc trả việc không đặt lại hạn xử lý.')}</Text>
              {task.data.processingEscalatedAt && <Text>{translateUi('Công việc quá hạn xử lý')}</Text>}
            </YStack>
          )}
          <QueryFeedback
            pending={attachments.isPending}
            error={attachments.error}
            loaded={!!attachments.data}
            onRetry={() => void attachments.refetch()}
          />
          {attachments.data?.some((item) => item.purpose === 'request') && (
            <TaskAttachments
              renderError={(error) => <OperationError error={error} />}
              items={attachments.data.filter((item) => item.purpose === 'request')}
              client={d.client}
              accommodationId={d.accommodationId}
              taskId={id}
            />
          )}
          {Boolean(ownerName || received || summaryPending || summaryError) && (
            <FormPanel padding={16} gap={8}>
              <QueryFeedback
                pending={summaryPending}
                error={summaryError}
                loaded={summaryQueries.every((query) => !query.isError || !!query.data)}
                onRetry={() => {
                  if (task.data?.roomId && hasPermission(access, 'property.room.read')) void room.refetch();
                  if (task.data?.ownerStaffId && hasPermission(access, 'staff.account.read')) void staff.refetch();
                  if (room.data?.roomTypeId && hasPermission(access, 'property.room_type.read'))
                    void roomType.refetch();
                  for (const query of ownerAccess) if (query.isError) void query.refetch();
                  void receivedQuery.refetch();
                }}
              />
              {ownerName && (
                <XStack minHeight={48} gap={12} alignItems="center">
                  <Text width={110} fontSize={12} lineHeight={18} color="$operationsTextMutedThemed">
                    {translateUi('Người phụ trách')}
                  </Text>
                  <YStack flex={1} minWidth={0} gap={3}>
                    <Text fontSize={13} lineHeight={20} fontWeight="600">
                      {ownerName}
                    </Text>
                    {ownerRoles && (
                      <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                        {ownerRoles}
                      </Text>
                    )}
                  </YStack>
                </XStack>
              )}
              {received && (
                <XStack minHeight={34} gap={12} alignItems="center">
                  <Text width={110} fontSize={12} lineHeight={18} color="$operationsTextMutedThemed">
                    {received.action === 'claim' ? translateUi('Thời gian nhận') : translateUi('Thời gian giao')}
                  </Text>
                  <Text flex={1} fontSize={12} lineHeight={16}>
                    {formatStayTime(received.occurredAt, timeZone)}
                  </Text>
                </XStack>
              )}
            </FormPanel>
          )}
          <FormPanel padding={16} gap={12}>
            <Text fontSize={16} lineHeight={26} fontWeight="700">
              {translateUi('Tiến trình xử lý')}
            </Text>
            <QueryFeedback
              pending={activity.isPending}
              error={activity.error}
              failed={translateUi('Chưa tải được lịch sử xử lý.')}
              empty={activity.isSuccess && !activity.data.items.length}
              loaded={!!activity.data}
              onRetry={() => void activity.refetch()}
            />
            <QueryFeedback
              pending={activityActors.some((query) => query.isLoading)}
              error={activityActors.find((query) => query.error)?.error}
              loaded={activityActors.every((query) => !query.isError || !!query.data)}
              onRetry={() => {
                if (hasPermission(access, 'staff.account.read'))
                  for (const query of activityActors) if (query.isError) void query.refetch();
              }}
            />
            <YStack>
              {activity.data?.items.map((item, index) => {
                const actorName = item.actorStaffId ? actorNames.get(item.actorStaffId) : undefined;
                const staffName = (staffId: string | null | undefined) =>
                  staffId
                    ? (actorNames.get(staffId) ?? (staffId === actorId ? translateUi('Bạn') : undefined))
                    : undefined;
                const recipientName = staffName(recipient(item));
                const fromName = staffName(item.details.fromStaffId);
                const trigger = taskReleaseTrigger(item);
                const reason = taskHandoverReason(item);
                const routingReason = taskRoutingTimelineReason(item);
                const title =
                  item.action === 'created' && item.actorReservationId
                    ? translateUi('Khởi tạo · Khách gửi yêu cầu')
                    : item.action === 'created' && actorName
                      ? translateUi('Khởi tạo · {0}', actorName)
                      : item.action === 'assign' && actorName && recipientName
                        ? translateUi('{0} giao cho {1}', actorName, recipientName)
                        : item.action === 'reassign' && actorName && fromName && recipientName
                          ? translateUi('{0} chuyển việc từ {1} sang {2}', actorName, fromName, recipientName)
                          : trigger === 'self' && fromName
                            ? translateUi('{0} trả việc', fromName)
                            : trigger === 'dispatcher' && actorName && fromName
                              ? translateUi('{0} thu hồi việc của {1}', actorName, fromName)
                              : trigger === 'shift_ending' && fromName
                                ? translateUi('{0} trả việc khi hết ca', fromName)
                                : trigger === 'shift_ended' && fromName
                                  ? translateUi('Hết ca · việc của {0} tự trả về', fromName)
                                  : item.action === 'claim' && actorName
                                    ? translateUi('Nhận · {0} tiếp nhận', actorName)
                                    : item.action === 'complete' && actorName
                                      ? translateUi('Hoàn thành · {0}', actorName)
                                      : translateMessage(taskActivityLabel(item));
                return (
                  <XStack key={item.id} gap={12} minHeight={64}>
                    <YStack width={16} flexShrink={0} alignItems="center" paddingTop={4}>
                      <YStack width={12} height={12} borderRadius={6} backgroundColor="$operationsTimelineAccent" />
                      {(index < activity.data.items.length - 1 || awaitingCompletion) && (
                        <YStack width={2} flex={1} backgroundColor="$operationsTimelineConnectorThemed" />
                      )}
                    </YStack>
                    <YStack flex={1} minWidth={0} gap={3} paddingBottom={7}>
                      <Text variant="caption" fontWeight="700">
                        {title}
                      </Text>
                      {/* Every step retains its date, actor and handover details. */}
                      <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                        {formatStayTime(item.occurredAt, timeZone)}
                      </Text>
                      {routingReason && <Text variant="caption">{translateMessage(routingReason)}</Text>}
                      {item.details.note && (
                        <Text variant="caption">{translateUi('Ghi chú: {0}', item.details.note)}</Text>
                      )}
                      {reason && <Text variant="caption">{translateUi('Lý do: {0}', reason)}</Text>}
                    </YStack>
                  </XStack>
                );
              })}
              {activity.isSuccess && awaitingCompletion && (
                <XStack gap={12} minHeight={46}>
                  <YStack width={16} flexShrink={0} paddingTop={4} alignItems="center">
                    <YStack width={12} height={12} borderRadius={6} borderWidth={2} borderColor="$muted" />
                  </YStack>
                  <YStack flex={1} minWidth={0} gap={3}>
                    <Text variant="caption" fontWeight="700">
                      {translateUi('Hoàn thành')}
                    </Text>
                    <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                      {translateUi('Chưa hoàn thành')}
                    </Text>
                  </YStack>
                </XStack>
              )}
            </YStack>
          </FormPanel>
          <OperationError error={claim.error ?? assign.error ?? handoverError} />
          {(claim.error || assign.error || handoverError) && (
            <Button
              intent="ghost"
              disabled={busy}
              onPress={() => {
                void task.refetch();
                void attachments.refetch();
                claim.reset();
                assign.reset();
                reassign.reset();
                release.reset();
                close.reset();
              }}
            >
              {translateUi('Tải lại công việc')}
            </Button>
          )}
          {canClaim && (
            <ContentDialogActions>
              <Button disabled={busy} onPress={() => claim.mutate(id)}>
                {translateUi('Nhận việc')}
              </Button>
            </ContentDialogActions>
          )}
          {canAssign && (
            <TaskAssignment
              key={`${d.sessionScope}:${d.accommodationId}:${id}`}
              dependencies={d}
              taskId={id}
              canReadStaff={hasPermission(access, 'staff.account.read')}
              busy={busy}
              mode={{
                kind: 'assign',
                onAssign: async (staffId) => {
                  try {
                    return await assign.mutateAsync({ id, staffId });
                  } catch (error) {
                    void task.refetch();
                    throw error;
                  }
                },
              }}
            />
          )}
          {(canReassign || canRelease) && (
            <TaskAssignment
              key={`${d.sessionScope}:${d.accommodationId}:${id}:${task.data.ownerStaffId}`}
              dependencies={d}
              taskId={id}
              canReadStaff={hasPermission(access, 'staff.account.read')}
              busy={busy}
              mode={{
                kind: 'handover',
                onReassign: canReassign
                  ? async (staffId, reason) => {
                      try {
                        return await reassign.mutateAsync({ id, staffId, reason });
                      } catch (error) {
                        void task.refetch();
                        throw error;
                      }
                    }
                  : null,
                onRelease: canRelease
                  ? async (reason) => {
                      try {
                        return await release.mutateAsync({ id, reason });
                      } catch (error) {
                        void task.refetch();
                        throw error;
                      }
                    }
                  : null,
              }}
            />
          )}
          {canClose && (
            <TaskClose
              key={`${d.sessionScope}:${d.accommodationId}:${id}:close`}
              busy={busy}
              onClose={async (reason) => {
                try {
                  return await close.mutateAsync({ id, reason });
                } catch (error) {
                  void task.refetch();
                  throw error;
                }
              }}
            />
          )}
          {canReadChat && (
            <YStack gap="$sm">
              <Button intent="outline" aria-expanded={chat.open} onPress={chat.show}>
                {translateUi('Trao đổi với khách')}
              </Button>
            </YStack>
          )}
          <FormPanel padding={16} gap={8}>
            <Text fontSize={16} lineHeight={26} fontWeight="700">
              {translateUi('Bằng chứng hoàn thành')}
            </Text>
            {attachments.data?.some((item) => item.purpose === 'evidence') ? (
              <TaskAttachments
                renderError={(error) => <OperationError error={error} />}
                items={attachments.data.filter((item) => item.purpose === 'evidence')}
                client={d.client}
                accommodationId={d.accommodationId}
                taskId={id}
              />
            ) : (
              <Text muted>{translateUi('Chưa có tệp để hiển thị.')}</Text>
            )}
          </FormPanel>
        </>
      )}
    </YStack>
  );
}
