import type { PlaceGuestOrderDependencies, GuestOrderSubmission } from '@repo/features/place-guest-order';
import type { GuestRequestProcess } from '@repo/features/guest-request-process';

/**
 * The guest's operation scope, the order's case opener and a fresh Idempotency-Key per ordering intent. `process` is the
 * order's case told what the guest does: the shop is shown, the first item is put in the cart.
 */
export type GuestMinimartDependencies = PlaceGuestOrderDependencies & {
  submission: GuestOrderSubmission;
  completeCase: () => void;
  process: Pick<GuestRequestProcess, 'shown' | 'begun'>;
};
