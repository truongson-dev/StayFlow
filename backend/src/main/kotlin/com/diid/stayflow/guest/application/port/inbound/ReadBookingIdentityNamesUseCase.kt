package com.diid.stayflow.guest.application.port.inbound

/**
 * System port: the full name of each identity registered to [bookingId], keyed by identity id; purged identities are
 * omitted. Only the name is opened; the caller decides who may see it.
 */
fun interface ReadBookingIdentityNamesUseCase {
    fun execute(
        accommodationId: String,
        bookingId: String,
    ): Map<String, String>
}
