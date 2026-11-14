import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AttachmentTile, Button, Text, XStack, YStack, MediaCarousel } from '@di/ui';
import { MediaViewer } from '@di/ui/media-viewer.web';
import {
  supportAttachmentsQueryOptions,
  downloadSupportAttachment,
  type SupportAttachment,
} from '@repo/entities/support';
import type { SupportDependencies } from '@repo/features/manage-support-ticket';
import { unwrapApiResult } from '@repo/shared/api';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';
import { formatUiNumber, translateUi } from '@/shared/lib';

function SupportFile({
  item,
  dependencies: d,
  large = false,
}: {
  item: SupportAttachment;
  dependencies: SupportDependencies;
  large?: boolean;
}) {
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setError(null);
    setUrl(undefined);
    void downloadSupportAttachment(d.client, d.accommodationId, item.ticketId, item.id, controller.signal)
      .then((result) => {
        const blob = unwrapApiResult(result);
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause);
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [d.client, d.accommodationId, d.sessionScope, item.ticketId, item.id, attempt]);
  const image = item.contentType.startsWith('image/');
  return (
    <YStack flex={1} minWidth={0} gap={6}>
      {image ? (
        <XStack>
          <AttachmentTile
            appearance={large ? 'gallery' : 'card'}
            name={item.originalFilename}
            detail={`${formatUiNumber(item.sizeBytes / 1024 / 1024, 1)} MB`}
            kind="image"
            thumbnail={url}
            loading={!url && !error}
            actionLabel={translateUi(error ? 'Thử lại' : 'Xem ảnh')}
            onOpen={() => (error ? setAttempt((value) => value + 1) : setOpen(true))}
          />
        </XStack>
      ) : (
        <YStack padding={12} borderRadius={12} backgroundColor="$operationsInfoSurfaceThemed" gap={8}>
          <Text fontSize={12} fontWeight="600" numberOfLines={2}>
            {item.originalFilename}
          </Text>
          {url ? (
            <a href={url} download={item.originalFilename}>
              <Text color="$operationsAccentThemed" fontSize={12}>
                {translateUi('Tải PDF')}
              </Text>
            </a>
          ) : (
            <Button intent="link" disabled={!error} onPress={() => setAttempt((value) => value + 1)}>
              {translateUi(error ? 'Thử lại' : 'Đang tải…')}
            </Button>
          )}
        </YStack>
      )}
      <OperationError inline error={error} />
      {open && url && (
        <MediaViewer
          name={item.originalFilename}
          url={url}
          kind="image"
          closeLabel={translateUi('Đóng')}
          downloadLabel={translateUi('Tải tệp')}
          zoomInLabel={translateUi('Phóng to ảnh')}
          zoomOutLabel={translateUi('Thu nhỏ ảnh')}
          onClose={() => setOpen(false)}
        />
      )}
    </YStack>
  );
}
export function SupportFiles({
  dependencies: d,
  ticketId,
  messageId,
  carousel = false,
}: {
  dependencies: SupportDependencies;
  ticketId: string;
  messageId?: string;
  carousel?: boolean;
}) {
  const query = useQuery(
    supportAttachmentsQueryOptions(d.client, d.sessionScope, d.accommodationId, ticketId, messageId),
  );
  const images = query.data?.filter((item) => item.contentType.startsWith('image/')) ?? [];
  const documents = query.data?.filter((item) => !item.contentType.startsWith('image/')) ?? [];
  if (carousel)
    return (
      <YStack gap={12}>
        <QueryFeedback
          pending={query.isPending}
          error={query.error}
          loaded={!!query.data}
          onRetry={() => void query.refetch()}
        />
        <MediaCarousel
          previousLabel={translateUi('Ảnh trước')}
          nextLabel={translateUi('Ảnh tiếp theo')}
          pageLabel={(index, count) => translateUi('Ảnh {0} / {1}', index, count)}
          items={images.map((item) => (
            <SupportFile key={item.id} item={item} dependencies={d} large />
          ))}
        />
        {documents.map((item) => (
          <XStack key={item.id}>
            <SupportFile item={item} dependencies={d} />
          </XStack>
        ))}
      </YStack>
    );
  if (query.data?.length === 0) return null;
  return (
    <YStack gap={8}>
      <QueryFeedback
        pending={query.isPending}
        error={query.error}
        loaded={!!query.data}
        onRetry={() => void query.refetch()}
      />
      {Array.from({ length: Math.ceil((query.data?.length ?? 0) / 2) }, (_, row) => (
        <XStack key={row} gap={8} alignItems="stretch">
          {query.data?.slice(row * 2, row * 2 + 2).map((item) => (
            <SupportFile key={item.id} item={item} dependencies={d} />
          ))}
          {query.data?.slice(row * 2, row * 2 + 2).length === 1 && <YStack flex={1} />}
        </XStack>
      ))}
    </YStack>
  );
}
