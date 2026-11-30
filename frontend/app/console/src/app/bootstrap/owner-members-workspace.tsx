import { useEffect, useState } from 'react';
import { OwnerMembersPage } from '@/pages/owner-members';
import { StaffAccess, type StaffAccessFlows } from '@/widgets/staff-access';
import type { Staff } from '@repo/entities/staff';
import type { Identity } from '@repo/entities/session';
import type { ConsoleRuntime } from '../providers/runtime';
import { createStaffAccessFlows } from '../providers/staff-access-flows';

/** App owns selection, workflow lifetime and the authenticated hotel context. */
export function OwnerMembersWorkspace({
  runtime,
  sessionScope,
  accommodationId,
  ownerId,
  identity,
  can,
}: {
  runtime: ConsoleRuntime;
  sessionScope: string;
  accommodationId: string;
  /** The hotel Owner's account id, to tell whether the one looking is that Owner. */
  ownerId: string;
  identity: Identity;
  can: (permission: string) => boolean;
}) {
  const [staff, setStaff] = useState<Staff>();
  const [flows, setFlows] = useState<StaffAccessFlows | null>(null);
  const canReadAccess = can('authorization.staff_access.read') && can('authorization.permission.read');
  const staffId = canReadAccess ? staff?.id : undefined;
  const actorId = identity.id;
  const actorType = identity.type;
  useEffect(() => {
    if (!staffId) {
      setFlows(null);
      return;
    }
    const current = createStaffAccessFlows({
      client: runtime.client,
      queryClient: runtime.queryClient,
      staffId,
      getContext: () =>
        runtime.getScope() === sessionScope ? { sessionScope, accommodationId, actorId, actorType } : null,
    });
    setFlows(current.flows);
    return () => current.dispose();
  }, [runtime, sessionScope, accommodationId, actorId, actorType, staffId]);
  return (
    <>
      <OwnerMembersPage
        can={can}
        viewerIsOwner={identity.type === 'OWNER' && identity.id === ownerId}
        client={runtime.client}
        sessionScope={sessionScope}
        accommodationId={accommodationId}
        getScope={runtime.getScope}
        onAccess={setStaff}
        actorStaffId={identity.type === 'STAFF' ? identity.id : null}
        actorEmail={identity.type === 'STAFF' ? identity.email : null}
        onSessionRevoked={() => {
          runtime.sessionStore.getState().clear();
          runtime.queryClient.clear();
        }}
      />
      {canReadAccess && staff && (
        <StaffAccess
          key={staff.id}
          client={runtime.client}
          sessionScope={sessionScope}
          accommodationId={accommodationId}
          staff={staff}
          flows={flows}
          onClose={() => setStaff(undefined)}
        />
      )}
    </>
  );
}
