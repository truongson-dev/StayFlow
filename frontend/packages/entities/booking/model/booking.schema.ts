import { z } from 'zod';

// Source: booking/adapter/inbound/web/response/BookingResponses.kt and booking/domain/model/BookingValues.kt.
// Instants stay ISO strings with their offset; tape-chart bounds are business dates.
const instant = z.iso.datetime({ offset: true });
const businessDate = z.iso.date();

export const bookingStatusSchema = z.enum(['HOLD', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW']);
export const bookingSourceSchema = z.enum([
  'DIRECT',
  'WALKIN',
  'ZALO',
  'FB',
  'AGODA',
  'BOOKING_COM',
  'WEBSITE',
  'OTA_OTHER',
]);
export const ratePlanSchema = z.enum(['HOUR', 'DAY', 'OVERNIGHT']);
export const bookingRoomStatusSchema = z.enum(['PENDING', 'IN_HOUSE', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW']);
export const ageGroupSchema = z.enum(['ADULT', 'CHILD']);
export const bookingStatuses = bookingStatusSchema.options;
export const bookingSources = bookingSourceSchema.options;
/** Backend limits: a bookings page holds at most 100 rows and the tape chart spans at most 62 days. */
export const MAX_BOOKING_PAGE_SIZE = 100;
export const MAX_TAPE_DAYS = 62;

export const bookingSummarySchema = z.object({
  id: z.string(),
  code: z.string(),
  status: bookingStatusSchema,
  source: bookingSourceSchema,
  bookerGuestId: z.string(),
  bookerName: z.string().nullable(),
  stayingGuestName: z.string().nullable().optional(),
  /** The profile's personal data was deleted (not merely unreadable by this viewer). */
  bookerErased: z.boolean().optional(),
  stayingGuestErased: z.boolean().optional(),
  checkIn: instant,
  checkOut: instant,
  holdExpiresAt: instant.nullable(),
  roomCount: z.number().int(),
  /** Assigned active rooms, or historical rooms when the booking has ended. */
  roomCodes: z.array(z.string()).optional(),
  /** B100: rooms still to arrive (PENDING); a CHECKED_IN group with some keeps them among the desk's arrivals. */
  pendingRoomCount: z.number().int().nonnegative().optional(),
  /** Null without `billing.folio.read` (backend decision I9), like every booking money field. */
  roomsTotal: z.number().int().nullable(),
  voucherCode: z.string().nullable(),
  version: z.number().int(),
  createdAt: instant,
  /** Decision K4: when the guest asked to check out; null unless the open checkout was started by the guest. */
  guestCheckoutRequestedAt: instant.nullish(),
  /** B10: still in house past the check-out time, judged by the backend clock. */
  overdue: z.boolean().optional(),
});
export const bookingPageSchema = z.object({
  items: z.array(bookingSummarySchema),
  page: z.number().int().nonnegative(),
  size: z.number().int().positive(),
  hasNext: z.boolean(),
});

const actorSchema = z.object({ type: z.string(), id: z.string() });
export const bookingOccupantSchema = z.object({
  id: z.string(),
  guestId: z.string().nullable(),
  fullName: z.string().nullable(),
  /** The person's data was deleted: unlike a hidden name (`fullName` null without permission), nobody can read it. */
  erased: z.boolean(),
  ageGroup: ageGroupSchema,
  isPrimary: z.boolean(),
});
export const bookingRoomSchema = z.object({
  id: z.string(),
  roomTypeId: z.string(),
  roomId: z.string().nullable(),
  roomCode: z.string().nullable(),
  ratePlan: ratePlanSchema,
  /** Null without `billing.folio.read` (backend decision I9). */
  baseAmount: z.number().int().nullable(),
  roomTotal: z.number().int().nullable(),
  status: bookingRoomStatusSchema,
  reservationId: z.string().nullable(),
  checkedInAt: instant.nullable(),
  checkedOutAt: instant.nullable(),
  occupants: z.array(bookingOccupantSchema),
  /** B79: this NO_SHOW room of an in-house booking may be reinstated now (its no-show's business date, departure ahead). */
  reinstatable: z.boolean().optional(),
  /**
   * CI-05: this IN_HOUSE room may be reverse checked in now (checked in on the current business date, departure ahead,
   * no checkout under way); folio and e-invoice are judged by the call itself.
   */
  checkInReversible: z.boolean().optional(),
  /** B73: when the guest of this in-house room asked to check it out while other rooms stay; null otherwise. */
  checkoutRequestedAt: instant.nullish(),
  /** R5-29: the nights the room is priced for on DAY and OVERNIGHT plans (its priced dates); null for HOUR. */
  nights: z.number().int().nullish(),
  /** R6-web-17: the hotel days the room charge covers, first priced date to the day after its last; null without them. */
  stayFrom: businessDate.nullish(),
  stayUntil: businessDate.nullish(),
});
/** The folio summary a booking carries, `vat` included in `total`; the full folio is billing's. */
export const bookingFolioSummarySchema = z.object({
  folioId: z.string(),
  status: z.enum(['OPEN', 'CLOSED']),
  total: z.number().int(),
  vat: z.number().int(),
  paid: z.number().int(),
  balance: z.number().int(),
});
/** The booker or the staying guest by profile; `erased` is a deleted profile, `fullName` null a name the viewer may not read. */
const bookingContactSchema = z.object({
  guestId: z.string(),
  fullName: z.string().nullable(),
  phone: z.string().nullable().optional(),
  erased: z.boolean(),
});
export const bookingDetailSchema = z.object({
  id: z.string(),
  accommodationId: z.string(),
  code: z.string(),
  status: bookingStatusSchema,
  source: bookingSourceSchema,
  booker: bookingContactSchema,
  bookingForOther: z.boolean().optional(),
  stayingGuest: bookingContactSchema.nullable().optional(),
  checkIn: instant,
  checkOut: instant,
  voucherCode: z.string().nullable(),
  holdExpiresAt: instant.nullable(),
  note: z.string().nullable(),
  cancelReason: z.string().nullable(),
  confirmedAt: instant.nullable(),
  checkedInAt: instant.nullable(),
  checkedOutAt: instant.nullable(),
  cancelledAt: instant.nullable(),
  noShowAt: instant.nullable(),
  createdBy: actorSchema,
  version: z.number().int(),
  createdAt: instant,
  updatedAt: instant,
  /** Null without `billing.folio.read` (backend decision I9), together with `folio` and the room prices. */
  roomsTotal: z.number().int().nullable(),
  rooms: z.array(bookingRoomSchema),
  folio: bookingFolioSummarySchema.nullable(),
  /**
   * Decision K4: when the guest asked to check out; null unless the open checkout was started by the guest, or (B73) a
   * guest asked to check out their own room.
   */
  guestCheckoutRequestedAt: instant.nullish(),
  /**
   * The deposit the desk asks for (policy `booking.deposit`); a suggestion, it never blocks a check-in. Null when the
   * hotel turned the deposit off.
   */
  depositTarget: z.number().int().nullish(),
  /**
   * When the first room checked in, which fixed how the group pays; null before that and, like every booking money
   * field, without `billing.folio.read` (backend decision I9).
   */
  folioLockedAt: instant.nullish(),
  /** B88: the backend allows `POST /reinstate` now (NO_SHOW on its no-show's business date, departure ahead). */
  reinstatable: z.boolean().optional(),
});

/** `reasons` (UnavailableReason) and `businessStates` (RoomBusinessState) are open lists; unknown values are kept. */
export const roomAvailabilitySchema = z.object({
  roomId: z.string(),
  roomCode: z.string(),
  roomTypeId: z.string(),
  statusCode: z.string(),
  available: z.boolean(),
  reasons: z.array(z.string()),
  businessStates: z.array(z.string()),
});
export const roomAvailabilityListSchema = z.object({ items: z.array(roomAvailabilitySchema) });

/**
 * C01: whose name a tape chart bar carries. OCCUPANT is the room's primary guest; BOOKER stands in while nobody is
 * registered in the room; ANONYMISED is a name purged under retention; NONE is a stay never named. `guestName` is null
 * for the last two.
 */
export const tapeGuestNameSourceSchema = z.enum(['OCCUPANT', 'BOOKER', 'ANONYMISED', 'NONE']);
export type TapeGuestNameSource = z.infer<typeof tapeGuestNameSourceSchema>;

export const tapeChartSegmentSchema = z.object({
  bookingId: z.string(),
  bookingRoomId: z.string(),
  code: z.string(),
  guestName: z.string().nullable(),
  roomTypeId: z.string(),
  checkIn: instant,
  checkOut: instant,
  status: bookingStatusSchema,
  roomStatus: bookingRoomStatusSchema,
  /** Absent from a server before C01, whose `guestName` was always the booker's. */
  guestNameSource: tapeGuestNameSourceSchema.optional(),
  /** Current operational state of this booking row; historical/moved-out spans carry none. */
  businessStates: z.array(z.string()).default([]),
});
/** Source: TapeChartReservationResponses.kt. Native stays never invent a commercial booking id. */
export const tapeChartReservationSegmentSchema = z.object({
  reservationId: z.string().nullable(),
  code: z.string().nullable(),
  guestName: z.string().nullable(),
  guestNameSource: z.string(),
  roomTypeId: z.string(),
  checkIn: instant,
  checkOut: instant,
  status: z.enum(['IN_HOUSE', 'CHECKED_OUT']),
  roomStatus: z.enum(['IN_HOUSE', 'CHECKED_OUT']),
  overdue: z.boolean(),
  historyComplete: z.boolean(),
});
export const tapeChartReservationHistorySchema = z.object({ complete: z.boolean(), knownFrom: instant.nullable() });
export const tapeChartRoomSchema = z.object({
  roomId: z.string(),
  roomCode: z.string(),
  roomTypeId: z.string(),
  statusCode: z.string(),
  isActive: z.boolean(),
  businessStates: z.array(z.string()),
  segments: z.array(tapeChartSegmentSchema),
  reservationSegments: z.array(tapeChartReservationSegmentSchema).default([]),
  /** R5-20: out-of-order periods (property MAINTENANCE) overlapping the window; `to` is null while it lasts. */
  outOfOrder: z.array(z.object({ from: instant, to: instant.nullable() })).default([]),
});
export const tapeChartSchema = z.object({
  from: businessDate,
  to: businessDate,
  rooms: z.array(tapeChartRoomSchema),
  unassigned: z.array(tapeChartSegmentSchema),
  reservationHistory: tapeChartReservationHistorySchema.default({ complete: false, knownFrom: null }),
});
/**
 * Source: UnassignedRoomListResponse. Every booking row still without a room, whatever the week a client shows: `items` is
 * capped by the backend and `total` counts them all. An item is shaped like a tape chart `unassigned` segment.
 */
export const unassignedRoomListSchema = z.object({
  total: z.number().int().nonnegative(),
  items: z.array(tapeChartSegmentSchema),
});

/** Short-lived guest credential of a checked-in stay; never persist it in query state or device storage. */
export const stayCredentialSchema = z.object({
  accessToken: z.string(),
  expiresAt: instant,
  guestUrl: z.string(),
  reservationId: z.string().min(1),
});
/** Contract 03 §5 `POST …/rooms/{bookingRoomId}/check-in`. */
export const checkInResultSchema = z.object({ booking: bookingDetailSchema, guestCredential: stayCredentialSchema });

/**
 * Source-reviewed `CheckoutWorkflowResponse`: GET /bookings/{id}/checkout and every checkout step.
 */
export const checkoutWorkflowSchema = z.object({
  id: z.string().optional(),
  triggerSource: z.string(),
  initiatedAt: instant,
  initiatedBy: z.string().nullish(),
  inspectionRequired: z.boolean(),
  inspectionTaskIds: z.array(z.string()).default([]),
  inspectionCompletedAt: instant.nullish(),
  /** The desk went on without the inspection; `inspectionRequired` is then false. */
  inspectionSkippedAt: instant.nullish(),
  chargesRecordedAt: instant.nullish(),
  chargesRecordedBy: z.string().nullish(),
  invoicePrintedAt: instant.nullish(),
  invoicePrintedBy: z.string().nullish(),
  keyReturnedAt: instant.nullish(),
  keyReturnedBy: z.string().nullish(),
  finalizedAt: instant.nullish(),
  finalizedBy: z.string().nullish(),
});
/**
 * The nights a nightly stay left on past its check-out owes besides its late surcharge (`OverdueStayResponse` in
 * BookingResponses.kt) when the guest leaves at `departureAt`: one per date, each at the price of that date.
 * `lateMinutes` and `lateAmount` are what is left after the nights, which the tiers price. The amounts are null
 * without `billing.folio.read` (backend decision I9).
 */
export const overdueStaySchema = z.object({
  scheduledCheckOut: instant,
  departureAt: instant,
  lateMinutes: z.number().int().nonnegative(),
  lateAmount: z.number().int().nullable(),
  nights: z.array(z.object({ date: z.string(), amount: z.number().int().nullable() })).min(1),
});
/** One in-house room's own late check-out surcharge, capped at its own night (its folio line names the booking room). */
export const roomLateSurchargeSchema = z.object({
  bookingRoomId: z.string(),
  roomCode: z.string().nullish(),
  tier: z.string().nullish(),
  /** Null without `billing.folio.read` (backend decision I9). */
  amount: z.number().int().nullable(),
  /** Absent while the room owes no night past its check-out. */
  overdue: overdueStaySchema.nullish(),
});
/** Every room in house owes its own surcharge (`rooms`); `tier` is the highest of theirs and `amount` their total. */
export const lateSurchargeSchema = z.object({
  tier: z.string().nullish(),
  /** Null without `billing.folio.read` (backend decision I9): the surcharge applies, its amount stays hidden. */
  amount: z.number().int().nullable(),
  autoApplyToFolio: z.boolean().nullish(),
  rooms: z.array(roomLateSurchargeSchema).nullish(),
});
/**
 * B30: re-pricing of the rooms leaving now before the booked check-out. `nights` priced dates are dropped; both totals
 * are null without `billing.folio.read` (backend decision I9).
 */
export const earlyDepartureSchema = z.object({
  departureDate: z.string(),
  nights: z.number().int(),
  roomTotal: z.number().int().nullish(),
  adjustedRoomTotal: z.number().int().nullish(),
});
/**
 * `GET /bookings/{id}/rooms/{bookingRoomId}/early-check-in` (`booking.stay.check_in`, B34): what checking this room in
 * now would cost before `stay.check_in_out`'s standard time. Not `applicable` (tier NONE, amount 0) when the room cannot
 * check in now: no longer pending, or before the arrival date (B87); tier NONE when on time. Amount null without
 * `billing.folio.read` (decision I9).
 */
export const earlyCheckInSchema = z.object({
  applicable: z.boolean(),
  tier: z.string(),
  scheduledCheckIn: instant.nullable(),
  earlyMinutes: z.number().int().nonnegative(),
  amount: z.number().int().nullable(),
  autoApplyToFolio: z.boolean(),
});
export const checkoutStateSchema = z.object({
  bookingId: z.string(),
  bookingStatus: bookingStatusSchema,
  checkout: checkoutWorkflowSchema.nullish(),
  lateSurcharge: lateSurchargeSchema.nullish(),
  /** Null without `billing.folio.read` (backend decision I9), on every checkout answer. */
  folio: bookingFolioSummarySchema.nullish(),
  /** The folio balance is 0; every caller gets it, so a desk without the folio still sees the payment done. */
  settled: z.boolean().nullish(),
  earlyDeparture: earlyDepartureSchema.nullish(),
});

export type EarlyCheckIn = z.infer<typeof earlyCheckInSchema>;
export type BookingStatus = z.infer<typeof bookingStatusSchema>;
export type BookingSource = z.infer<typeof bookingSourceSchema>;
export type RatePlan = z.infer<typeof ratePlanSchema>;
export type BookingRoomStatus = z.infer<typeof bookingRoomStatusSchema>;
export type AgeGroup = z.infer<typeof ageGroupSchema>;
export type BookingSummary = z.infer<typeof bookingSummarySchema>;
export type BookingPage = z.infer<typeof bookingPageSchema>;
export type BookingOccupant = z.infer<typeof bookingOccupantSchema>;
export type BookingRoom = z.infer<typeof bookingRoomSchema>;
export type BookingFolioSummary = z.infer<typeof bookingFolioSummarySchema>;
export type BookingDetail = z.infer<typeof bookingDetailSchema>;
export type RoomAvailability = z.infer<typeof roomAvailabilitySchema>;
export type TapeChartReservationSegment = z.infer<typeof tapeChartReservationSegmentSchema>;
export type TapeChartReservationHistory = z.infer<typeof tapeChartReservationHistorySchema>;
export type TapeChartSegment = z.infer<typeof tapeChartSegmentSchema>;
export type TapeChartRoom = z.infer<typeof tapeChartRoomSchema>;
export type TapeChart = z.infer<typeof tapeChartSchema>;
export type UnassignedRoomList = z.infer<typeof unassignedRoomListSchema>;
export type StayCredential = z.infer<typeof stayCredentialSchema>;
export type CheckInResult = z.infer<typeof checkInResultSchema>;
export type CheckoutWorkflow = z.infer<typeof checkoutWorkflowSchema>;
export type CheckoutState = z.infer<typeof checkoutStateSchema>;
export type EarlyDeparture = z.infer<typeof earlyDepartureSchema>;
export type OverdueStay = z.infer<typeof overdueStaySchema>;
