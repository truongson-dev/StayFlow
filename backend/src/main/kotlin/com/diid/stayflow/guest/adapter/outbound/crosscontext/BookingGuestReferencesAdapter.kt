package com.diid.stayflow.guest.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadGuestBookingReferencesUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestBookingReference
import com.diid.stayflow.guest.application.port.outbound.GuestBookingReferences

/** Booking owns booking state; only ids, open state, closure times and the reinstate window cross into Guest. */
class BookingGuestReferencesAdapter(
    private val references: ReadGuestBookingReferencesUseCase,
) : GuestBookingReferences {
    override fun find(
        accommodationId: String,
        bookerGuestIds: Collection<String>,
        bookingIds: Collection<String>,
    ): List<GuestBookingReference> =
        references.execute(accommodationId, bookerGuestIds, bookingIds).map {
            GuestBookingReference(it.bookingId, it.bookerGuestId, it.open, it.checkOutAt, it.closedAt, it.reinstatableUntil)
        }
}
