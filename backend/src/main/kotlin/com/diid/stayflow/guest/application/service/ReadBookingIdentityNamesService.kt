package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.port.inbound.ReadBookingIdentityNamesUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository

class ReadBookingIdentityNamesService(
    private val work: GuestUnitOfWork,
    private val identities: GuestIdentityRepository,
    private val protection: PersonalDataProtection,
    private val boundary: GuestBoundary,
) : ReadBookingIdentityNamesUseCase {
    override fun execute(
        accommodationId: String,
        bookingId: String,
    ): Map<String, String> =
        boundary.execute {
            // Opened after the read so a missing key cannot mark the caller's transaction rollback-only.
            val rows = work.execute { identities.findByBooking(accommodationId, bookingId) }
            rows
                .mapNotNull { identity ->
                    identity.sealed?.let { identity.id to protection.open(identity.accommodationId, identity.id, it).fullName }
                }.toMap()
        }
}
