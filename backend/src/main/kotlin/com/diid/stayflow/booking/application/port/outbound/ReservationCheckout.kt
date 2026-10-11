package com.diid.stayflow.booking.application.port.outbound

fun interface ReservationRoomCheckout {
    fun markDirty(
        accommodationId: String,
        roomId: String,
    )
}

/** Reverse Check In of a stay the guest never used: its OCCUPIED room is READY again (another status is kept). */
fun interface ReservationRoomRelease {
    fun markVacant(
        accommodationId: String,
        roomId: String,
    )
}

fun interface ReservationCheckoutTasks {
    fun create(
        accommodationId: String,
        roomId: String,
    ): String
}

/**
 * How a stay ended: its checkout was finalized ([CHECKED_OUT], nobody ends it) or the desk reversed its check-in
 * ([CHECK_IN_REVERSED], by the clerk [actorType]/[actorId]).
 */
data class StayEnd(
    val reason: StayEndReason,
    val actorType: String? = null,
    val actorId: String? = null,
) {
    companion object {
        val CHECKED_OUT = StayEnd(StayEndReason.CHECKED_OUT)

        fun checkInReversed(
            actorType: String,
            actorId: String,
        ) = StayEnd(StayEndReason.CHECK_IN_REVERSED, actorType, actorId)
    }
}

enum class StayEndReason { CHECKED_OUT, CHECK_IN_REVERSED }

/**
 * Task's open work of a stay, in the caller's transaction: it follows the stay to its new room (B39) and closes when the
 * stay ends (its open requests withdrawn, its room inspection retracted); [close] answers how many closed.
 */
interface ReservationStayTasks {
    fun move(
        accommodationId: String,
        reservationId: String,
        fromRoomId: String,
        toRoomId: String,
    )

    fun close(
        accommodationId: String,
        reservationId: String,
        end: StayEnd,
    ): Int
}

fun interface ReservationCheckoutFailures {
    fun report(
        reservationId: String,
        failure: Exception,
    )
}
