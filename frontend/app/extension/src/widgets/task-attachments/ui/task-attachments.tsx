import { formatUiNumber, translateUi, useUiLanguage } from '@/shared/lib';
import { useEffect, useRef, useState } from 'react';
import { AttachmentTile, Button, XStack, YStack } from '@di/ui';
import { MediaViewer } from '@di/ui/media-viewer.web';
import type { TaskAttachment } from '@repo/entities/task';
import { downloadAttachment } from '@repo/features/download-attachment';
import type { HttpClient } from '@repo/shared/api';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { useAttachmentThumbnail } from '../model/use-attachment-thumbnail';
import type { ReactNode } from 'react';

function MediaTile({
  item,
  client,
  accommodationId,
  taskId,
  pending,
  onOpen,
  compact = false,
}: {
  item: TaskAttachment;
  client: HttpClient;
  accommodationId: string;
  taskId: string;
  pending: boolean;
  onOpen: () => void;
  compact?: boolean;
}) {
  const thumbnail = useAttachmentThumbnail(client, accommodationId, taskId, item);
  const kind = item.mediaType.startsWith('video/') ? 'video' : 'image';
  const size =
    item.sizeBytes >= 1024 * 1024
      ? `${formatUiNumber(item.sizeBytes / (1024 * 1024), 1)} MB`
      : `${formatUiNumber(Math.max(1, Math.ceil(item.sizeBytes / 1024)))} KiB`;
  return (
    <AttachmentTile
      appearance={compact ? 'thumbnail' : 'card'}
      name={item.filename ?? translateUi('Tệp đính kèm')}
      kind={kind}
      thumbnail={thumbnail}
      detail={
        compact && item.purpose === 'evidence'
          ? translateUi('Bằng chứng hoàn thành · {0}', size)
          : translateUi(kind === 'video' ? 'Video · {0}' : 'Ảnh · {0}', size)
      }
      loading={pending}
      actionLabel={pending ? translateUi('Đang tải…') : translateUi('Xem tệp')}
      onOpen={onOpen}
    />
  );
}

export function TaskAttachments({
  items,
  client,
  accommodationId,
  taskId,
  renderError,
  compact = false,
}: {
  renderError: (error: unknown) => ReactNode;
  items: TaskAttachment[];
  compact?: boolean;
  client: HttpClient;
  accommodationId: string;
  taskId: string;
}) {
  useUiLanguage();
  const [galleryOpen, setGalleryOpen] = useState(false);
  const columns = compact ? 3 : 2;
  const visibleItems = items.slice(0, compact ? 3 : 4);
  const request = useRef<AbortController | null>(null);
  const objectUrl = useRef<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; item: TaskAttachment } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(
    () => () => {
      request.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );
  function closePreview() {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
    setPreview(null);
  }
  async function open(item: TaskAttachment) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPending(item.id);
    setError(null);
    closePreview();
    try {
      const blob = await downloadAttachment(
        { client, accommodationId },
        { kind: 'task', taskId, attachmentId: item.id },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      objectUrl.current = url;
      setPreview({ url, item });
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause);
    } finally {
      if (!controller.signal.aborted) setPending(null);
    }
  }
  return (
    <YStack gap="$sm">
      {renderError(error)}
      {Array.from({ length: Math.ceil(visibleItems.length / columns) }, (_, row) => (
        <XStack key={row} gap={8} alignItems="stretch">
          {visibleItems.slice(row * columns, row * columns + columns).map((item) => (
            <MediaTile
              key={item.id}
              item={item}
              client={client}
              accommodationId={accommodationId}
              taskId={taskId}
              pending={pending === item.id}
              compact={compact}
              onOpen={() => void open(item)}
            />
          ))}
          {Array.from(
            { length: Math.max(0, columns - visibleItems.slice(row * columns, row * columns + columns).length) },
            (_, index) => (
              <YStack key={index} flex={1} minWidth={0} />
            ),
          )}
        </XStack>
      ))}
      {(compact ? items.length > 0 : items.length > 4) && (
        <Button
          intent={compact ? 'link' : 'ghost'}
          alignSelf={compact ? 'flex-end' : 'stretch'}
          onPress={() => setGalleryOpen(true)}
        >
          {translateUi('Xem tất cả ({0})', items.length)}
        </Button>
      )}
      {galleryOpen && !preview && (
        <ContentDialog
          title={translateUi('Ảnh & video')}
          closeLabel={translateUi('Đóng')}
          onClose={() => setGalleryOpen(false)}
          fixedHeader
        >
          {items.map((item) => (
            <MediaTile
              key={item.id}
              item={item}
              client={client}
              accommodationId={accommodationId}
              taskId={taskId}
              pending={pending === item.id}
              onOpen={() => void open(item)}
            />
          ))}
        </ContentDialog>
      )}
      {preview && (
        <MediaViewer
          name={preview.item.filename ?? translateUi('Tệp đính kèm')}
          url={preview.url}
          kind={preview.item.mediaType.startsWith('video/') ? 'video' : 'image'}
          closeLabel={translateUi('Đóng tệp')}
          downloadLabel={translateUi('Tải tệp')}
          zoomInLabel={translateUi('Phóng to ảnh')}
          zoomOutLabel={translateUi('Thu nhỏ ảnh')}
          onClose={closePreview}
        />
      )}
    </YStack>
  );
}
