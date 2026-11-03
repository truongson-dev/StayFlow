import { useCallback, useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  MobileSubHeader,
  Button,
  Card,
  History,
  ChevronLeft,
  ChevronRight,
  ScrollView,
  UnderlineChoice,
  Spinner,
  Text,
  Trash2,
  XStack,
  YStack,
} from '@di/ui';
import { ProgressSteps } from '@di/ui/progress-steps.web';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { useElementSize } from '@/shared/platform';
import { guestOrderCollectionQueryOptions, guestOrderOfTask, guestMinimartKeys } from '@repo/entities/guest-minimart';
import {
  isGuestTaskCancellable,
  taskDetailQueryOptions,
  taskTimelineQueryOptions,
  type Task,
} from '@repo/entities/task';
import { channelsQueryOptions, messageHistoryQueryOptions } from '@repo/entities/conversation';
import { cancelTaskMutationOptions } from '@repo/features/cancel-task';
import { seeTaskCompletionMutationOptions } from '@repo/features/see-task-completion';
import { formatTime, useGuestText } from '@/shared/lib';
import { categoryLabel } from './labels';
import { requestProgressSteps } from './request-presentation';
import { RequestChat } from './request-chat';
import { RequestHistory } from './request-history';
import { AttachmentPreview } from './attachment-preview';
import { RequestOrderSummary } from './request-order-summary';
import type {
  DownloadMessageAttachment,
  LoadMessageAttachment,
  SubscribeTaskChannel,
  GuestRequestDependencies,
  RequestChatDraft,
} from './types';

export function RequestDetail({
  dependencies: d,
  taskId,
  reservationId,
  onClose,
  downloadAttachment,
  loadAttachment,
  subscribeChannel,
  active = true,
  initialChatDraft,
  onChatDraftChange,
  onChatPendingChange,
  onVisibilityChange,
  openChatRevision = 0,
  unreadCount = 0,
}: {
  dependencies: GuestRequestDependencies;
  taskId: string;
  reservationId: string;
  onClose: () => void;
  downloadAttachment: DownloadMessageAttachment;
  loadAttachment: LoadMessageAttachment;
  subscribeChannel: SubscribeTaskChannel;
  active?: boolean;
  initialChatDraft?: RequestChatDraft;
  onChatDraftChange?: (draft: RequestChatDraft) => void;
  onChatPendingChange?: (pending: boolean) => void;
  onVisibilityChange?: (channelId: string, visible: boolean, messageIds?: readonly string[]) => void;
  openChatRevision?: number;
  unreadCount?: number;
}) {
  const { t, locale } = useGuestText();
  const detail = useQuery({
    ...taskDetailQueryOptions(d.client, d.sessionScope, d.accommodationId, taskId),
    refetchInterval: 10000,
  });
  const timeline = useQuery({ ...taskTimelineQueryOptions(d, taskId), refetchInterval: 15000 });
  const cancel = useMutation({
    ...cancelTaskMutationOptions(d),
    // Cancelling a delivery request also changes its order and releases reserved shop stock.
    onSettled: () =>
      d.queryClient.invalidateQueries({ queryKey: guestMinimartKeys.scope(d.sessionScope, d.accommodationId) }),
  });
  const { mutate: reportCompletionSeen } = useMutation(seeTaskCompletionMutationOptions(d));
  const [confirm, setConfirm] = useState(false);
  const [tab, setTab] = useState<'progress' | 'chat'>('progress');
  const [chatOpened, setChatOpened] = useState(false);
  useEffect(() => {
    if (openChatRevision) {
      setTab('chat');
      setChatOpened(true);
    }
  }, [openChatRevision]);
  const [chatPending, setChatPending] = useState(false);
  const [reader, setReader] = useState<'history' | null>(null);
  const detailSlot = useElementSize();
  const pendingChanged = useCallback(
    (pending: boolean) => {
      setChatPending(pending);
      onChatPendingChange?.(pending);
    },
    [onChatPendingChange],
  );
  useEffect(() => {
    if (tab === 'chat') setChatOpened(true);
  }, [tab]);
  const task = detail.data;
  // Opening a completed request is the guest seeing it done, also when it completes while the detail is open.
  const completionSeen = active && task?.status === 'completed';
  useEffect(() => {
    if (completionSeen) reportCompletionSeen(taskId);
  }, [completionSeen, taskId, reportCompletionSeen]);
  const orders = useQuery(guestOrderCollectionQueryOptions(d));
  const order = guestOrderOfTask(orders.data, taskId);
  const events = timeline.data?.items.slice().sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)) ?? [];
  return (
    <YStack flex={1} minHeight={0} aria-label={t('Chi tiết yêu cầu')}>
      <YStack paddingHorizontal={8} paddingVertical={4} flexShrink={0}>
        <MobileSubHeader
          presentation="guest"
          headingLevel={1}
          title={task ? t(categoryLabel(task.category)) : t('Chi tiết yêu cầu')}
          backLabel={t('Đóng')}
          busy={chatPending || cancel.isPending}
          onBack={onClose}
          action={
            task && isGuestTaskCancellable(task, reservationId) ? (
              <Button
                intent="danger"
                icon={Trash2}
                iconOnly
                compactIcon
                aria-label={t('Hủy yêu cầu')}
                disabled={cancel.isPending || chatPending}
                onPress={() => setConfirm(true)}
              />
            ) : undefined
          }
        />
      </YStack>
      <YStack paddingHorizontal={8} paddingBottom={4} flexShrink={0}>
        <UnderlineChoice
          label={t('Chi tiết yêu cầu')}
          value={tab}
          onValueChange={setTab}
          options={[
            { value: 'progress', label: t('Chi tiết') },
            { value: 'chat', label: unreadCount > 0 ? t('Trao đổi ({0})', unreadCount) : t('Trao đổi') },
          ]}
        />
      </YStack>
      {active && detail.isError && (
        <ToastNotice
          tone="error"
          eventKey={detail.error}
          action={{ label: t('Thử lại'), onPress: () => void detail.refetch() }}
        >
          {t('Không tải được chi tiết yêu cầu.')}
        </ToastNotice>
      )}
      {!task && (
        <YStack flex={1} minHeight={0} padding={12}>
          {detail.isPending ? (
            <Spinner aria-label={t('Đang tải chi tiết')} />
          ) : (
            <LoadFailedState message={t('Chưa tải được chi tiết yêu cầu.')} onRetry={() => void detail.refetch()} />
          )}
        </YStack>
      )}
      {task && (
        <YStack
          ref={detailSlot.ref as never}
          flex={1}
          minHeight={0}
          display={tab === 'progress' ? 'flex' : 'none'}
          padding={8}
          gap={8}
        >
          <Card flexShrink={0}>
            <Card.Content padding={8} minHeight={0}>
              <RequestProgress status={task.status} />
            </Card.Content>
          </Card>
          <Card flex={order ? 1 : undefined} minHeight={0} flexShrink={0}>
            <Card.Content padding={10} gap={4} flex={order ? 1 : undefined} minHeight={0}>
              <XStack alignItems="center" justifyContent="space-between" gap={8}>
                <Text fontSize={13} lineHeight={18} fontWeight="600" color="$actionTextThemed">
                  {t('Nội dung yêu cầu')}
                </Text>
                <Button
                  intent="ghost"
                  icon={History}
                  aria-label={t('Xem lịch sử xử lý')}
                  onPress={() => setReader('history')}
                >
                  {t('Lịch sử')}
                </Button>
              </XStack>
              <ScrollView
                role="region"
                aria-label={t('Nội dung yêu cầu')}
                maxHeight={order ? undefined : detailSlot.height < 360 ? 64 : Math.min(144, detailSlot.height * 0.3)}
                flex={order ? 1 : undefined}
                minHeight={0}
                flexGrow={order ? 1 : 0}
                flexShrink={order ? 1 : 0}
              >
                {order ? (
                  <RequestOrderSummary order={order} />
                ) : (
                  <Text fontSize={15} lineHeight={22} style={{ overflowWrap: 'anywhere' }}>
                    {task.content}
                  </Text>
                )}
              </ScrollView>
              <Text fontSize={12} lineHeight={16} muted>
                {t('Đã gửi: {0}', formatTime(task.createdAt, locale))}
              </Text>
            </Card.Content>
          </Card>
          <RequestFiles
            dependencies={d}
            taskId={taskId}
            active={active && tab === 'progress'}
            loadAttachment={loadAttachment}
            downloadAttachment={downloadAttachment}
          />
          {active && tab === 'progress' && cancel.isError && (
            <ToastNotice tone="error">
              {t(
                'Chưa hủy được yêu cầu. Nhân viên có thể vừa nhận việc; trạng thái đã được cập nhật, vui lòng kiểm tra lại.',
              )}
            </ToastNotice>
          )}
        </YStack>
      )}
      {(chatOpened || tab === 'chat') && task && (
        <YStack flex={1} minHeight={0} display={tab === 'chat' ? 'flex' : 'none'}>
          <RequestChat
            dependencies={d}
            taskId={taskId}
            taskStatus={task.status}
            downloadAttachment={downloadAttachment}
            loadAttachment={loadAttachment}
            subscribeChannel={subscribeChannel}
            active={active && tab === 'chat'}
            initialChatDraft={initialChatDraft}
            onChatDraftChange={onChatDraftChange}
            onChatPendingChange={pendingChanged}
            onVisibilityChange={onVisibilityChange}
          />
        </YStack>
      )}
      {reader && active && (
        <ContentDialog title={t('Lịch sử xử lý')} closeLabel={t('Đóng')} onClose={() => setReader(null)}>
          <RequestHistory
            events={events}
            loading={timeline.isPending && !timeline.data}
            failed={timeline.isError && !timeline.data}
            retry={() => {
              void timeline.refetch();
            }}
          />
        </ContentDialog>
      )}
      {confirm && active && task && isGuestTaskCancellable(task, reservationId) && (
        <ContentDialog
          title={t('Bạn muốn hủy yêu cầu này?')}
          closeLabel={t('Giữ yêu cầu')}
          closeDisabled={cancel.isPending}
          onClose={() => setConfirm(false)}
        >
          <Button
            intent="danger"
            disabled={cancel.isPending}
            onPress={() =>
              cancel.mutate(taskId, {
                onSuccess: () => setConfirm(false),
                onError: () => {
                  void detail.refetch();
                },
              })
            }
          >
            {cancel.isPending ? t('Đang hủy…') : t('Xác nhận hủy')}
          </Button>
        </ContentDialog>
      )}
    </YStack>
  );
}

/** Public status icons replace numbered steps; cancellation never implies that staff already received the task. */
function RequestProgress({ status }: { status: Task['status'] }) {
  const { t } = useGuestText();
  return (
    <ProgressSteps
      label={t('Tiến độ xử lý')}
      steps={requestProgressSteps(status).map((step) => ({
        ...step,
        label: t(step.label),
        animate: status !== 'completed',
      }))}
    />
  );
}

/** Guest uploads are communication attachments, including the files sent just after request creation. */
function RequestFiles({
  dependencies: d,
  taskId,
  loadAttachment,
  downloadAttachment,
  active,
}: {
  dependencies: GuestRequestDependencies;
  taskId: string;
  loadAttachment: LoadMessageAttachment;
  downloadAttachment: DownloadMessageAttachment;
  active: boolean;
}) {
  const { t } = useGuestText();
  const channels = useQuery({
    ...channelsQueryOptions(d.client, d.sessionScope, d.accommodationId, { taskId }),
    refetchInterval: 15000,
  });
  const channel = channels.data?.items.find((item) => item.taskId === taskId);
  const history = useQuery({
    ...messageHistoryQueryOptions({ ...d, channelId: channel?.id ?? '' }),
    enabled: Boolean(channel),
    refetchInterval: 5000,
  });
  const entries = (history.data ?? []).flatMap((item) =>
    item.attachments.map((attachment) => ({ attachment, message: item })),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const slot = useElementSize();
  const found = selectedId ? entries.findIndex((entry) => entry.attachment.id === selectedId) : 0;
  const index = Math.max(0, found);
  const entry = entries[index];
  const loading = channels.isPending || (Boolean(channel) && history.isPending);
  const failure = channels.error ?? history.error;
  const retry = () => {
    void channels.refetch();
    if (channel) void history.refetch();
  };
  if (!loading && !failure && !entry) return null;
  return (
    <YStack flex={1} minHeight={0} gap={8}>
      {active && failure && (
        <ToastNotice tone="error" eventKey={failure} action={{ label: t('Thử lại'), onPress: retry }}>
          {t('Chưa tải được tệp của yêu cầu.')}
        </ToastNotice>
      )}
      {loading && <Spinner aria-label={t('Đang tải tệp')} />}
      {failure && !entry && <LoadFailedState message={t('Chưa tải được tệp của yêu cầu.')} onRetry={retry} />}
      {entry && channel && (
        <>
          <XStack ref={slot.ref as never} flex={1} minHeight={0} alignItems="center" gap={4}>
            {entries.length > 1 && (
              <Button
                intent="ghost"
                icon={ChevronLeft}
                iconOnly
                aria-label={t('Tệp trước')}
                disabled={index === 0}
                onPress={() => setSelectedId(entries[index - 1]?.attachment.id ?? null)}
              />
            )}
            <YStack flex={1} minWidth={0}>
              <AttachmentPreview
                key={entry.attachment.id}
                channelId={channel.id}
                messageId={entry.message.id}
                attachmentId={entry.attachment.id}
                filename={entry.attachment.originalFilename ?? entry.attachment.mediaType}
                mediaType={entry.attachment.mediaType}
                height={Math.max(48, Math.min(240, slot.height - 8))}
                compact
                active={active}
                loadAttachment={loadAttachment}
                downloadAttachment={downloadAttachment}
              />
            </YStack>
            {entries.length > 1 && (
              <Button
                intent="ghost"
                icon={ChevronRight}
                iconOnly
                aria-label={t('Tệp sau')}
                disabled={index + 1 >= entries.length}
                onPress={() => setSelectedId(entries[index + 1]?.attachment.id ?? null)}
              />
            )}
          </XStack>
          {entries.length > 1 && (
            <Text textAlign="center" fontSize={12} lineHeight={16}>
              {t('Tệp {0}/{1}', index + 1, entries.length)}
            </Text>
          )}
        </>
      )}
    </YStack>
  );
}
