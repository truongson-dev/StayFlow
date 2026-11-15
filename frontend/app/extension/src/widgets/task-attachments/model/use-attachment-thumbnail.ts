import { useEffect, useState } from 'react';
import type { TaskAttachment } from '@repo/entities/task';
import { downloadAttachment } from '@repo/features/download-attachment';
import type { HttpClient } from '@repo/shared/api';

/** Only visible image tiles fetch bytes. Videos remain on-demand; BE has no thumbnail endpoint. */
export function useAttachmentThumbnail(
  client: HttpClient,
  accommodationId: string,
  taskId: string,
  item: TaskAttachment,
) {
  const [url, setUrl] = useState<string>();
  const image = item.mediaType.startsWith('image/');
  useEffect(() => {
    if (!image) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setUrl(undefined);
    void downloadAttachment(
      { client, accommodationId },
      { kind: 'task', taskId, attachmentId: item.id },
      controller.signal,
    )
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        /* Keep the media placeholder; opening the file reports errors with retry. */
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [client, accommodationId, taskId, item.id, image]);
  return url;
}
