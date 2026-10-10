package com.diid.stayflow.booking.domain.model

/**
 * What a stay row is, fixed when it is created and persisted with it (`reservations.stay_kind`). Every lifecycle rule
 * reads the kind, never the row's shape or the accommodation's PMS mode at a later time:
 *
 * | Kind        | Created by                                   | Money                | Ends by                              |
 * |-------------|----------------------------------------------|----------------------|--------------------------------------|
 * | [BOOKING]   | a booking (its room row, then its check-in)  | the booking's folio  | the booking's checkout or the PMS    |
 * | [WALK_IN]   | the desk, where StayFlow is the PMS            | its own folio        | the desk checkout or the PMS         |
 * | [EXTERNAL]  | the desk, where an external PMS is (T11)     | none, never          | the desk checkout or the PMS (dirty) |
 * | [GUEST_QR]  | staff Guest QR registration (decision K3)    | none, never          | its expiry, a staff close or the PMS |
 *
 * Only a [GUEST_QR] stay ends at its expiry; every other kind stays in house overdue until it is checked out (B4, T11).
 */
enum class StayKind {
    BOOKING,
    WALK_IN,
    EXTERNAL,
    GUEST_QR,
    ;

    /** StayFlow prices and bills this stay on a folio; a money-free stay never gets a rate plan, price or folio. */
    val priced: Boolean get() = this == BOOKING || this == WALK_IN

    /** Its status follows its booking's room; any other stay is checked out exactly when its checkout is finalized. */
    val bookingOwned: Boolean get() = this == BOOKING

    /** The finalize-due job ends it at its expiry; any other stay is in house until it is checked out. */
    val endsAtExpiry: Boolean get() = this == GUEST_QR

    /** The desk checks it in and out; a [GUEST_QR] stay is only a registration that lapses, so operational counts of check-ins and checkouts skip it. */
    val checksInAndOut: Boolean get() = this != GUEST_QR

    /** Staff may extend or close it directly; any other stay changes through its booking or the desk checkout. */
    val staffManaged: Boolean get() = this == GUEST_QR

    /** The room statuses a desk arrival of this kind takes: an external PMS may already have occupied the room. */
    val arrivalRoomStatuses: List<String>
        get() =
            when (this) {
                WALK_IN -> listOf("READY")
                EXTERNAL -> listOf("READY", "OCCUPIED")
                BOOKING, GUEST_QR -> emptyList()
            }

    /** The rate plans a desk arrival of this kind is sold on; a money-free arrival is sold on none. */
    val arrivalRatePlans: List<RatePlan> get() = if (this == WALK_IN) RatePlan.entries else emptyList()

    companion object {
        /** Decision T11: the desk's arrival is a priced walk-in where StayFlow is the PMS, a money-free stay elsewhere. */
        fun deskArrival(nativePms: Boolean): StayKind = if (nativePms) WALK_IN else EXTERNAL
    }
}
