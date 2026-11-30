package com.diid.stayflow.booking.domain.model

import java.time.Instant

/**
 * List filter; [stayFrom]/[stayTo] keep bookings whose stay overlaps `[stayFrom, stayTo)`. [guestId] matches the booker
 * or an occupant; [text] matches the code, or a booker among [bookerIds]. With [overdueAt], a CHECKED_IN booking whose
 * check-out is at or before it (overdue) is kept whatever [stayFrom] says, and overdue bookings come first, the earliest
 * check-out leading.
 */
data class BookingSearch(
    val status: BookingStatus?,
    val source: BookingSource?,
    val stayFrom: Instant?,
    val stayTo: Instant?,
    val guestId: String?,
    val text: String?,
    val bookerIds: List<String>,
    val page: Int,
    val size: Int,
    val personBookingIds: List<String> = emptyList(),
    val overdueAt: Instant? = null,
    val checkoutPending: Boolean = false,
    val roomTypeId: String? = null,
)

data class BookingPage(
    val items: List<Booking>,
    val hasNext: Boolean,
)

/** A booking row with no room yet, with the booking it belongs to. */
data class UnassignedBookingRoom(
    val booking: Booking,
    val room: BookingRoom,
)

/** The first [items] of [total] rows still waiting for a room, earliest check-in first. */
data class UnassignedBookingRooms(
    val total: Int,
    val items: List<UnassignedBookingRoom>,
)

/** Keyset position of a job scan: the due instant, then the id. */
data class BookingJobCursor(
    val at: Instant,
    val id: String,
)

data class BookingJobCandidate(
    val id: String,
    val accommodationId: String,
    val at: Instant,
) {
    fun cursor() = BookingJobCursor(at, id)
}
