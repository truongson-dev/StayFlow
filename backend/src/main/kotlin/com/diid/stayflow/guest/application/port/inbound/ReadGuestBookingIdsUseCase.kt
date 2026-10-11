package com.diid.stayflow.guest.application.port.inbound

/** Internal booking history lookup without personal data. */
fun interface ReadGuestBookingIdsUseCase {
    fun bookingIds(
        accommodationId: String,
        guestId: String,
    ): List<String>
}
