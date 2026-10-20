import type { CheckoutWorkflow } from './booking.schema';

/**
 * What the desk chose about the room inspection of a checkout (never a policy):
 *
 * ```text
 * undecided ─► sent (housekeeping inspects; the fees wait for it)
 *           └► skipped (on to the fees; a sent inspection still open is withdrawn)
 * ```
 *
 * `inspectionRequired` on the wire means the desk sent the rooms; a skipped workflow carries `inspectionSkippedAt`.
 */
export type InspectionChoice = 'undecided' | 'sent' | 'skipped';

export const inspectionChoice = (
  workflow: Pick<CheckoutWorkflow, 'inspectionRequired' | 'inspectionSkippedAt'> | null | undefined,
): InspectionChoice =>
  workflow?.inspectionRequired ? 'sent' : workflow?.inspectionSkippedAt ? 'skipped' : 'undecided';
