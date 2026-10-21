import { useEffect, useState } from 'react';
import { mutationOptions, useMutation, useQuery, type QueryClient } from '@tanstack/react-query';
import { guestIdentityQueryOptions, guestKeys, guestPath, identitySchema, type Identity } from '@repo/entities/guest';
import { bookingKeys } from '@repo/entities/booking';
import { reservationKeys } from '@repo/entities/reservation';
import { runAbortable } from '@repo/shared/lib';
import { personDraftFromIdentity, personPayload, type PersonDraft } from '@repo/entities/checkin-group';
import { apiErrorCode, unwrapApiResult, type HttpClient } from '@repo/shared/api';

export interface CorrectGuestIdentityDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** Every projection that shows a guest's name or document is refreshed; the private identity read only when asked. */
function refreshGuestProjections(d: CorrectGuestIdentityDependencies, options: { identity: boolean }) {
  return Promise.all([
    d.queryClient.invalidateQueries({
      queryKey: guestKeys.all(d.sessionScope, d.accommodationId),
      predicate: (q) => options.identity || q.queryKey[3] !== 'identity',
    }),
    d.queryClient.invalidateQueries({ queryKey: reservationKeys.scope(d.sessionScope, d.accommodationId) }),
    d.queryClient.invalidateQueries({ queryKey: bookingKeys.all(d.sessionScope, d.accommodationId) }),
  ]);
}

export function correctGuestIdentityMutationOptions(d: CorrectGuestIdentityDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async ({ identityId, draft, reason }: { identityId: string; draft: PersonDraft; reason: string }) => {
      const { fullName, dateOfBirth, gender, nationality, documentType, documentNumber, phone, address } =
        personPayload(draft);
      return unwrapApiResult(
        await runAbortable(
          (signal) =>
            d.client.request(
              guestPath(d.accommodationId, `/identities/${encodeURIComponent(identityId)}/correction`),
              identitySchema,
              {
                method: 'PUT',
                cache: 'no-store',
                signal,
                json: {
                  person: { fullName, dateOfBirth, gender, nationality, documentType, documentNumber, phone, address },
                  reason: reason.trim(),
                },
              },
            ),
          { timeoutMs: 15000 },
        ),
      );
    },
    onSuccess: () => {
      // Linked profile names and admitted-person projections must refresh immediately after correction.
      void refreshGuestProjections(d, { identity: false });
    },
  });
}

/**
 * The guest's own request to erase their personal data (`DELETE /identities/{id}/sensitive`). The server decides how:
 * data of a booking still open is overwritten, otherwise it is deleted. Either way the private identity read is
 * refreshed so the dialog shows what is left.
 */
export function eraseGuestIdentityMutationOptions(d: CorrectGuestIdentityDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async ({ identityId }: { identityId: string }) =>
      unwrapApiResult(
        await runAbortable(
          (signal) =>
            d.client.requestVoid(
              guestPath(d.accommodationId, `/identities/${encodeURIComponent(identityId)}/sensitive`),
              {
                method: 'DELETE',
                cache: 'no-store',
                signal,
              },
            ),
          { timeoutMs: 15000 },
        ),
      ),
    onSuccess: () => refreshGuestProjections(d, { identity: true }),
  });
}

/** Both desk UIs share one in-memory read/edit lifecycle. Unmount cancels and removes private query data. */
export function useGuestIdentityCorrection(d: CorrectGuestIdentityDependencies, identityId: string) {
  const query = useQuery(guestIdentityQueryOptions(d.client, d.sessionScope, d.accommodationId, identityId));
  const save = useMutation(correctGuestIdentityMutationOptions(d));
  const erase = useMutation(eraseGuestIdentityMutationOptions(d));
  const [confirmingErase, setConfirmingErase] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PersonDraft | null>(null);
  const [reason, setReason] = useState('');
  const [saved, setSaved] = useState(false);
  const key = guestKeys.identity(d.sessionScope, d.accommodationId, identityId);
  useEffect(
    () => () => {
      void d.queryClient.cancelQueries({
        queryKey: guestKeys.identity(d.sessionScope, d.accommodationId, identityId),
        exact: true,
      });
      d.queryClient.removeQueries({
        queryKey: guestKeys.identity(d.sessionScope, d.accommodationId, identityId),
        exact: true,
      });
    },
    [d.queryClient, d.sessionScope, d.accommodationId, identityId],
  );
  const anonymised = !!query.data?.anonymised || apiErrorCode(save.error) === 'GUEST_IDENTITY_ANONYMISED';
  const purged =
    query.data?.purged ||
    apiErrorCode(query.error) === 'GUEST_IDENTITY_PURGED' ||
    apiErrorCode(save.error) === 'GUEST_IDENTITY_PURGED';
  /** The person's data is still there to read: neither deleted by retention nor overwritten at their request. */
  const writable = !!query.data?.person && !purged && !anonymised && !query.isError;
  const startEdit = () => {
    if (!writable || !query.data) return;
    setDraft(personDraftFromIdentity(query.data));
    setReason('');
    save.reset();
    setEditing(true);
  };
  const cancelEdit = () => {
    setEditing(false);
    setDraft(null);
    setReason('');
    save.reset();
  };
  const startErase = () => {
    if (!writable) return;
    erase.reset();
    setConfirmingErase(true);
  };
  const cancelErase = () => {
    erase.reset();
    setConfirmingErase(false);
  };
  const confirmErase = () => {
    erase.mutate(
      { identityId },
      {
        onSuccess: () => {
          setEditing(false);
          setDraft(null);
          setReason('');
          setSaved(false);
          setConfirmingErase(false);
        },
      },
    );
  };
  const submit = () => {
    if (!draft) return;
    save.mutate(
      { identityId, draft, reason },
      {
        onError: (error) => {
          // The guest's erasure request landed elsewhere meanwhile: show what is stored now.
          if (apiErrorCode(error) === 'GUEST_IDENTITY_ANONYMISED') void query.refetch();
          if (apiErrorCode(error) === 'GUEST_IDENTITY_PURGED') {
            if (query.data) d.queryClient.setQueryData(key, { ...query.data, person: null, purged: true });
            setDraft(null);
            setReason('');
            setEditing(false);
          }
        },
        onSuccess: (updated: Identity) => {
          // Updating the existing in-memory query does not issue a second audited GET.
          d.queryClient.setQueryData(key, updated);
          setSaved(true);
          cancelEdit();
        },
      },
    );
  };
  return {
    query,
    save,
    erase,
    purged,
    anonymised,
    writable,
    confirmingErase,
    startErase,
    cancelErase,
    confirmErase,
    editing,
    draft,
    setDraft,
    reason,
    setReason,
    saved,
    startEdit,
    cancelEdit,
    submit,
  };
}

export { correctionFields, correctionFieldErrors, type CorrectionField } from './model/field-errors';
export { identityCorrectionControls } from './model/identity-correction-controls';

export { identityDocumentRows } from './model/identity-document-rows';
