import { useState } from 'react';
import { assistantRecordPermissions, type AssistantSource } from '@repo/entities/assistant';
import type { Accommodation } from '@repo/entities/property';
import { OwnerAssistantPage } from '@/pages/owner-assistant';
import { GuestProfileDrawer } from '@/pages/hotel-guests';
import { AuditDetailDrawer } from '@/pages/hotel-audit';
import { BookingDetailDrawer } from '@/widgets/booking-detail';
import { EinvoiceDetail } from '@/widgets/einvoice-panel';
import { InventoryDocumentDetail } from '@/widgets/inventory-document-panel';
import { AssistantRecordDrawer } from '@/widgets/assistant-record';
import type { ConsoleRuntime } from '../providers/runtime';

/** Chat stays mounted. Only allowlisted individual records can open a drawer. */
export function OwnerAssistantWorkspace({
  runtime,
  sessionScope,
  accommodation,
  can,
}: {
  runtime: ConsoleRuntime;
  sessionScope: string;
  accommodation: Accommodation;
  can: (permission: string) => boolean;
}) {
  const [source, setSource] = useState<AssistantSource | null>(null);
  const d = { client: runtime.client, sessionScope, accommodationId: accommodation.id };
  const open = (next: AssistantSource) => {
    const permission = assistantRecordPermissions[next.type];
    if (next.accommodationId !== accommodation.id || !permission || !can(permission))
      throw new Error('Source unavailable');
    setSource(next);
  };
  const close = () => setSource(null);
  const visible = source && can(assistantRecordPermissions[source.type] ?? '') ? source : null;
  return (
    <>
      <OwnerAssistantPage
        {...d}
        streamClient={runtime.streamClient}
        timeZone={accommodation.timeZone}
        hotelName={accommodation.name}
        onOpenSource={open}
      />
      {visible?.type === 'BOOKING' ? (
        <BookingDetailDrawer {...d} bookingId={visible.id} timeZone={accommodation.timeZone} onClose={close} />
      ) : visible?.type === 'GUEST' ? (
        <GuestProfileDrawer
          {...d}
          guestId={visible.id}
          timeZone={accommodation.timeZone}
          canReadBookings={can('booking.booking.read')}
          onOpenBooking={(id) => open({ type: 'BOOKING', id, accommodationId: accommodation.id })}
          onClose={close}
        />
      ) : visible?.type === 'AUDIT_EVENT' ? (
        <AuditDetailDrawer
          {...d}
          eventId={visible.id}
          timeZone={accommodation.timeZone}
          filters={{ from: new Date(Date.now() - 7 * 86400000).toISOString(), to: new Date().toISOString() }}
          onSelect={(id) => open({ type: 'AUDIT_EVENT', id, accommodationId: accommodation.id })}
          onClose={close}
        />
      ) : visible ? (
        <AssistantRecordDrawer
          key={`${visible.type}:${visible.id}`}
          {...d}
          source={visible}
          timeZone={accommodation.timeZone}
          can={can}
          onClose={close}
          renderInvoice={(invoice) => (
            <EinvoiceDetail
              invoice={invoice}
              staffNames={new Map()}
              timeZone={accommodation.timeZone}
              onClose={close}
            />
          )}
          renderDocument={(document, items) => (
            <InventoryDocumentDetail viewing={document} itemById={items} supplierById={new Map()} onClose={close} />
          )}
        />
      ) : null}
    </>
  );
}
