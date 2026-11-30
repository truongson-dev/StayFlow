package com.diid.stayflow.booking.application.result

import java.time.Instant
import java.time.LocalDate

data class BookingPageResult(
    val items: List<BookingSummaryResult>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

/**
 * [roomsTotal] sums `room_total` of the sold rows (`PENDING`, `IN_HOUSE`, `CHECKED_OUT`), before the voucher discount;
 * null for a caller without `billing.folio.read` (decision I9). [roomCount] counts the rooms the booking holds or held
 * (B104): every row but `CANCELLED` ones, plus, for a `CANCELLED` booking, the rows cancelled with it; a room removed
 * from a booking never counts. [pendingRoomCount] counts the rows still to arrive (`PENDING`), so a group already
 * partly in house stays among the desk's arrivals (B100).
 */
data class BookingSummaryResult(
    val id: String,
    val code: String,
    val status: String,
    val source: String,
    val bookerGuestId: String,
    val bookerName: String?,
    val checkIn: Instant,
    val checkOut: Instant,
    val holdExpiresAt: Instant?,
    val roomCount: Int,
    val pendingRoomCount: Int,
    val roomsTotal: Long?,
    val voucherCode: String?,
    val version: Long,
    val createdAt: Instant,
    /** K4: when the guest asked to check out; null unless the open checkout was started by the guest. */
    val guestCheckoutRequestedAt: Instant? = null,
    /** B10: still in house past the check-out time, on the server clock. */
    val overdue: Boolean,
    val stayingGuestName: String? = null,
    val roomCodes: List<String> = emptyList(),
    /** The booker's profile was deleted: the name is gone for every viewer, not merely hidden. */
    val bookerErased: Boolean = false,
    val stayingGuestErased: Boolean = false,
)

data class BookingActorResult(
    val type: String,
    val id: String,
)

/** Reception contact; phone is disclosed only with guest.guest.read. */
data class BookerResult(
    val guestId: String,
    val fullName: String?,
    val phone: String? = null,
    /** The profile's personal data was deleted; [fullName] is then null for every viewer. */
    val erased: Boolean = false,
)

/** Occupants carry only their name ([fullName] is null when no guest profile is linked). */
data class BookingOccupantResult(
    val id: String,
    val guestId: String?,
    val fullName: String?,
    val ageGroup: String,
    val isPrimary: Boolean,
    /** The occupant's identity data was deleted: told to every viewer, unlike [fullName], which needs permission. */
    val erased: Boolean = false,
)

/**
 * [baseAmount] and [roomTotal] are null for a caller without `billing.folio.read` (decision I9).
 * [checkoutRequestedAt] is when the guest of this in-house room asked to check it out alone (B73).
 */
data class BookingRoomResult(
    val id: String,
    val roomTypeId: String,
    val roomId: String?,
    val roomCode: String?,
    val ratePlan: String,
    val baseAmount: Long?,
    val roomTotal: Long?,
    val status: String,
    val reservationId: String?,
    val checkedInAt: Instant?,
    val checkedOutAt: Instant?,
    val occupants: List<BookingOccupantResult>,
    /** B79: this NO_SHOW room of a CHECKED_IN booking can be reinstated now (same rule as the reinstate endpoint). */
    val reinstatable: Boolean = false,
    val checkoutRequestedAt: Instant? = null,
    /** R5-29: the nights the room is priced for (its priced dates) on DAY and OVERNIGHT plans; null for HOUR. */
    val nights: Int? = null,
    /**
     * R6-web-17: the stay the room charge covers, as hotel days: [stayFrom] its first priced date and [stayUntil] the day
     * after its last (the departure day of a night range); null without priced dates.
     */
    val stayFrom: LocalDate? = null,
    val stayUntil: LocalDate? = null,
    /**
     * CI-05: this IN_HOUSE room can have its check-in reversed now by its date rules (same business date, stay not
     * ended, no checkout under way); the folio and e-invoice rules are judged when the desk asks.
     */
    val checkInReversible: Boolean = false,
)

/** Billing's balance of the booking's folio, [vat] included in [total]; null when it has none. */
data class BookingFolioResult(
    val folioId: String,
    val status: String,
    val vat: Long,
    val total: Long,
    val paid: Long,
    val balance: Long,
)

data class BookingDetailResult(
    val id: String,
    val accommodationId: String,
    val code: String,
    val status: String,
    val source: String,
    val booker: BookerResult,
    val checkIn: Instant,
    val checkOut: Instant,
    val voucherCode: String?,
    val holdExpiresAt: Instant?,
    val note: String?,
    val cancelReason: String?,
    val confirmedAt: Instant?,
    val checkedInAt: Instant?,
    val checkedOutAt: Instant?,
    val cancelledAt: Instant?,
    val noShowAt: Instant?,
    val createdBy: BookingActorResult,
    val version: Long,
    val createdAt: Instant,
    val updatedAt: Instant,
    val roomsTotal: Long?,
    val rooms: List<BookingRoomResult>,
    val folio: BookingFolioResult?,
    /** K4: when the guest asked to check out; null unless the open checkout was started by the guest. */
    val guestCheckoutRequestedAt: Instant? = null,
    /**
     * The deposit the desk asks for: `booking.deposit` of each charged room's price, services excluded. A suggestion
     * only; null once the guest has arrived or left, and without a folio the caller may read.
     */
    val depositTarget: Long? = null,
    /** How the group pays can change until this moment. */
    val folioLockedAt: Instant? = null,
    /** B88: this NO_SHOW booking can be reinstated now (same business date as its no-show, departure ahead). */
    val reinstatable: Boolean = false,
    val bookingForOther: Boolean = false,
    val stayingGuest: BookerResult? = null,
)

/**
 * [reasons] are `INACTIVE`, `MAINTENANCE`, `BOOKED` (a live booking row overlaps) and `RESERVATION_STAY` (a stay
 * overlaps); [businessStates] are the read-time states of contract 03 §3 at the time of the call.
 */
data class RoomAvailabilityResult(
    val roomId: String,
    val roomCode: String,
    val roomTypeId: String,
    val statusCode: String,
    val available: Boolean,
    val reasons: List<String>,
    val businessStates: List<String>,
)

data class TapeChartSegmentResult(
    val bookingId: String,
    val bookingRoomId: String,
    val code: String,
    val guestName: String?,
    val roomTypeId: String,
    val checkIn: Instant,
    val checkOut: Instant,
    val status: String,
    val roomStatus: String,
    /** [com.diid.stayflow.booking.domain.model.StayNameSource]: whose name [guestName] is, or why there is none. */
    val guestNameSource: String,
    /** This row's current dashboard attention state; moved-out and closed historical spans carry none. */
    val businessStates: List<String> = emptyList(),
)

data class TapeChartRoomResult(
    val roomId: String,
    val roomCode: String,
    val roomTypeId: String,
    val statusCode: String,
    val isActive: Boolean,
    val businessStates: List<String>,
    val segments: List<TapeChartSegmentResult>,
    /** R5-20: the room's out-of-order periods overlapping the window; [TapeChartOutOfOrderResult.to] null while open. */
    val outOfOrder: List<TapeChartOutOfOrderResult> = emptyList(),
    /** Actual native stays have their own subject and never masquerade as a booking row. */
    val reservationSegments: List<TapeChartReservationSegmentResult> = emptyList(),
)

data class TapeChartOutOfOrderResult(
    val from: Instant,
    val to: Instant?,
)

/** [from]..[to] are inclusive business dates; [unassigned] lists rows without a room yet. */
data class TapeChartResult(
    val from: LocalDate,
    val to: LocalDate,
    val rooms: List<TapeChartRoomResult>,
    val unassigned: List<TapeChartSegmentResult>,
    val reservationHistory: ReservationHistoryCoverageResult = ReservationHistoryCoverageResult(false, null),
)

/**
 * `GET /unassigned-rooms`: the first [items] (one per booking row, named like a tape chart bar) of the [total] rows without
 * a room that are still to be handled, earliest check-in first.
 */
data class UnassignedRoomListResult(
    val total: Int,
    val items: List<TapeChartSegmentResult>,
)

/**
 * One business date of [com.diid.stayflow.booking.application.port.inbound.ReadOccupancyFactsUseCase]: [roomNightsSold]
 * distinct rooms with an overnight night sold and [roomRevenueSold] their revenue; HOUR stays are [dayUseSold] and
 * [dayUseRevenue] (B75).
 */
data class OccupancyFactResult(
    val date: LocalDate,
    val roomNightsSold: Int,
    val roomRevenueSold: Long,
    val roomNightsConfirmed: Int,
    val roomRevenueConfirmed: Long,
    val arrivals: Int,
    val departures: Int,
    val cancellations: Int,
    val noShows: Int,
    val dayUseSold: Int,
    val dayUseRevenue: Long,
)
