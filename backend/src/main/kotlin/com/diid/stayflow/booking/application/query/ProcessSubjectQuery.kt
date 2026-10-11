package com.diid.stayflow.booking.application.query

/** What a process case can be about in Booking: a booking, one of its rooms, or a guest's stay. */
enum class ProcessSubjectKind { BOOKING, BOOKING_ROOM, RESERVATION }

/**
 * Whether [id] is a [kind] of [accommodationId]. With [stayId], the stay of a guest session, it must also be that stay or
 * the booking or booking room it belongs to.
 */
data class ProcessSubjectQuery(
    val accommodationId: String,
    val kind: ProcessSubjectKind,
    val id: String,
    val stayId: String? = null,
)
