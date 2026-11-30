import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import type { FileInput } from '@repo/shared/platform';
import type { Message } from '@repo/shared/i18n';
import { createSupportSubmission, validateSupportFiles } from '@repo/features/manage-support-ticket';
import { consoleMultipart, consoleFiles } from '@/shared/platform';
import { requestError } from '@/shared/lib';
export function useSupportComposer(
  client: HttpClient,
  sessionScope: string,
  getScope: () => string | null,
  accommodationId: string | null,
  ticketId: string,
  internal = false,
) {
  const queryClient = useQueryClient();
  const submission = useMemo(
    () =>
      createSupportSubmission({
        client,
        queryClient,
        sessionScope,
        getScope,
        accommodationId,
        multipart: consoleMultipart,
        internal,
      }),
    [client, queryClient, sessionScope, getScope, accommodationId, internal],
  );
  // Session-scoped, in-memory cache preserves drafts across browser Back; never persist contact/message data to disk.
  const draftKey = useMemo(
    () => ['support-draft', sessionScope, accommodationId, ticketId, internal ? 'internal' : 'public'],
    [sessionScope, accommodationId, ticketId, internal],
  );
  const savedDraft = queryClient.getQueryData<{ content: string; files: FileInput[] }>(draftKey);
  const [draft, setDraft] = useState(savedDraft?.content ?? '');
  const [files, setFiles] = useState<FileInput[]>(savedDraft?.files ?? []);
  useEffect(() => {
    if (draft || files.length) queryClient.setQueryData(draftKey, { content: draft, files });
    else queryClient.removeQueries({ queryKey: draftKey, exact: true });
  }, [draft, files, draftKey, queryClient]);
  const discard = useCallback(() => {
    queryClient.removeQueries({ queryKey: draftKey, exact: true });
    setDraft('');
    setFiles([]);
  }, [draftKey, queryClient]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Message | null>(null);
  function pick(picked: FileList | null) {
    try {
      const next = [...files, ...consoleFiles(picked)];
      validateSupportFiles(next);
      setFiles(next);
      setError(null);
    } catch (e) {
      // File rules arrive as the feature's translatable `detail`.
      setError(requestError(e));
    }
  }
  async function send() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await submission.submit({ ticketId, content: draft, files });
      setDraft('');
      setFiles([]);
    } catch (e) {
      setError(requestError(e));
    } finally {
      setBusy(false);
    }
  }
  return {
    draft,
    setDraft,
    files,
    pick,
    remove: (index: number) => setFiles(files.filter((_, i) => i !== index)),
    busy,
    error,
    send,
    saved: submission.saved,
    discard,
  };
}
