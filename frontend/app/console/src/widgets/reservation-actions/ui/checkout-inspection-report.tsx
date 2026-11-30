import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AttachmentTile, LoadFailedState, Button, Eye, User, Text, XStack, YStack } from '@di/ui';
import { MediaViewer } from '@di/ui/media-viewer.web';
import {
  taskActivitiesQueryOptions,
  taskAttachmentsQueryOptions,
  taskCompletionNote,
  type TaskAttachment,
} from '@repo/entities/task';
import { staffProfileQueryOptions } from '@repo/entities/staff';
import { downloadAttachment } from '@repo/features/download-attachment';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import type { ReservationActionDependencies } from '../model/types';

/** Raw task evidence, never a damage classifier or a source of prices. */
export function CheckoutInspectionReport({
  deps,
  taskId,
  timeZone,
  canReadStaff,
  onReview,
}: {
  deps: ReservationActionDependencies;
  taskId: string;
  timeZone: string;
  canReadStaff: boolean;
  /** Compact evidence context above the fee decision, using the same task query. */
  onReview?: () => void;
}) {
  const { t, intl } = useConsoleText();
  const activity = useQuery(
    taskActivitiesQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, taskId, { size: 100 }),
  );
  const media = useQuery(taskAttachmentsQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, taskId));
  const completion = activity.data?.items.find((item) => item.action === 'complete');
  const author = useQuery({
    ...staffProfileQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, completion?.actorStaffId ?? ''),
    enabled: canReadStaff && !!completion?.actorStaffId,
  });
  if (activity.isError || media.isError)
    return (
      <LoadFailedState
        message={t('Chưa tải được kết quả kiểm phòng.')}
        onRetry={() => {
          void activity.refetch();
          void media.refetch();
        }}
      />
    );
  const evidence = media.data?.filter((item) => item.purpose === 'evidence') ?? [];
  if (onReview)
    return (
      <XStack gap={10} alignItems="center" padding={10} borderRadius={8} backgroundColor="$subtle">
        {evidence[0] && <InspectionEvidence deps={deps} taskId={taskId} item={evidence[0]} compact />}
        <Text fontSize={12} fontWeight="600" flex={1} minWidth={0} numberOfLines={2}>
          {activity.data ? (taskCompletionNote(activity.data.items) ?? t('Đã kiểm phòng')) : t('Đang tải…')}
        </Text>
        <Button intent="link" onPress={onReview}>
          <Eye size={16} />
          {t('Xem lại kết quả')}
        </Button>
      </XStack>
    );
  return (
    <YStack gap={14}>
      <XStack gap={10} alignItems="center" justifyContent="center">
        <YStack
          width={36}
          height={36}
          borderRadius="$circle"
          backgroundColor="$subtle"
          alignItems="center"
          justifyContent="center"
          flexShrink={0}
        >
          <User size={20} color="$actionTextThemed" />
        </YStack>
        <YStack gap={2}>
          <Text fontSize={14} fontWeight="600">
            {!author.isError && canReadStaff && author.data?.name ? author.data.name : t('Người hoàn thành')}
          </Text>
          <Text muted fontSize={12}>
            {completion ? formatDateTime(completion.occurredAt, intl, timeZone) : t('Đang tải…')}
          </Text>
        </YStack>
      </XStack>
      {activity.data && (
        <YStack backgroundColor="$subtle" padding={12} borderRadius={8}>
          <Text fontSize={14} fontWeight="600">
            {taskCompletionNote(activity.data.items) ?? t('Buồng phòng không ghi chú thêm.')}
          </Text>
        </YStack>
      )}
      {evidence.length > 0 && (
        <YStack gap={10}>
          <Text fontWeight="600">{t('Ảnh & video · {0}', evidence.length)}</Text>
          <XStack gap={12} flexWrap="wrap">
            {evidence.map((item) => (
              <InspectionEvidence key={item.id} deps={deps} taskId={taskId} item={item} />
            ))}
          </XStack>
        </YStack>
      )}
    </YStack>
  );
}

function InspectionEvidence({
  deps,
  taskId,
  item,
  compact = false,
}: {
  deps: ReservationActionDependencies;
  taskId: string;
  item: TaskAttachment;
  compact?: boolean;
}) {
  const { t } = useConsoleText();
  const [url, setUrl] = useState<string>();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const kind = item.mediaType.startsWith('video/') ? 'video' : 'image';
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setFailed(false);
    setUrl(undefined);
    void downloadAttachment(deps, { kind: 'task', taskId, attachmentId: item.id }, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [deps.client, deps.accommodationId, taskId, item.id, attempt]);
  return (
    <YStack width={compact ? 52 : '48%'} maxWidth="100%" flexShrink={0}>
      <AttachmentTile
        appearance={compact ? 'inline' : 'preview'}
        name={item.filename ?? t('Bằng chứng')}
        detail={t('Bằng chứng hoàn thành')}
        kind={kind}
        thumbnail={kind === 'image' ? url : undefined}
        actionLabel={t(failed ? 'Thử lại' : 'Xem tệp')}
        loading={!url && !failed}
        onOpen={() => (failed ? setAttempt(attempt + 1) : setOpen(true))}
      />
      {open && url && (
        <MediaViewer
          name={item.filename ?? t('Bằng chứng')}
          url={url}
          kind={kind}
          closeLabel={t('Đóng')}
          downloadLabel={t('Tải tệp')}
          zoomInLabel={t('Phóng to ảnh')}
          zoomOutLabel={t('Thu nhỏ ảnh')}
          onClose={() => setOpen(false)}
        />
      )}
    </YStack>
  );
}
