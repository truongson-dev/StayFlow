import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  agencyConversationMutationOptions,
  type AgencyConversationDependencies,
  type AgencyMessageInput,
} from '@repo/features/manage-agency-conversation';
import { validateMessageFiles } from '@repo/entities/conversation';
import { consoleFiles } from '@/shared/platform';

export function useAgencyComposer(d: AgencyConversationDependencies, membershipId: string) {
  const key = useMemo(
    () => ['agency-conversation-draft', d.sessionScope, membershipId],
    [d.sessionScope, membershipId],
  );
  const empty = (): AgencyMessageInput => ({
    body: '',
    files: [],
    mentionedMembershipIds: [],
    clientMessageId: crypto.randomUUID(),
  });
  const [draft, setDraft] = useState(() => d.queryClient.getQueryData<AgencyMessageInput>(key) ?? empty());
  const current = useRef(draft);
  const mounted = useRef(true);
  const locked = useRef(false);
  const [fileError, setFileError] = useState(false);
  const action = useMutation(agencyConversationMutationOptions(d).send);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!draft.body && !draft.files.length && !action.isPending) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [draft.body, draft.files.length, action.isPending]);
  const update = (values: Partial<AgencyMessageInput>) => {
    if (locked.current || d.getScope() !== d.sessionScope) return;
    const next = { ...current.current, ...values, clientMessageId: crypto.randomUUID() };
    current.current = next;
    setDraft(next);
    d.queryClient.setQueryData(key, next);
    action.reset();
    setFileError(false);
  };
  const pick = (files: FileList | null) => {
    if (!files?.length) return;
    const next = [...draft.files, ...consoleFiles(files)];
    try {
      validateMessageFiles(next);
      update({ files: next });
    } catch {
      setFileError(true);
    }
  };
  const send = async () => {
    if (locked.current) return;
    locked.current = true;
    const submitted = current.current;
    try {
      await action.mutateAsync(submitted);
      if (d.queryClient.getQueryData<AgencyMessageInput>(key)?.clientMessageId === submitted.clientMessageId)
        d.queryClient.removeQueries({ queryKey: key, exact: true });
      if (mounted.current && current.current.clientMessageId === submitted.clientMessageId) {
        const next = empty();
        current.current = next;
        setDraft(next);
      }
    } catch {
      /* Keep the same retry key and media in memory after an uncertain response. */
    } finally {
      locked.current = false;
    }
  };
  return { draft, update, pick, send, busy: action.isPending, error: action.error, fileError };
}
