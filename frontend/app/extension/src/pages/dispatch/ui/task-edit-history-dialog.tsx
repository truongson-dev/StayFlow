import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Button, Text, XStack, YStack } from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { taskActivityFeedQueryOptions, taskAttachmentQueryOptions } from '@repo/entities/task';
import { staffNamesQueryOptions } from '@repo/entities/staff';
import type { CreateTaskDependencies } from '@repo/features/create-task';
import { formatStayTime, translateUi, useUiLanguage } from '@/shared/lib';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';
import { TaskAttachments } from '@/widgets/task-attachments';

export function TaskEditHistoryDialog({
  id,
  dependencies: d,
  canReadStaff,
  timeZone,
  onClose,
}: {
  id: string;
  dependencies: CreateTaskDependencies;
  canReadStaff: boolean;
  /** The hotel's zone, in which every edit time reads. */
  timeZone: string;
  onClose: () => void;
}) {
  useUiLanguage();
  const history = useInfiniteQuery(taskActivityFeedQueryOptions(d.client, d.sessionScope, d.accommodationId, id));
  const edits = history.data?.pages.flatMap((page) => page.items).filter((item) => item.action === 'edited') ?? [];
  const events = edits.flatMap((item) => [
    ...(item.details.previousContent !== item.details.content
      ? [{ item, kind: 'content' as const, attachmentId: '' }]
      : []),
    ...(item.details.addedAttachmentIds?.split(',').filter(Boolean) ?? []).map((attachmentId) => ({
      item,
      kind: 'added' as const,
      attachmentId,
    })),
    ...(item.details.removedAttachmentIds?.split(',').filter(Boolean) ?? []).map((attachmentId) => ({
      item,
      kind: 'removed' as const,
      attachmentId,
    })),
  ]);
  const ids = [...new Set(edits.flatMap((item) => (item.actorStaffId ? [item.actorStaffId] : [])))];
  const staff = useQuery({ ...staffNamesQueryOptions(d, ids), enabled: canReadStaff && ids.length > 0 });
  return (
    <ContentDialog title={translateUi('Lịch sử chỉnh sửa')} closeLabel={translateUi('Đóng')} onClose={onClose}>
      <QueryFeedback
        pending={history.isPending}
        error={history.error}
        empty={history.isSuccess && !history.hasNextPage && edits.length === 0}
        loaded={!!history.data}
        onRetry={() => void history.refetch()}
      />
      <YStack role="list">
        {events.map(({ item, kind, attachmentId }, index) => (
          <XStack key={`${item.id}:${kind}:${attachmentId}`} role="listitem" gap={12}>
            <YStack width={8} flexShrink={0} alignItems="center" paddingTop={5}>
              <YStack width={8} height={8} borderRadius={4} backgroundColor="$operationsTimelineAccent" />
              {index < events.length - 1 && (
                <YStack width={1} flex={1} backgroundColor="$operationsTimelineConnectorThemed" />
              )}
            </YStack>
            <YStack flex={1} minWidth={0} gap={8} paddingBottom={20}>
              <Text fontSize={11} muted>
                {formatStayTime(item.occurredAt, timeZone)}
              </Text>
              <Text fontSize={12} fontWeight="600">
                {item.actorStaffId ? (staff.data?.[item.actorStaffId] ?? translateUi('Lễ tân')) : translateUi('Lễ tân')}{' '}
                · {translateUi(kind === 'content' ? 'Đã sửa nội dung' : kind === 'added' ? 'Tệp đã thêm' : 'Tệp đã gỡ')}
              </Text>
              {kind === 'content' && (
                <>
                  <Text fontSize={11} muted>
                    {translateUi('Trước khi sửa')}
                  </Text>
                  <Text fontSize={13}>{item.details.previousContent}</Text>
                  <Text fontSize={11} muted>
                    {translateUi('Sau khi sửa')}
                  </Text>
                  <Text fontSize={13}>{item.details.content}</Text>
                </>
              )}
              {kind !== 'content' && (
                <EditFile attachmentId={attachmentId} removed={kind === 'removed'} taskId={id} dependencies={d} />
              )}
            </YStack>
          </XStack>
        ))}
      </YStack>
      {history.hasNextPage && (
        <Button intent="ghost" disabled={history.isFetchingNextPage} onPress={() => void history.fetchNextPage()}>
          {translateUi('Xem thêm')}
        </Button>
      )}
    </ContentDialog>
  );
}
function EditFile({
  attachmentId,
  removed,
  taskId,
  dependencies: d,
}: {
  attachmentId: string;
  removed: boolean;
  taskId: string;
  dependencies: CreateTaskDependencies;
}) {
  const file = useQuery(taskAttachmentQueryOptions(d.client, d.sessionScope, d.accommodationId, taskId, attachmentId));
  return (
    <YStack gap={8}>
      <QueryFeedback
        pending={file.isPending}
        error={file.error}
        loaded={!!file.data}
        onRetry={() => void file.refetch()}
      />
      {file.data &&
        (removed ? (
          <Text variant="caption" muted>
            {translateUi('Đã gỡ: {0}', file.data.filename ?? translateUi('Tệp đính kèm'))}
          </Text>
        ) : (
          <TaskAttachments
            items={[file.data]}
            client={d.client}
            accommodationId={d.accommodationId}
            taskId={taskId}
            renderError={(error) => <OperationError error={error} />}
          />
        ))}
    </YStack>
  );
}
