import type { Task } from '../model/task.schema';

// Backend task origin of the room inspection that Booking raises before a guest checks out.
export const CHECKOUT_INSPECTION_ORIGIN = 'checkout_inspection';

export const isCheckoutInspectionTask = (task: Pick<Task, 'origin'>): boolean =>
  task.origin === CHECKOUT_INSPECTION_ORIGIN;

/** Older servers identify only scheduled cleaning; never infer occupancy from a reservation ID. */
export const isStayoverHousekeepingTask = (task: Pick<Task, 'origin' | 'stayoverHousekeeping'>): boolean =>
  task.stayoverHousekeeping ?? task.origin === 'scheduled_housekeeping';
