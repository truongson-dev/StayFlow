package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadGuestBookingReferencesUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingPolicies
import com.diid.stayflow.booking.application.port.outbound.GuestBookingReferenceReader
import com.diid.stayflow.booking.application.port.outbound.GuestBookingReferenceRow
import com.diid.stayflow.booking.application.result.GuestBookingReferenceResult
import java.time.Instant

class ReadGuestBookingReferencesService(
    private val bookings: GuestBookingReferenceReader,
    private val access: BookingAccess,
    private val policies: BookingPolicies,
) : ReadGuestBookingReferencesUseCase {
    override fun execute(
        accommodationId: String,
        bookerGuestIds: Collection<String>,
        bookingIds: Collection<String>,
    ): List<GuestBookingReferenceResult> {
        if (accommodationId.isBlank() || (bookerGuestIds.isEmpty() && bookingIds.isEmpty())) return emptyList()
        val rows = bookings.find(accommodationId, bookerGuestIds.distinct(), bookingIds.distinct())
        if (rows.none { it.noShowAt != null }) return rows.map { it.result(null) }
        val accommodation = access.system(accommodationId, write = false).accommodation
        val policy = policies.hold(accommodationId)
        return rows.map { row -> row.result(row.noShowAt?.let { policy.reinstateClosesAt(it, accommodation) }) }
    }

    private fun GuestBookingReferenceRow.result(reinstatableUntil: Instant?) =
        GuestBookingReferenceResult(bookingId, bookerGuestId, open, checkOutAt, closedAt, reinstatableUntil)
}
