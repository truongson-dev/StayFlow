package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingGuestContact
import com.diid.stayflow.booking.application.port.outbound.BookingGuestContacts
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase

/** The guest's email stays with Guest and the hotel's name with Property; only what a mail shows leaves them. */
class GuestBookingContactsAdapter(
    private val guests: ReadGuestSummariesUseCase,
    private val accommodations: ReadAccommodationContextUseCase,
) : BookingGuestContacts {
    override fun contact(
        accommodationId: String,
        guestId: String,
    ): BookingGuestContact? =
        bookingContext {
            val guest = guests.execute(accommodationId, listOf(guestId)).firstOrNull { it.id == guestId }
            val email = guest?.email?.trim()?.takeIf { it.isNotEmpty() }
            val hotel = if (email == null) null else accommodations.execute(accommodationId)
            if (guest == null || email == null || hotel == null) null else BookingGuestContact(guest.fullName, email, hotel.name)
        }
}
