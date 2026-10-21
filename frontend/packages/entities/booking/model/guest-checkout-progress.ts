import type { GuestCheckoutStatus } from '../api/guest-checkout-query';

export type GuestCheckoutStepId = 'requested' | 'inspection' | 'charges' | 'key' | 'reception' | 'completed';
export interface GuestCheckoutStep {
  id: GuestCheckoutStepId;
  state: 'complete' | 'current' | 'pending';
  completedAt: string | null;
}

/** Project only recorded milestones; the inspection shows once reception sent the rooms (undecided or skipped has none); charges recorded is not payment, and printing is optional. */
export function guestCheckoutProgressSteps(status: GuestCheckoutStatus): GuestCheckoutStep[] {
  const progress = status.progress;
  if (!progress) return [{ id: 'requested', state: 'complete', completedAt: status.initiatedAt }];
  const rows: { id: GuestCheckoutStepId; completedAt: string | null }[] = [
    { id: 'requested', completedAt: status.initiatedAt },
    ...(progress.inspectionRequired
      ? [{ id: 'inspection' as const, completedAt: progress.inspectionCompletedAt }]
      : []),
    ...(progress.scope === 'BOOKING'
      ? [
          { id: 'charges' as const, completedAt: progress.chargesRecordedAt },
          { id: 'key' as const, completedAt: progress.keyReturnedAt },
        ]
      : [{ id: 'reception' as const, completedAt: progress.finalizedAt }]),
    { id: 'completed', completedAt: progress.finalizedAt },
  ];
  const current = rows.findIndex((row) => !row.completedAt);
  return rows.map((row, index) => ({
    ...row,
    state: row.completedAt ? 'complete' : index === current ? 'current' : 'pending',
  }));
}
