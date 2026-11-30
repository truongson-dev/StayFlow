import { z } from 'zod';

/** Permission-minimal hotel facts for reception; missing context must never imply an external PMS. */
export const reservationOperationalContextSchema = z.object({
  nativePms: z.boolean(),
  timeZone: z.string().min(1),
  /**
   * Room statuses a walk-in may arrive into: an external PMS can have occupied the room already (T11). Absent from
   * older servers, whose walk-in takes READY rooms only.
   */
  arrivalRoomStatuses: z.array(z.enum(['READY', 'OCCUPIED'])).optional(),
  /**
   * Rate plans a walk-in is sold on; empty where an external PMS keeps the hotel's money (T11). Absent from older
   * servers, which sell every plan.
   */
  arrivalRatePlans: z.array(z.string().min(1)).optional(),
});

export type ReservationOperationalContext = z.infer<typeof reservationOperationalContextSchema>;
