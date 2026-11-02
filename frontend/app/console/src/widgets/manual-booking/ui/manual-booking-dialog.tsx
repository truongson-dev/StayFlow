import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { CreateBookingForm } from './create-booking-form';
import { DiscardDraftDialog } from './discard-draft-dialog';
import { ManualCheckIn } from './manual-check-in';

/**
 * Console owns manual reception. App-scoped client and permissions are injected by the bookings page. Each form
 * draws its own drawer with its footer actions; this keeps the shared close rule: unsaved input asks first.
 */
export function ManualBookingDialog({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  managedStays,
  can,
  bookingId,
  onClose,
  onCreated,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  /** False in an external PMS hotel, which shows no money at all. */
  managedStays: boolean;
  can: (permission: string) => boolean;
  bookingId?: string;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const dependencies = { client, sessionScope, accommodationId, queryClient };
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    if (!pending) {
      if (dirty) setLeaving(true);
      else onClose();
    }
  };
  const leave = leaving && (
    <DiscardDraftDialog disabled={pending} onKeep={() => setLeaving(false)} onDiscard={onClose} />
  );
  return bookingId ? (
    <ManualCheckIn
      dependencies={dependencies}
      timeZone={timeZone}
      bookingId={bookingId}
      managedStays={managedStays}
      can={can}
      onPending={setPending}
      onDirty={setDirty}
      onClose={close}
    >
      {leave}
    </ManualCheckIn>
  ) : (
    <CreateBookingForm
      dependencies={dependencies}
      timeZone={timeZone}
      can={can}
      onPending={setPending}
      onDirty={setDirty}
      onCreated={onCreated}
      onClose={close}
    >
      {leave}
    </CreateBookingForm>
  );
}
