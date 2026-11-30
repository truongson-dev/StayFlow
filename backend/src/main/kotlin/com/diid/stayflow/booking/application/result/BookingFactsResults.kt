package com.diid.stayflow.booking.application.result

import java.time.Instant
import java.time.LocalDate

/**
 * `status` and `source` retain commercial contract 03 values. Dates remain the original Booking schedule.
 * [nights] counts distinct accepted overnight business dates of admitted rooms; before admission it falls back
 * to the commercial schedule/quote. HOUR stays add no overnight nights.
 */
data class BookingFactResult(
    val id: String,
    val code: String,
    val status: String,
    val source: String,
    val bookerGuestId: String,
    val checkInAt: Instant,
    val checkOutAt: Instant,
    val nights: Int,
    val createdAt: Instant,
)

/**
 * One arrival of a period: exactly one of [bookingId] and [reservationId] is set, the latter for a stay a desk checked
 * in without a booking, whose [source] is `WALKIN` and whose [status] is `CHECKED_IN` or `CHECKED_OUT`. [checkInAt] is the
 * booking's scheduled check-in or the desk stay's actual one, [createdAt] when the booking was made (a desk stay is made
 * when the guest arrives), [nights] as [BookingFactResult.nights] counts them, at least one for a desk stay.
 */
data class StayArrivalFactResult(
    val bookingId: String?,
    val reservationId: String?,
    val status: String,
    val source: String,
    val createdAt: Instant,
    val checkInAt: Instant,
    val nights: Int,
)

data class RoomTypeOccupancyFactResult(
    val roomTypeId: String,
    val roomNightsSold: Int,
    val roomRevenueSold: Long,
)

/** Room revenue (VND before VAT and discount) a sold booking room earns on stay date [date]. */
data class StayRevenueFactResult(
    val bookingId: String?,
    val roomTypeId: String,
    val date: LocalDate,
    val amount: Long,
    val reservationId: String? = null,
)

/** `businessStates` are `RESERVED`, `ARRIVING`, `DEPARTING` or `OVERDUE`. */
data class RoomBookingFactResult(
    val roomId: String,
    val businessStates: Set<String>,
    val inHouse: List<InHouseBookingFactResult>,
)

/** One operational dashboard item, counted per booking/stay row rather than per assigned physical room. */
data class BookingAttentionFactResult(
    val state: String,
    val unassigned: Boolean,
)

/** [overdue] when the scheduled check-out has passed. */
data class InHouseBookingFactResult(
    val bookingId: String?,
    val code: String,
    val checkOutAt: Instant,
    val overdue: Boolean,
    val reservationId: String? = null,
)

/** A booking row of [bookingId] in house in [roomId] past the booking's [checkOutAt]. */
data class OverdueStayFactResult(
    val roomId: String,
    val bookingId: String?,
    val code: String,
    val checkOutAt: Instant,
    val reservationId: String? = null,
    val reservationCode: String? = null,
)

/**
 * A booking room as its folio ROOM line (`BOOKING_ROOM` ref [bookingRoomId]) charges it: [ratePlan] is contract 03's
 * plan and [nights] its priced dates in date order, which sum to [roomTotal]. Empty [nights] means the room was priced
 * before the per-date breakdown.
 */
data class BookingRoomNightsResult(
    val bookingRoomId: String,
    val ratePlan: String,
    val roomTotal: Long,
    val nights: List<RoomNightResult>,
)

/** One priced business date (VND before VAT and voucher) with the room type and room that hosted it (B39). */
data class RoomNightResult(
    val date: LocalDate,
    val amount: Long,
    val roomTypeName: String,
    val roomCode: String?,
)
