import { z } from 'zod';

// Source: booking/adapter/inbound/web/request/BookingRequestDeserializers.kt (CancelBookingRequest). A booking with
// payments can be cancelled (decision C1); all money paid is kept.
export const cancelBookingInputSchema = z.object({
  bookingId: z.string().min(1),
  reason: z.string().trim().min(1).max(500),
});
export type CancelBookingInput = z.infer<typeof cancelBookingInputSchema>;
