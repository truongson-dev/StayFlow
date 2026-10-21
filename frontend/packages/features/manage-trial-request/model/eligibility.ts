import type { TrialRequest, TrialRequestStatus } from '@repo/entities/trial-request';

/** Board moves use the same actor/ownership checks as the existing menu. */
export function trialRequestTransition(actor: TrialRequestActor, request: Request, target: TrialRequestStatus) {
  if (target === 'CLAIMED' && canClaimTrialRequest(actor, request)) return 'claim';
  if (target === 'COMPLETED' && canCompleteTrialRequest(actor, request)) return 'complete';
  if (target === 'CANCELLED' && canCancelTrialRequest(actor, request)) return 'cancel';
  if (target === 'OPEN' && canReleaseTrialRequest(actor, request)) return 'release';
  return null;
}

export interface TrialRequestActor {
  type: string;
  id: string;
  permissionCodes: readonly string[];
}
type Request = Pick<TrialRequest, 'status' | 'claimedByAgencyId' | 'canHandle'>;

/** Mirrors TrialRequestPolicy.requireHandler; the backend remains authoritative. */
function isHandler(actor: TrialRequestActor, request: Request) {
  return (
    actor.type === 'ADMIN' || (actor.type === 'AGENCY' && (request.canHandle ?? request.claimedByAgencyId === actor.id))
  );
}
export function canClaimTrialRequest(actor: TrialRequestActor, request: Request) {
  return actor.type === 'AGENCY' && request.status === 'OPEN' && actor.permissionCodes.includes('admin.trial.claim');
}
export function canCompleteTrialRequest(actor: TrialRequestActor, request: Request) {
  return (
    request.status === 'CLAIMED' && actor.permissionCodes.includes('admin.trial.status') && isHandler(actor, request)
  );
}
export function canCancelTrialRequest(actor: TrialRequestActor, request: Request) {
  if (!actor.permissionCodes.includes('admin.trial.status')) return false;
  return request.status === 'OPEN' ? actor.type === 'ADMIN' : request.status === 'CLAIMED' && isHandler(actor, request);
}
export function canReleaseTrialRequest(actor: TrialRequestActor, request: Request) {
  return actor.type === 'ADMIN' && request.status === 'CLAIMED' && actor.permissionCodes.includes('admin.trial.status');
}
