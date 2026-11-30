import { useCallback } from 'react';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { downloadSupportAttachment, type SupportAttachment } from '@repo/entities/support';
import { ConversationMedia } from '@/shared/ui';

export function TicketImage({
  client,
  hotel,
  ticket,
  file,
}: {
  client: HttpClient;
  hotel: string | null;
  ticket: string;
  file: SupportAttachment;
}) {
  const load = useCallback(
    async (signal: AbortSignal) =>
      unwrapApiResult(await downloadSupportAttachment(client, hotel, ticket, file.id, signal)),
    [client, hotel, ticket, file.id],
  );
  return (
    <ConversationMedia
      appearance="conversation"
      load={load}
      name={file.originalFilename}
      mediaType={file.contentType}
      sizeBytes={file.sizeBytes}
    />
  );
}
