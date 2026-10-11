package com.diid.stayflow.booking.application.query

import java.time.Instant
import java.time.LocalDate

/**
 * [from]/[to] are inclusive business dates the stay must overlap; [guestId] is the booker or an occupant (decision I3);
 * [q] matches the code or the booker's name or phone. [includeOverdue] also keeps in-house stays past their check-out
 * whatever [from] says, listed first and longest overdue first (B10: the desk's departures).
 */
data class ListBookingsQuery(
    val accommodationId: String,
    val status: String? = null,
    val source: String? = null,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val guestId: String? = null,
    val q: String? = null,
    val page: Int = 0,
    val size: Int = 20,
    val includeOverdue: Boolean = false,
    /** Open whole-booking checkout or pending checkout of an in-house room, independent of inspection policy. */
    val checkoutPending: Boolean = false,
    /** Bookings holding at least one room of this type. */
    val roomTypeId: String? = null,
)

data class BookingQuery(
    val accommodationId: String,
    val bookingId: String,
)

data class BookingRoomQuery(
    val accommodationId: String,
    val bookingId: String,
    val bookingRoomId: String,
)

data class AvailabilityQuery(
    val accommodationId: String,
    val checkIn: Instant,
    val checkOut: Instant,
    val roomTypeId: String? = null,
)

/** Inclusive business dates; [from] defaults to today and [to] to 13 days later (14 days). */
data class TapeChartQuery(
    val accommodationId: String,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
)

/** Every booking row still without a room, whatever the week on screen; see `ReadUnassignedRoomsService`. */
data class UnassignedRoomsQuery(
    val accommodationId: String,
)

/** Inclusive business dates in the accommodation time zone, at most 366 days. */
data class OccupancyFactsQuery(
    val accommodationId: String,
    val from: LocalDate,
    val to: LocalDate,
)
