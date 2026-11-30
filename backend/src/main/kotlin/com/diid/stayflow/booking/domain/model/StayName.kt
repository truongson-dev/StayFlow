package com.diid.stayflow.booking.domain.model

/** Whose name a room's bar on the tape chart shows (C01). */
enum class StayNameSource {
    /** The room's primary occupant, as OPERA's Room Diary and Mews' Timeline label a room by the guest staying in it. */
    OCCUPANT,

    /** Nobody is registered in the room yet (unassigned, or a group room before its guests check in): the booker. */
    BOOKER,

    /** The name was there and has been purged under the retention policy; the bar shows no name, never another one. */
    ANONYMISED,

    /** No name was ever read for the stay. */
    NONE,
}

/** [name] is set only for [StayNameSource.OCCUPANT] and [StayNameSource.BOOKER]. */
data class StayName(
    val name: String?,
    val source: StayNameSource,
) {
    companion object {
        /**
         * The name of one room's stay. [occupants] are the room's registered people; [profiles] holds each read guest
         * profile's full name, blank once its personal data is purged (a profile is never created without a name). The
         * primary occupant names the room; a room with nobody registered, or registered without a profile yet, falls back
         * to the booker. A purged name stays anonymised: another person's name would mislabel the stay.
         */
        fun of(
            occupants: List<BookingOccupant>,
            bookerGuestId: String,
            profiles: Map<String, String>,
        ): StayName {
            val primary = occupants.firstOrNull { it.isPrimary } ?: occupants.firstOrNull()
            primary?.guestId?.let { guestId ->
                val name = profiles[guestId] ?: return StayName(null, StayNameSource.NONE)
                return named(name, StayNameSource.OCCUPANT)
            }
            val booker = profiles[bookerGuestId] ?: return StayName(null, StayNameSource.NONE)
            return named(booker, StayNameSource.BOOKER)
        }

        private fun named(
            name: String,
            source: StayNameSource,
        ) = if (name.isBlank()) StayName(null, StayNameSource.ANONYMISED) else StayName(name, source)
    }
}
