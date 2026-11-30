package com.diid.stayflow.booking.domain.model

import java.time.Instant

/** Read-time room states of contract 03 §3, in the accommodation's business day; never stored. */
enum class RoomBusinessState {
    /** A PENDING stay whose check-in time has come (today or earlier) and that is not checked in yet. */
    RESERVED,

    /** A PENDING stay whose check-in time is later today. */
    ARRIVING,

    /** In house, check-out time later today. */
    DEPARTING,

    /** In house past its check-out time. */
    OVERDUE,
}

/** One live booking row as the dashboard judges it, whether or not a physical room has been assigned yet. */
data class BookingAttentionClaim(
    val bookingRoomId: String,
    val roomId: String?,
    val checkInAt: Instant,
    val checkOutAt: Instant,
    val inHouse: Boolean,
)

object BookingAttentionStates {
    fun of(
        claim: BookingAttentionClaim,
        accommodation: BookingAccommodation,
        now: Instant,
    ): RoomBusinessState? {
        val today = accommodation.today(now)
        val started = !now.isBefore(claim.checkInAt)
        val ended = !now.isBefore(claim.checkOutAt)
        return when {
            !claim.inHouse && !started && accommodation.dateOf(claim.checkInAt) == today -> RoomBusinessState.ARRIVING
            !claim.inHouse && started && !ended -> RoomBusinessState.RESERVED
            claim.inHouse && ended -> RoomBusinessState.OVERDUE
            claim.inHouse && accommodation.dateOf(claim.checkOutAt) == today -> RoomBusinessState.DEPARTING
            else -> null
        }
    }
}

object RoomBusinessStates {
    /** [claims] are the live rows of one room (see [RoomClaim]). */
    fun of(
        claims: List<RoomClaim>,
        accommodation: BookingAccommodation,
        now: Instant,
    ): Set<RoomBusinessState> {
        val states = sortedSetOf<RoomBusinessState>()
        for (claim in claims) {
            BookingAttentionStates
                .of(
                    BookingAttentionClaim(
                        claim.bookingRoomId,
                        claim.roomId,
                        claim.checkInAt,
                        claim.checkOutAt,
                        claim.inHouse,
                    ),
                    accommodation,
                    now,
                )?.let(states::add)
        }
        return states
    }
}
