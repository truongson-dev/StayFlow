import { unwrapApiResult } from '@repo/shared/api';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ToastNotice, Button, LoadFailedState, LoadingSkeleton, Stack, Text, XStack, MediaCarousel } from '@di/ui';
import {
  supportAttachmentsQueryOptions,
  supportAttachmentPath,
  downloadSupportAttachment,
} from '@repo/entities/support';
import type { SupportDependencies } from '@repo/features/manage-support-ticket';
import { AttachmentImage } from '../../../widgets/attachment-image';
import { saveNativeSupportFile } from '../../../shared/platform';
import { useMobileText } from '../../../shared/lib';
export function SupportFiles({
  d,
  id,
  messageId,
  baseUrl,
  headers,
  carousel = false,
}: {
  d: SupportDependencies;
  id: string;
  messageId?: string;
  baseUrl: string;
  headers: Record<string, string>;
  carousel?: boolean;
}) {
  const { t, errorText } = useMobileText();
  const query = useQuery(supportAttachmentsQueryOptions(d.client, d.sessionScope, d.accommodationId, id, messageId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  async function save(fileId: string, name: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const blob = unwrapApiResult(await downloadSupportAttachment(d.client, d.accommodationId, id, fileId));
      if (d.getScope() !== d.sessionScope) return;
      await saveNativeSupportFile(blob, name, () => d.getScope() === d.sessionScope);
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  }
  const renderFile = (file: NonNullable<typeof query.data>[number]) => (
    <Stack key={file.id} flex={1} minWidth={0} gap={6}>
      {file.contentType.startsWith('image/') ? (
        <AttachmentImage
          autoLoad
          thumbnail
          name={file.originalFilename}
          source={{
            uri: `${baseUrl}${supportAttachmentPath(d.accommodationId, id)}/${encodeURIComponent(file.id)}/content`,
            headers,
          }}
        />
      ) : (
        <Stack
          padding={10}
          paddingHorizontal="$md"
          borderRadius="$surface"
          backgroundColor="$operationsInfoSurfaceThemed"
          gap={8}
        >
          <Text fontSize={12} fontWeight="600" numberOfLines={2}>
            {file.originalFilename}
          </Text>
          <Button intent="ghost" disabled={busy} onPress={() => void save(file.id, file.originalFilename)}>
            {t('Tải PDF')}
          </Button>
        </Stack>
      )}
    </Stack>
  );
  const images = query.data?.filter((file) => file.contentType.startsWith('image/')) ?? [];
  const documents = query.data?.filter((file) => !file.contentType.startsWith('image/')) ?? [];
  if (query.data?.length === 0) return null;
  return (
    <Stack gap={8}>
      {query.isPending && <LoadingSkeleton rows={1} />}
      {query.isError && (
        <ToastNotice eventKey={query.error} action={{ label: t('Tải lại tệp'), onPress: () => void query.refetch() }}>
          {t('Tải lại tệp')}
        </ToastNotice>
      )}
      {query.isError && !query.data && (
        <LoadFailedState message={t('Chưa tải được tệp đính kèm.')} onRetry={() => void query.refetch()} />
      )}
      {carousel ? (
        <>
          <MediaCarousel
            previousLabel={t('Ảnh trước')}
            nextLabel={t('Ảnh tiếp theo')}
            pageLabel={(index, count) => t('Ảnh {0} / {1}', index, count)}
            items={images.map(renderFile)}
          />
          {documents.map(renderFile)}
        </>
      ) : (
        Array.from({ length: Math.ceil((query.data?.length ?? 0) / 2) }, (_, row) => (
          <XStack key={row} gap={8} alignItems="stretch">
            {query.data?.slice(row * 2, row * 2 + 2).map(renderFile)}
            {query.data?.slice(row * 2, row * 2 + 2).length === 1 && <Stack flex={1} />}
          </XStack>
        ))
      )}
      {Boolean(error) && (
        <ToastNotice tone="error" eventKey={error}>
          {errorText(error)}
        </ToastNotice>
      )}
    </Stack>
  );
}
